package store

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"time"

	"github.com/roarc0/squirrel/backend/internal/portfolio"
)

func (s *Store) ListHoldings(ctx context.Context, userID string) ([]portfolio.Holding, error) {
	rows, err := s.db.QueryContext(ctx, `
		SELECT h.id, h.account_id, h.instrument_id, a.name, a.currency, i.name, i.isin, i.ticker, i.instrument_type, i.asset_class, i.ter_bps,
			h.invested_minor, h.value_minor, h.tax_bps, h.is_pac, h.pac_bps, h.pac_frequency, COALESCE(h.notes, ''), h.updated_at, h.value_confirmed_at, h.invested_confirmed_at
		FROM holdings h
		JOIN accounts a ON a.id = h.account_id
		JOIN instruments i ON i.id = h.instrument_id
		WHERE a.user_id = ? AND a.archived = 0
		ORDER BY h.is_pac DESC, h.value_minor DESC, i.name`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var holdings []portfolio.Holding
	totals := make(map[string]int64)
	for rows.Next() {
		var holding portfolio.Holding
		var isPacInt int
		if err := rows.Scan(&holding.ID, &holding.AccountID, &holding.InstrumentID, &holding.AccountName, &holding.Currency, &holding.InstrumentName, &holding.InstrumentISIN, &holding.InstrumentTicker, &holding.InstrumentType, &holding.AssetClass, &holding.TERBPS, &holding.InvestedMinor, &holding.ValueMinor, &holding.TaxBPS, &isPacInt, &holding.PACBPS, &holding.PACFrequency, &holding.Notes, &holding.UpdatedAt, &holding.ValueConfirmedAt, &holding.InvestedConfirmedAt); err != nil {
			return nil, err
		}
		holding.IsPAC = isPacInt != 0
		if holding.PACFrequency == "" {
			holding.PACFrequency = "monthly"
		}
		holdings = append(holdings, holding)
		totals[holding.Currency] += holding.ValueMinor
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	for index := range holdings {
		if total := totals[holdings[index].Currency]; total > 0 {
			holdings[index].ActualBPS = (holdings[index].ValueMinor*10_000 + total/2) / total
		}
	}
	return holdings, nil
}

func (s *Store) GetHolding(ctx context.Context, id int64, userID string) (*portfolio.Holding, error) {
	var h portfolio.Holding
	var isPacInt int
	err := s.db.QueryRowContext(ctx, `
		SELECT h.id, h.account_id, h.instrument_id, a.name, a.currency, i.name, i.isin, i.ticker, i.instrument_type, i.asset_class, i.ter_bps,
			h.invested_minor, h.value_minor, h.tax_bps, h.is_pac, h.pac_bps, h.pac_frequency, COALESCE(h.notes, ''), h.updated_at, h.value_confirmed_at, h.invested_confirmed_at
		FROM holdings h
		JOIN accounts a ON a.id = h.account_id
		JOIN instruments i ON i.id = h.instrument_id
		WHERE h.id = ? AND a.user_id = ?`, id, userID).Scan(
		&h.ID, &h.AccountID, &h.InstrumentID, &h.AccountName, &h.Currency, &h.InstrumentName, &h.InstrumentISIN, &h.InstrumentTicker, &h.InstrumentType, &h.AssetClass, &h.TERBPS,
		&h.InvestedMinor, &h.ValueMinor, &h.TaxBPS, &isPacInt, &h.PACBPS, &h.PACFrequency, &h.Notes, &h.UpdatedAt, &h.ValueConfirmedAt, &h.InvestedConfirmedAt,
	)
	if err != nil {
		return nil, err
	}
	h.IsPAC = isPacInt != 0
	if h.PACFrequency == "" {
		h.PACFrequency = "monthly"
	}
	return &h, nil
}

func (s *Store) SaveHolding(ctx context.Context, holding *portfolio.Holding) error {
	if err := portfolio.ValidateHolding(*holding); err != nil {
		return err
	}

	holding.IsPAC = holding.PACBPS > 0
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()

	// Validate DB constraint: total PAC allocation percentage for an account cannot exceed 100% (10,000 bps)
	if holding.PACBPS > 0 {
		var currentSum int64
		if err := tx.QueryRowContext(ctx, `SELECT COALESCE(SUM(pac_bps), 0) FROM holdings WHERE account_id = ? AND id != ?`, holding.AccountID, holding.ID).Scan(&currentSum); err != nil {
			return err
		}
		if currentSum+holding.PACBPS > 10_000 {
			return fmt.Errorf("total PAC allocation for this account would be %d.%02d%% (max allowed is 100.00%%)", (currentSum+holding.PACBPS)/100, (currentSum+holding.PACBPS)%100)
		}
	}

	now := time.Now().UTC().Format(time.RFC3339)
	isPacInt := 0
	if holding.IsPAC {
		isPacInt = 1
	}
	if holding.PACFrequency == "" {
		holding.PACFrequency = "monthly"
	}
	if holding.ID == 0 {
		err := tx.QueryRowContext(ctx, `
			INSERT INTO holdings (account_id, instrument_id, invested_minor, value_minor, tax_bps, is_pac, pac_bps, pac_frequency, notes, updated_at, value_confirmed_at, invested_confirmed_at)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
			ON CONFLICT(account_id, instrument_id) DO NOTHING
			RETURNING id`, holding.AccountID, holding.InstrumentID, holding.InvestedMinor, holding.ValueMinor, holding.TaxBPS, isPacInt, holding.PACBPS, holding.PACFrequency, holding.Notes, now, now, now).Scan(&holding.ID)
		if err != nil {
			if errors.Is(err, sql.ErrNoRows) {
				return errors.New("this investment already exists in the account, edit the existing holding")
			}
			return err
		}
		holding.ValueConfirmedAt, holding.InvestedConfirmedAt = now, now
	} else {
		// A target belongs to one account and security, never to its replacement.
		if _, err := tx.ExecContext(ctx, `DELETE FROM allocation_targets WHERE holding_id IN (SELECT id FROM holdings WHERE id=? AND (account_id<>? OR instrument_id<>?))`, holding.ID, holding.AccountID, holding.InstrumentID); err != nil {
			return err
		}
		// Guard against moving to an (account, instrument) pair that already exists.
		var conflict int64
		if err := tx.QueryRowContext(ctx, `SELECT id FROM holdings WHERE account_id=? AND instrument_id=? AND id!=?`, holding.AccountID, holding.InstrumentID, holding.ID).Scan(&conflict); err == nil {
			return fmt.Errorf("a holding for this instrument already exists in this account — delete the duplicate first")
		} else if !errors.Is(err, sql.ErrNoRows) {
			return err
		}
		err := tx.QueryRowContext(ctx, `UPDATE holdings SET
			value_confirmed_at=CASE WHEN account_id<>?1 OR instrument_id<>?2 THEN '' WHEN value_minor<>?4 THEN ?10 ELSE value_confirmed_at END,
			invested_confirmed_at=CASE WHEN account_id<>?1 OR instrument_id<>?2 THEN '' WHEN invested_minor<>?3 THEN ?10 ELSE invested_confirmed_at END,
			account_id=?1, instrument_id=?2, invested_minor=?3, value_minor=?4, tax_bps=?5, is_pac=?6,
			pac_bps=?7, pac_frequency=?8, notes=?9, updated_at=?10 WHERE id=?11
			RETURNING value_confirmed_at, invested_confirmed_at`,
			holding.AccountID, holding.InstrumentID, holding.InvestedMinor, holding.ValueMinor, holding.TaxBPS, isPacInt,
			holding.PACBPS, holding.PACFrequency, holding.Notes, now, holding.ID).Scan(&holding.ValueConfirmedAt, &holding.InvestedConfirmedAt)
		if err == sql.ErrNoRows {
			return errors.New("holding not found")
		}
		if err != nil {
			return err
		}
	}
	if err := tx.Commit(); err != nil {
		return err
	}
	holding.UpdatedAt = now
	return nil
}

func (s *Store) DeleteHolding(ctx context.Context, id int64, userID string) error {
	result, err := s.db.ExecContext(ctx, `DELETE FROM holdings WHERE id=? AND account_id IN (SELECT id FROM accounts WHERE user_id=?)`, id, userID)
	if err != nil {
		return err
	}
	if changed, _ := result.RowsAffected(); changed == 0 {
		return errors.New("holding not found")
	}
	return nil
}
