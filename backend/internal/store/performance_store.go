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
	for _, p := range points {
		if _, err := time.Parse(time.DateOnly, p.Date); err != nil {
			return fmt.Errorf("invalid performance date %q: %w", p.Date, err)
		}
	}
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()

	rows, err := tx.QueryContext(ctx, `SELECT date,change_bps FROM instrument_performance WHERE isin=?`, isin)
	if err != nil {
		return err
	}
	history := map[string]int64{}
	for rows.Next() {
		var date string
		var value int64
		if err := rows.Scan(&date, &value); err != nil {
			rows.Close()
			return err
		}
		history[date] = value
	}
	if err := rows.Err(); err != nil {
		return err
	}
	overlap := len(history) == 0
	seen := map[string]bool{}
	for _, p := range points {
		if seen[p.Date] {
			return fmt.Errorf("duplicate performance date %s", p.Date)
		}
		seen[p.Date] = true
		if old, ok := history[p.Date]; ok {
			if old != p.ChangeBPS {
				return fmt.Errorf("incompatible performance history on %s", p.Date)
			}
			overlap = true
		}
	}
	if !overlap {
		return errors.New("cannot verify performance baseline without overlapping dates")
	}

	stmt, err := tx.PrepareContext(ctx, `INSERT INTO instrument_performance (isin, date, change_bps) VALUES (?, ?, ?) ON CONFLICT(isin, date) DO NOTHING`)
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
