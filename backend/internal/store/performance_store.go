package store

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"time"

	"github.com/roarc0/squirrel/backend/internal/portfolio"
)

func (s *Store) GetPerformanceMeta(ctx context.Context, isin string) (portfolio.PerformanceMeta, error) {
	var meta portfolio.PerformanceMeta
	err := s.db.QueryRowContext(ctx, `SELECT isin, fetched_at, point_count FROM instrument_performance_meta WHERE isin = ?`, isin).
		Scan(&meta.ISIN, &meta.FetchedAt, &meta.PointCount)
	if err == sql.ErrNoRows {
		return portfolio.PerformanceMeta{}, ErrNotFound
	}
	return meta, err
}

func (s *Store) GetPerformance(ctx context.Context, isin string) ([]portfolio.PerformancePoint, error) {
	rows, err := s.db.QueryContext(ctx, `SELECT date, change_bps FROM instrument_performance WHERE isin = ? ORDER BY date`, isin)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var points []portfolio.PerformancePoint
	for rows.Next() {
		var p portfolio.PerformancePoint
		if err := rows.Scan(&p.Date, &p.ChangeBPS); err != nil {
			return nil, err
		}
		points = append(points, p)
	}
	return points, rows.Err()
}

func (s *Store) SavePerformance(ctx context.Context, isin string, points []portfolio.PerformancePoint) error {
	if !portfolio.ValidISIN(isin) {
		return errors.New("invalid ISIN")
	}
	if len(points) == 0 {
		return errors.New("performance response contains no points")
	}
	incoming := make(map[string]int64, len(points))
	start := points[0].Date
	for _, p := range points {
		if _, err := time.Parse(time.DateOnly, p.Date); err != nil {
			return fmt.Errorf("invalid performance date %q: %w", p.Date, err)
		}
		if _, ok := incoming[p.Date]; ok {
			return fmt.Errorf("duplicate performance date %s", p.Date)
		}
		incoming[p.Date] = p.ChangeBPS
		start = min(start, p.Date)
	}
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()

	rows, err := tx.QueryContext(ctx, `SELECT date, change_bps FROM instrument_performance WHERE isin = ? ORDER BY date`, isin)
	if err != nil {
		return err
	}
	var first, conflict string
	var overlap, matchedReturn bool
	complete := true
	for rows.Next() {
		var date string
		var old int64
		if err := rows.Scan(&date, &old); err != nil {
			rows.Close()
			return err
		}
		if first == "" {
			first = date
			complete = start == first && old == 0 && incoming[first] == 0
		}
		value, ok := incoming[date]
		if !ok {
			complete = false
			continue
		}
		overlap = true
		if value != old && conflict == "" {
			conflict = date
		}
		if value == old && old != 0 {
			matchedReturn = true
		}
	}
	if err := rows.Err(); err != nil {
		return err
	}
	if first != "" && !overlap {
		return errors.New("cannot verify performance baseline without overlapping dates")
	}
	// Only a full chart with the same zero origin and a matching nonzero return can revise saved days.
	if conflict != "" && (!complete || !matchedReturn) {
		return fmt.Errorf("incompatible performance history on %s", conflict)
	}

	stmt, err := tx.PrepareContext(ctx, `INSERT INTO instrument_performance (isin, date, change_bps) VALUES (?, ?, ?)
		ON CONFLICT(isin, date) DO UPDATE SET change_bps = excluded.change_bps
		WHERE change_bps != excluded.change_bps`)
	if err != nil {
		return err
	}
	defer stmt.Close()

	for _, p := range points {
		if _, err := stmt.ExecContext(ctx, isin, p.Date, p.ChangeBPS); err != nil {
			return err
		}
	}

	now := time.Now().UTC().Format(time.RFC3339)
	_, err = tx.ExecContext(ctx,
		`INSERT INTO instrument_performance_meta (isin, fetched_at, point_count) SELECT ?, ?, COUNT(*) FROM instrument_performance WHERE isin = ?
		 ON CONFLICT(isin) DO UPDATE SET fetched_at = excluded.fetched_at, point_count = excluded.point_count`,
		isin, now, isin)
	if err != nil {
		return err
	}

	return tx.Commit()
}
