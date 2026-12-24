package store

import (
	"context"
	"database/sql"
	"errors"
	"slices"
	"time"

	"github.com/roarc0/squirrel/backend/internal/portfolio"
)

type AllocationTarget struct {
	HoldingID, InstrumentID int64
	Weight, Previous        *int64
}

type InvestmentActivity struct {
	ID         int64  `json:"-"`
	ISIN       string `json:"isin"`
	ObservedOn string `json:"observed_on"`
	Kind       string `json:"kind"`
	Amount     *int64 `json:"amount_minor"`
}

func (e InvestmentActivity) validate() error {
	if !portfolio.ValidISIN(e.ISIN) || e.Amount == nil || *e.Amount < 0 || *e.Amount > 1_000_000_000_000 {
		return errors.New("invalid security or amount")
	}
	if _, err := time.Parse(time.DateOnly, e.ObservedOn); err != nil || e.ObservedOn > time.Now().Format(time.DateOnly) {
		return errors.New("invalid or future activity date")
	}
	switch e.Kind {
	case "valuation":
	case "contribution", "withdrawal", "dividend", "fee":
		if *e.Amount == 0 {
			return errors.New("enter a positive amount")
		}
	default:
		return errors.New("invalid activity kind")
	}
	return nil
}

func checkRecordAccount(ctx context.Context, tx *sql.Tx, user string, id int64, currency string) error {
	var found bool
	if err := tx.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM accounts WHERE id=? AND user_id=? AND currency=? AND archived=0)`, id, user, currency).Scan(&found); err != nil {
		return err
	}
	if !found {
		return errors.New("account or currency unavailable")
	}
	return nil
}

func readActivity(ctx context.Context, tx *sql.Tx, id int64) ([]InvestmentActivity, error) {
	rows, err := tx.QueryContext(ctx, `SELECT id,isin,observed_on,kind,amount_minor FROM investment_activity WHERE account_id=? ORDER BY observed_on,isin,kind`, id)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var entries []InvestmentActivity
	for rows.Next() {
		var e InvestmentActivity
		if err := rows.Scan(&e.ID, &e.ISIN, &e.ObservedOn, &e.Kind, &e.Amount); err != nil {
			return nil, err
		}
		entries = append(entries, e)
	}
	return entries, rows.Err()
}

func (s *Store) AllocationTargets(ctx context.Context, user string) ([]AllocationTarget, error) {
	return scanTargets(s.db.QueryContext(ctx, `SELECT h.id,h.instrument_id,t.weight_bps
		FROM holdings h JOIN allocation_targets t ON t.holding_id=h.id JOIN accounts a ON a.id=h.account_id
		WHERE a.user_id=? AND a.archived=0 ORDER BY h.id`, user))
}

func readTargets(ctx context.Context, tx *sql.Tx, id int64) ([]AllocationTarget, error) {
	return scanTargets(tx.QueryContext(ctx, `SELECT h.id,h.instrument_id,t.weight_bps FROM holdings h LEFT JOIN allocation_targets t ON t.holding_id=h.id WHERE h.account_id=? ORDER BY h.id`, id))
}

func scanTargets(rows *sql.Rows, err error) ([]AllocationTarget, error) {
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var items []AllocationTarget
	for rows.Next() {
		var item AllocationTarget
		if err := rows.Scan(&item.HoldingID, &item.InstrumentID, &item.Weight); err != nil {
			return nil, err
		}
		items = append(items, item)
	}
	return items, rows.Err()
}

func (s *Store) InvestmentRecords(ctx context.Context, user string, id int64, currency string) ([]AllocationTarget, []InvestmentActivity, error) {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, nil, err
	}
	defer tx.Rollback()
	if err := checkRecordAccount(ctx, tx, user, id, currency); err != nil {
		return nil, nil, err
	}
	targets, err := readTargets(ctx, tx, id)
	if err != nil {
		return nil, nil, err
	}
	entries, err := readActivity(ctx, tx, id)
	return targets, entries, err
}

func (s *Store) SaveAllocationTargets(ctx context.Context, user string, id int64, currency string, items []AllocationTarget) error {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if err := checkRecordAccount(ctx, tx, user, id, currency); err != nil {
		return err
	}
	current, err := readTargets(ctx, tx, id)
	if err != nil {
		return err
	}
	stale := errors.New("positions or targets changed, reload before saving")
	if len(items) != len(current) || len(items) == 0 {
		return stale
	}
	incoming := map[int64]AllocationTarget{}
	var total int64
	for _, item := range items {
		if item.Weight == nil || *item.Weight < 0 || *item.Weight > 10000 {
			return errors.New("each target must be between 0 and 100%")
		}
		total += *item.Weight
		incoming[item.HoldingID] = item
	}
	if total != 10000 {
		return errors.New("targets must total 100%")
	}
	for _, old := range current {
		item, ok := incoming[old.HoldingID]
		if !ok || old.InstrumentID != item.InstrumentID || (old.Weight == nil) != (item.Previous == nil) || old.Weight != nil && *old.Weight != *item.Previous {
			return stale
		}
		if _, err := tx.ExecContext(ctx, `INSERT INTO allocation_targets(holding_id,weight_bps) VALUES (?,?) ON CONFLICT(holding_id) DO UPDATE SET weight_bps=excluded.weight_bps`, old.HoldingID, *item.Weight); err != nil {
			return err
		}
	}
	return tx.Commit()
}

type ReviewedActivity struct {
	AccountID, InstrumentID int64
	HoldingID               *int64
	Currency                string
	Entry                   InvestmentActivity
	ExpectedAmountMinor     *int64
}

// Check the final position, so a new or closed holding can have a closing value in this same review.
func (item ReviewedActivity) apply(ctx context.Context, tx *sql.Tx, user string, changes []HoldingChange) error {
	if item.HoldingID == nil && !slices.ContainsFunc(changes, func(c HoldingChange) bool {
		return c.Kind == "add" && c.Holding.AccountID == item.AccountID && c.Holding.InstrumentID == item.InstrumentID
	}) {
		return errors.New("select an existing or newly added holding")
	}
	var id, value int64
	err := tx.QueryRowContext(ctx, `SELECT h.id,h.value_minor FROM holdings h
		JOIN accounts a ON a.id=h.account_id JOIN instruments i ON i.id=h.instrument_id
		WHERE a.user_id=? AND a.archived=0 AND a.currency=? AND a.id=? AND i.id=? AND i.isin=?`,
		user, item.Currency, item.AccountID, item.InstrumentID, item.Entry.ISIN).Scan(&id, &value)
	if errors.Is(err, sql.ErrNoRows) || (err == nil && item.HoldingID != nil && *item.HoldingID != id) {
		return errors.New("activity position changed or unavailable, reload before saving")
	}
	if err != nil {
		return err
	}
	if item.Entry.Kind == "valuation" && (item.Entry.Amount == nil || *item.Entry.Amount != value) {
		return errors.New("closing value differs from the reviewed position")
	}
	e := item.Entry
	if e.ID == 0 && item.ExpectedAmountMinor == nil {
		return insertActivity(ctx, tx, item.AccountID, e)
	}
	if e.ID <= 0 || item.ExpectedAmountMinor == nil || item.HoldingID == nil || e.Kind == "valuation" {
		return errors.New("correction requires an existing movement and its saved total")
	}
	if err := e.validate(); err != nil {
		return err
	}
	result, err := tx.ExecContext(ctx, `UPDATE investment_activity SET amount_minor=?
		WHERE id=? AND account_id=? AND isin=? AND observed_on=? AND kind=? AND amount_minor=?`,
		*e.Amount, e.ID, item.AccountID, e.ISIN, e.ObservedOn, e.Kind, *item.ExpectedAmountMinor)
	if err != nil {
		return err
	}
	if n, err := result.RowsAffected(); err != nil || n != 1 {
		return errors.New("saved daily total changed or disappeared, reload before saving")
	}
	return nil
}

func insertActivity(ctx context.Context, tx *sql.Tx, id int64, e InvestmentActivity) error {
	if err := e.validate(); err != nil {
		return err
	}
	r, err := tx.ExecContext(ctx, `INSERT INTO investment_activity(account_id,isin,observed_on,kind,amount_minor) VALUES(?,?,?,?,?) ON CONFLICT DO NOTHING`, id, e.ISIN, e.ObservedOn, e.Kind, *e.Amount)
	if err != nil {
		return err
	}
	if n, _ := r.RowsAffected(); n == 0 {
		return errors.New("this daily total already exists, remove it before entering a correction")
	}
	return nil
}

func (s *Store) AddInvestmentActivity(ctx context.Context, user string, id int64, currency string, e InvestmentActivity) error {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if err := checkRecordAccount(ctx, tx, user, id, currency); err != nil {
		return err
	}
	if err := insertActivity(ctx, tx, id, e); err != nil {
		return err
	}
	return tx.Commit()
}

func (s *Store) DeleteInvestmentActivity(ctx context.Context, user string, accountID, id int64) error {
	r, err := s.db.ExecContext(ctx, `DELETE FROM investment_activity WHERE id=? AND account_id=? AND account_id IN (SELECT id FROM accounts WHERE user_id=? AND archived=0)`, id, accountID, user)
	if err != nil {
		return err
	}
	if n, _ := r.RowsAffected(); n == 0 {
		return errors.New("activity unavailable")
	}
	return nil
}
