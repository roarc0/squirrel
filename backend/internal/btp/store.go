package btp

import (
	"context"
	"database/sql"
	"fmt"
	"time"
)

type Store struct {
	db *sql.DB
}

func NewStore(db *sql.DB) *Store {
	return &Store{db: db}
}

func (s *Store) SaveBtpsCache(ctx context.Context, btps []BTP) error {
	if len(btps) == 0 {
		return fmt.Errorf("empty BTP catalog")
	}
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()

	var latest string
	if err := tx.QueryRowContext(ctx, `SELECT COALESCE(MAX(snapshot_at),'') FROM btp_cache`).Scan(&latest); err != nil {
		return err
	}
	var incoming string
	for _, b := range btps {
		incoming = max(incoming, b.SnapshotAt)
	}
	if incoming < latest {
		return fmt.Errorf("BTP snapshot older than the cached prices")
	}
	if _, err := tx.ExecContext(ctx, `DELETE FROM btp_cache`); err != nil {
		return fmt.Errorf("delete old btp_cache: %w", err)
	}

	stmt, err := tx.PrepareContext(ctx, `
		INSERT INTO btp_cache (
			isin, name, bond_type, price, coupon, expiry_date, maturity_years,
			duration_mac, duration_mod, rate_hike_impact, simple_yield_net,
			simple_yield_gross, ytm_gross, ytm_net, total_return_net,
			total_return_gross, score, tier_rank, is_traded, scraped_at, snapshot_at, period_coupon
		) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
	`)
	if err != nil {
		return fmt.Errorf("prepare insert btp_cache: %w", err)
	}
	defer stmt.Close()

	for _, b := range btps {
		isTraded := 0
		if b.IsTraded {
			isTraded = 1
		}
		_, err := stmt.ExecContext(ctx,
			b.ISIN, b.Name, string(b.BondType), b.Price, b.Coupon, b.ExpiryDate, b.MaturityYears,
			b.DurationMac, b.DurationMod, b.RateHikeImpact, b.SimpleYieldNet,
			b.SimpleYieldGross, b.YTMGross, b.YTMNet, b.TotalReturnNet,
			b.TotalReturnGross, b.Score, b.TierRank, isTraded, b.ScrapedAt, b.SnapshotAt, b.PeriodCoupon,
		)
		if err != nil {
			return fmt.Errorf("insert btp %s: %w", b.ISIN, err)
		}
	}

	return tx.Commit()
}

func (s *Store) GetBtps(ctx context.Context, userID string) ([]BTP, string, error) {
	rows, err := s.db.QueryContext(ctx, `
		SELECT isin, name, bond_type, price, coupon, expiry_date, maturity_years,
		       duration_mac, duration_mod, rate_hike_impact, simple_yield_net,
		       simple_yield_gross, ytm_gross, ytm_net, total_return_net,
		       total_return_gross, score, tier_rank, is_traded, scraped_at, snapshot_at, period_coupon,
		       EXISTS(SELECT 1 FROM btp_starred WHERE user_id = ? AND isin = btp_cache.isin)
		FROM btp_cache
		ORDER BY score DESC
	`, userID)
	if err != nil {
		return nil, "", err
	}
	defer rows.Close()

	var result []BTP
	lastUpdated := ""

	for rows.Next() {
		var b BTP
		var bondTypeStr string
		var isTradedInt int
		err := rows.Scan(
			&b.ISIN, &b.Name, &bondTypeStr, &b.Price, &b.Coupon, &b.ExpiryDate, &b.MaturityYears,
			&b.DurationMac, &b.DurationMod, &b.RateHikeImpact, &b.SimpleYieldNet,
			&b.SimpleYieldGross, &b.YTMGross, &b.YTMNet, &b.TotalReturnNet,
			&b.TotalReturnGross, &b.Score, &b.TierRank, &isTradedInt, &b.ScrapedAt, &b.SnapshotAt, &b.PeriodCoupon, &b.IsStarred,
		)
		if err != nil {
			return nil, "", err
		}
		b.BondType = BondType(bondTypeStr)
		b.IsTraded = isTradedInt == 1
		if b.ScrapedAt > lastUpdated {
			lastUpdated = b.ScrapedAt
		}
		result = append(result, b)
	}

	return result, lastUpdated, rows.Err()
}

func (s *Store) ToggleStar(ctx context.Context, userID string, isin string, starred bool) (bool, error) {
	nowStr := time.Now().Format("2006-01-02 15:04:05")
	if starred {
		_, err := s.db.ExecContext(ctx, `
			INSERT INTO btp_starred (user_id, isin, created_at) VALUES (?, ?, ?)
			ON CONFLICT(user_id, isin) DO NOTHING
		`, userID, isin, nowStr)
		if err != nil {
			return false, err
		}
		return true, nil
	}

	_, err := s.db.ExecContext(ctx, `DELETE FROM btp_starred WHERE user_id = ? AND isin = ?`, userID, isin)
	if err != nil {
		return false, err
	}
	return false, nil
}
