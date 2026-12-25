package store

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/roarc0/squirrel/backend/internal/portfolio"
)

func (s *Store) SaveSnapshot(ctx context.Context, observedOn string, userID string, replaceID int64) error {
	if _, err := time.Parse(time.DateOnly, observedOn); err != nil {
		return errors.New("snapshot date must use YYYY-MM-DD")
	}
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if err := saveSnapshotTx(ctx, tx, observedOn, userID, replaceID); err != nil {
		return err
	}
	return tx.Commit()
}

func saveSnapshotTx(ctx context.Context, tx *sql.Tx, observedOn string, userID string, replaceID int64) error {
	userFilter := ` AND user_id=?`
	userArgs := []any{userID}

	var accountCount int
	if err := tx.QueryRowContext(ctx, `SELECT COUNT(*) FROM accounts WHERE archived=0`+userFilter, userArgs...).Scan(&accountCount); err != nil {
		return err
	}
	if accountCount == 0 {
		return errors.New("add an account before saving a snapshot")
	}
	var snapshotID int64
	now := time.Now().UTC().Format(time.RFC3339)
	if err := tx.QueryRowContext(ctx, `
		INSERT INTO snapshots (user_id, observed_on, created_at) VALUES (?, ?, ?)
		ON CONFLICT(observed_on, user_id) DO UPDATE SET created_at=excluded.created_at WHERE snapshots.id=?
		RETURNING id`, userID, observedOn, now, replaceID).Scan(&snapshotID); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return errors.New("snapshot already exists, reload and confirm replacement")
		}
		return err
	}
	if _, err := tx.ExecContext(ctx, `DELETE FROM snapshot_entries WHERE snapshot_id=?`, snapshotID); err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, `
		INSERT INTO snapshot_entries (snapshot_id, account_name, currency, kind, asset_name, value_minor, tax_bps)
		SELECT ?, name, currency, 'cash', 'Cash', balance_minor, tax_bps FROM accounts WHERE archived=0`+userFilter,
		append([]any{snapshotID}, userArgs...)...); err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, `
		INSERT INTO snapshot_entries (snapshot_id, account_name, currency, kind, asset_key, asset_name, invested_minor, value_minor, tax_bps)
		SELECT ?, a.name, a.currency, 'holding', i.isin, i.name, h.invested_minor, h.value_minor, h.tax_bps
		FROM holdings h JOIN accounts a ON a.id=h.account_id JOIN instruments i ON i.id=h.instrument_id WHERE a.archived=0 AND a.user_id=?`,
		append([]any{snapshotID}, userArgs...)...); err != nil {
		return err
	}
	return nil
}

func (s *Store) ListSnapshots(ctx context.Context, userID string) ([]portfolio.Snapshot, error) {
	return s.SnapshotHistory(ctx, userID, false)
}

func (s *Store) SnapshotHistory(ctx context.Context, userID string, includePositions bool) ([]portfolio.Snapshot, error) {
	// Read totals and historical labels together. An ISIN can span accounts with different basis coverage.
	rows, err := s.db.QueryContext(ctx, `
		SELECT s.id, s.observed_on, e.currency,
			CASE WHEN ?1 AND e.kind='holding' THEN upper(trim(e.asset_key)) END AS isin,
			COALESCE(MIN(NULLIF(trim(e.asset_name),'')), ''),
			SUM(CASE WHEN e.kind='cash' THEN e.value_minor ELSE 0 END),
			SUM(CASE WHEN e.kind='holding' THEN e.invested_minor ELSE 0 END),
			SUM(CASE WHEN e.kind='holding' THEN e.value_minor ELSE 0 END),
			MAX(?1 AND e.kind='holding' AND e.value_minor>0 AND e.invested_minor=0)
		FROM snapshots s JOIN snapshot_entries e ON e.snapshot_id=s.id
		WHERE s.user_id=?2
		GROUP BY s.id, s.observed_on, e.currency, isin ORDER BY s.observed_on, e.currency, isin`, includePositions, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var snapshots []portfolio.Snapshot
	for rows.Next() {
		var row portfolio.Snapshot
		var isin sql.NullString
		var name string
		if err := rows.Scan(&row.ID, &row.ObservedOn, &row.Currency, &isin, &name, &row.CashMinor,
			&row.InvestedMinor, &row.PortfolioMinor, &row.MissingBasis); err != nil {
			return nil, err
		}
		n := len(snapshots)
		if n == 0 || snapshots[n-1].ID != row.ID || snapshots[n-1].Currency != row.Currency {
			snapshots = append(snapshots, portfolio.Snapshot{ID: row.ID, ObservedOn: row.ObservedOn, Currency: row.Currency})
		}
		snap := &snapshots[len(snapshots)-1]
		snap.CashMinor += row.CashMinor
		snap.InvestedMinor += row.InvestedMinor
		snap.PortfolioMinor += row.PortfolioMinor
		snap.TotalMinor += row.CashMinor + row.PortfolioMinor
		snap.MissingBasis = snap.MissingBasis || row.MissingBasis
		if !isin.Valid || snap.AggregateOnly {
			continue
		}
		if !portfolio.ValidISIN(isin.String) {
			snap.AggregateOnly = true
			snap.Positions = nil
			continue
		}
		snap.Positions = append(snap.Positions, portfolio.SnapshotPosition{
			ISIN: isin.String, Name: name, ValueMinor: row.PortfolioMinor,
			InvestedMinor: row.InvestedMinor, MissingBasis: row.MissingBasis,
		})
	}
	return snapshots, rows.Err()
}

func (s *Store) UpdateSnapshot(ctx context.Context, snapshot *portfolio.Snapshot, userID string) error {
	snapshot.Currency = strings.ToUpper(strings.TrimSpace(snapshot.Currency))
	if snapshot.ID <= 0 {
		return errors.New("snapshot is required")
	}
	if err := portfolio.ValidateSnapshot(*snapshot); err != nil {
		return err
	}
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()

	ownerClause := ` AND user_id=?`
	ownerArgs := []any{userID}

	var conflicts, entries int
	var cash, invested, value int64
	queryConflict := `SELECT COUNT(*) FROM snapshots WHERE observed_on=? AND id<>?` + ownerClause
	argsConflict := append([]any{snapshot.ObservedOn, snapshot.ID}, ownerArgs...)
	if err := tx.QueryRowContext(ctx, queryConflict, argsConflict...).Scan(&conflicts); err != nil {
		return err
	}
	if conflicts > 0 {
		return errors.New("a snapshot already exists for that date")
	}
	if err := tx.QueryRowContext(ctx, `SELECT COUNT(*),COALESCE(SUM(CASE WHEN kind='cash' THEN value_minor ELSE 0 END),0),COALESCE(SUM(CASE WHEN kind='holding' THEN invested_minor ELSE 0 END),0),COALESCE(SUM(CASE WHEN kind='holding' THEN value_minor ELSE 0 END),0) FROM snapshot_entries e JOIN snapshots s ON s.id=e.snapshot_id WHERE e.snapshot_id=? AND e.currency=? AND s.user_id=?`, snapshot.ID, snapshot.Currency, userID).Scan(&entries, &cash, &invested, &value); err != nil {
		return err
	}
	if entries == 0 {
		return errors.New("snapshot currency not found")
	}
	result, err := tx.ExecContext(ctx, `UPDATE snapshots SET observed_on=? WHERE id=?`+ownerClause, append([]any{snapshot.ObservedOn, snapshot.ID}, ownerArgs...)...)
	if err != nil {
		return err
	}
	if changed, _ := result.RowsAffected(); changed == 0 {
		return errors.New("snapshot not found")
	}
	if snapshot.CashMinor == cash && snapshot.InvestedMinor == invested && snapshot.PortfolioMinor == value {
		return tx.Commit()
	}
	if _, err := tx.ExecContext(ctx, `DELETE FROM snapshot_entries WHERE snapshot_id=? AND currency=?`, snapshot.ID, snapshot.Currency); err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, `INSERT INTO snapshot_entries (snapshot_id, account_name, currency, kind, asset_name, value_minor, tax_bps) VALUES (?, 'Manual correction', ?, 'cash', 'Cash', ?, 0)`, snapshot.ID, snapshot.Currency, snapshot.CashMinor); err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, `INSERT INTO snapshot_entries (snapshot_id, account_name, currency, kind, asset_key, asset_name, invested_minor, value_minor, tax_bps) VALUES (?, 'Manual correction', ?, 'holding', 'manual', 'Investments', ?, ?, 0)`, snapshot.ID, snapshot.Currency, snapshot.InvestedMinor, snapshot.PortfolioMinor); err != nil {
		return err
	}
	return tx.Commit()
}

func (s *Store) DeleteSnapshot(ctx context.Context, id int64, userID string, allCurrencies bool) error {
	result, err := s.db.ExecContext(ctx, `DELETE FROM snapshots WHERE id=? AND user_id=? AND (? OR (SELECT COUNT(DISTINCT currency) FROM snapshot_entries WHERE snapshot_id=?)<=1)`, id, userID, allCurrencies, id)
	if err != nil {
		return err
	}
	if changed, _ := result.RowsAffected(); changed == 0 {
		return errors.New("snapshot not found")
	}
	return nil
}

type CashUpdate struct {
	ExpectedBalanceMinor *int64
	ExpectedCurrency     *string
	BalanceMinor         int64
	ConfirmUnchanged     bool
}

type PositionUpdate struct {
	ExpectedValueMinor, ExpectedInvestedMinor       *int64
	ExpectedAccountID, ExpectedInstrumentID         *int64
	ExpectedCurrency                                *string
	ValueMinor                                      int64
	InvestedMinor                                   *int64
	ConfirmUnchanged, ConfirmValue, ConfirmInvested bool
}

type HoldingChange struct {
	Kind    string
	Holding portfolio.Holding
}

func applyHoldingChanges(ctx context.Context, tx *sql.Tx, userID, now string, positions map[int64]PositionUpdate, changes []HoldingChange) error {
	seen := make(map[[2]int64]bool, len(changes))
	for _, change := range changes {
		h := change.Holding
		pair := [2]int64{h.AccountID, h.InstrumentID}
		if seen[pair] {
			return errors.New("only one action per account and instrument is allowed")
		}
		seen[pair] = true
		if change.Kind == "add" {
			if err := portfolio.ValidateHolding(h); err != nil {
				return err
			}
			result, err := tx.ExecContext(ctx, `
				INSERT INTO holdings (account_id, instrument_id, value_minor, invested_minor, tax_bps,
					is_pac, pac_bps, pac_frequency, updated_at, value_confirmed_at, invested_confirmed_at)
				SELECT a.id, i.id, ?, ?, ?, 0, 0, 'monthly', ?, ?, ?
				FROM accounts a JOIN instruments i ON i.id=?
				WHERE a.id=? AND a.currency=? AND a.user_id=? AND a.archived=0
				ON CONFLICT(account_id, instrument_id) DO NOTHING`,
				h.ValueMinor, h.InvestedMinor, h.TaxBPS, now, now, now, h.InstrumentID, h.AccountID, h.Currency, userID)
			if err != nil {
				return fmt.Errorf("add holding: %w", err)
			}
			if n, err := result.RowsAffected(); err != nil || n != 1 {
				return errors.New("position already exists or the account or instrument is unavailable, reload before saving")
			}
			continue
		}
		if _, overlap := positions[h.ID]; overlap {
			return errors.New("cannot update amounts and apply an action to the same holding")
		}
		// Check the full reviewed state because two edits can share a timestamp.
		const match = ` WHERE id=?1 AND account_id=?2 AND instrument_id=?3 AND value_minor=?4
			AND invested_minor=?5 AND pac_bps=?6 AND updated_at=?7
			AND account_id IN (SELECT id FROM accounts WHERE user_id=?8 AND currency=?9 AND archived=0)`
		args := []any{h.ID, h.AccountID, h.InstrumentID, h.ValueMinor, h.InvestedMinor, h.PACBPS, h.UpdatedAt, userID, h.Currency}
		var result sql.Result
		var err error
		switch change.Kind {
		case "stop_pac":
			result, err = tx.ExecContext(ctx, `UPDATE holdings SET is_pac=0, pac_bps=0, updated_at=?10`+match, append(args, now)...)
		case "close":
			result, err = tx.ExecContext(ctx, `UPDATE holdings SET is_pac=0, pac_bps=0, updated_at=?10,
				value_minor=0, invested_minor=0, value_confirmed_at=?10, invested_confirmed_at=?10`+match, append(args, now)...)
		case "remove":
			result, err = tx.ExecContext(ctx, `DELETE FROM holdings`+match, args...)
		default:
			return errors.New("unknown holding action")
		}
		if err != nil {
			return fmt.Errorf("change holding %d: %w", h.ID, err)
		}
		if n, err := result.RowsAffected(); err != nil || n != 1 {
			return errors.New("holding changed or unavailable, reload before saving")
		}
	}
	return nil
}

type StatementTotal struct {
	Currency         string
	InvestmentsMinor int64
}

type SituationUpdate struct {
	StatementTotals       map[int64]StatementTotal
	Cash                  map[int64]CashUpdate
	Positions             map[int64]PositionUpdate
	Changes               []HoldingChange
	Activity              []ReviewedActivity
	DailyUTCOffsetMinutes *int32
	SaveSnapshot          bool
	ObservedOn            string
	ReplaceID             int64
}

func (s *Store) UpdateSituation(ctx context.Context, userID string, update SituationUpdate) (bool, error) {
	observedOn := update.ObservedOn
	if offset := update.DailyUTCOffsetMinutes; offset != nil {
		if *offset < -12*60 || *offset > 14*60 || update.SaveSnapshot || observedOn != "" || update.ReplaceID != 0 {
			return false, errors.New("daily history requires a local UTC offset and no explicit snapshot")
		}
		changed := len(update.Cash)+len(update.Positions) > 0
		for _, change := range update.Changes {
			changed = changed || change.Kind != "stop_pac"
		}
		if !changed {
			return false, errors.New("daily history requires a balance or position update")
		}
		observedOn = time.Now().UTC().Add(time.Duration(*offset) * time.Minute).Format(time.DateOnly)
	}
	if update.SaveSnapshot {
		if observedOn == "" {
			observedOn = time.Now().Format(time.DateOnly)
		}
		if _, err := time.Parse(time.DateOnly, observedOn); err != nil {
			return false, errors.New("snapshot date must use YYYY-MM-DD")
		}
	}
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return false, err
	}
	defer tx.Rollback()

	now := time.Now().UTC().Format(time.RFC3339Nano)
	before, err := readReviewState(ctx, tx, userID, observedOn)
	if err != nil {
		return false, err
	}

	for id, u := range update.Cash {
		if u.BalanceMinor < 0 || u.BalanceMinor > 1_000_000_000_000 {
			return false, errors.New("account balance is outside the supported range")
		}
		result, err := tx.ExecContext(ctx, `UPDATE accounts SET
			balance_confirmed_at=CASE WHEN ?1 OR balance_minor<>?2 THEN ?3 ELSE balance_confirmed_at END,
			updated_at=CASE WHEN ?1 THEN updated_at ELSE ?3 END, balance_minor=?2
			WHERE id=?4 AND user_id=?5 AND archived=0 AND (NOT ?1 OR balance_minor=?2)
      AND balance_minor=COALESCE(?6, balance_minor) AND currency=COALESCE(?7, currency)`,
			u.ConfirmUnchanged, u.BalanceMinor, now, id, userID, u.ExpectedBalanceMinor, u.ExpectedCurrency)
		if err != nil {
			return false, fmt.Errorf("update account %d cash: %w", id, err)
		}
		if changed, err := result.RowsAffected(); err != nil || changed != 1 {
			return false, errors.New("account changed or unavailable, reload before saving")
		}
	}

	for id, u := range update.Positions {
		if u.ValueMinor < 0 || u.ValueMinor > 1_000_000_000_000 {
			return false, errors.New("holding value is outside the supported range")
		}
		if u.InvestedMinor != nil && (*u.InvestedMinor < 0 || *u.InvestedMinor > 1_000_000_000_000) {
			return false, errors.New("invested value is outside the supported range")
		}
		if (u.ConfirmUnchanged || u.ConfirmInvested) && u.InvestedMinor == nil {
			return false, errors.New("invested amount required for confirmation")
		}
		result, err := tx.ExecContext(ctx, `UPDATE holdings SET
			value_confirmed_at=CASE WHEN ?1 OR value_minor<>?2 THEN ?4 ELSE value_confirmed_at END,
			invested_confirmed_at=CASE WHEN ?12 OR invested_minor<>?3 THEN ?4 ELSE invested_confirmed_at END,
			updated_at=CASE WHEN value_minor=?2 AND invested_minor=COALESCE(?3,invested_minor) THEN updated_at ELSE ?4 END, value_minor=?2, invested_minor=COALESCE(?3, invested_minor)
			WHERE id=?5 AND account_id IN (SELECT id FROM accounts WHERE user_id=?6 AND archived=0
        AND currency=COALESCE(?7, currency))
      AND account_id=COALESCE(?8, account_id) AND instrument_id=COALESCE(?9, instrument_id)
      AND value_minor=COALESCE(?10, value_minor) AND invested_minor=COALESCE(?11, invested_minor)
      AND (NOT ?1 OR value_minor=?2) AND (NOT ?12 OR invested_minor=?3)`,
			u.ConfirmUnchanged || u.ConfirmValue, u.ValueMinor, u.InvestedMinor, now, id, userID,
			u.ExpectedCurrency, u.ExpectedAccountID, u.ExpectedInstrumentID, u.ExpectedValueMinor, u.ExpectedInvestedMinor,
			u.ConfirmUnchanged || u.ConfirmInvested)
		if err != nil {
			return false, fmt.Errorf("update holding %d: %w", id, err)
		}
		if changed, err := result.RowsAffected(); err != nil || changed != 1 {
			return false, errors.New("holding changed or unavailable, reload before saving")
		}
	}

	if err := applyHoldingChanges(ctx, tx, userID, now, update.Positions, update.Changes); err != nil {
		return false, err
	}
	type dailyTotal struct {
		account          int64
		isin, date, kind string
	}
	seen := make(map[dailyTotal]bool, len(update.Activity))
	for _, item := range update.Activity {
		key := dailyTotal{item.AccountID, item.Entry.ISIN, item.Entry.ObservedOn, item.Entry.Kind}
		if seen[key] {
			return false, errors.New("review each daily total only once")
		}
		seen[key] = true
		if err := item.apply(ctx, tx, userID, update.Changes); err != nil {
			return false, err
		}
	}
	// A holding outside the edited rows may have changed since the statement was checked.
	for id, expected := range update.StatementTotals {
		if err := checkRecordAccount(ctx, tx, userID, id, expected.Currency); err != nil {
			return false, err
		}
		var actual int64
		if err := tx.QueryRowContext(ctx, `SELECT COALESCE(SUM(value_minor),0) FROM holdings WHERE account_id=?`, id).Scan(&actual); err != nil {
			return false, err
		}
		if actual != expected.InvestmentsMinor {
			return false, errors.New("investments no longer match the bank total, reload and check the account")
		}
	}
	if update.DailyUTCOffsetMinutes != nil {
		// Read after the writes so a second review sees the first review's full day.
		var protected bool
		err := tx.QueryRowContext(ctx, `
            SELECT s.id, EXISTS (
                SELECT 1 FROM snapshot_entries e WHERE e.snapshot_id=s.id AND (
                    (e.kind='holding' AND length(coalesce(e.asset_key,''))<>12)
                    OR NOT EXISTS (SELECT 1 FROM accounts a WHERE a.user_id=s.user_id AND a.archived=0 AND a.currency=e.currency)
                )
            ) FROM snapshots s WHERE s.user_id=? AND s.observed_on=?`, userID, observedOn).Scan(&update.ReplaceID, &protected)
		if err != nil && !errors.Is(err, sql.ErrNoRows) {
			return false, err
		}
		update.SaveSnapshot = !protected
	}
	if update.SaveSnapshot {
		if err := saveSnapshotTx(ctx, tx, observedOn, userID, update.ReplaceID); err != nil {
			return false, fmt.Errorf("save snapshot: %w", err)
		}
	}
	if err := recordReview(ctx, tx, userID, observedOn, now, before); err != nil {
		return false, err
	}
	if err := tx.Commit(); err != nil {
		return false, err
	}
	return update.SaveSnapshot, nil
}
