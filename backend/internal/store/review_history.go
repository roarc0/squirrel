package store

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"time"
)

// Only changed rows are retained. The full state fingerprint protects the daily
// snapshot against intervening edits, including edits made outside this dialog.
type ReviewRow struct {
	Kind, Label, Currency, Checked, BasisChecked, Updated, Extra string
	ID, Account, Instrument, Amount, Basis, PAC                  int64
}
type ReviewDelta struct{ Before, After ReviewRow }
type reviewLog struct {
	Day         string
	Fingerprint [32]byte
	Original    [32]byte
	Rows        []ReviewDelta
}
type SavedReview struct {
	ID                int64
	SavedAt, UndoneAt string
	CanUndo           bool
	Rows              []ReviewDelta
}

type reviewState map[string]ReviewRow

func readReviewState(ctx context.Context, tx *sql.Tx, user, day string) (reviewState, error) {
	rows, err := tx.QueryContext(ctx, `
 WITH owned AS (SELECT * FROM accounts WHERE user_id=?1 AND archived=0)
 SELECT 'cash',id,id,0,name,currency,balance_minor,0,0,balance_confirmed_at,'',updated_at,created_at FROM owned
 UNION ALL
 SELECT 'holding',h.id,a.id,h.instrument_id,a.name || ' · ' || i.isin,a.currency,h.value_minor,h.invested_minor,h.pac_bps,
 h.value_confirmed_at,h.invested_confirmed_at,h.updated_at,
 json_array(h.tax_bps,h.pac_frequency,h.notes,t.weight_bps)
 FROM holdings h JOIN owned a ON a.id=h.account_id JOIN instruments i ON i.id=h.instrument_id
 LEFT JOIN allocation_targets t ON t.holding_id=h.id
 UNION ALL
 SELECT 'activity',e.id,a.id,0,a.name || ' · ' || e.isin || ' · ' || e.observed_on || ' · ' || e.kind,
 a.currency,e.amount_minor,0,0,'','','','' FROM investment_activity e JOIN owned a ON a.id=e.account_id
 UNION ALL
 SELECT 'snapshot',s.id,0,0,s.observed_on,'',0,0,0,'','',s.created_at,
 (SELECT json_group_array(json_array(account_name,currency,kind,asset_key,asset_name,invested_minor,value_minor,tax_bps) ORDER BY id)
 FROM snapshot_entries WHERE snapshot_id=s.id)
 FROM snapshots s WHERE s.user_id=?1 AND s.observed_on=?2`, user, day)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	state := reviewState{}
	for rows.Next() {
		var r ReviewRow
		if err := rows.Scan(&r.Kind, &r.ID, &r.Account, &r.Instrument, &r.Label, &r.Currency, &r.Amount, &r.Basis, &r.PAC, &r.Checked, &r.BasisChecked, &r.Updated, &r.Extra); err != nil {
			return nil, err
		}
		state[fmt.Sprintf("%s:%d", r.Kind, r.ID)] = r
	}
	return state, rows.Err()
}

func (state reviewState) fingerprint() [32]byte {
	data, _ := json.Marshal(state)
	return sha256.Sum256(data)
}

func recordReview(ctx context.Context, tx *sql.Tx, user, day, now string, before reviewState) error {
	after, err := readReviewState(ctx, tx, user, day)
	if err != nil {
		return err
	}
	log := reviewLog{Day: day, Fingerprint: after.fingerprint(), Original: before.fingerprint()}
	var keys []string
	for key, row := range before {
		if row != after[key] {
			keys = append(keys, key)
		}
	}
	for key := range after {
		if _, ok := before[key]; !ok {
			keys = append(keys, key)
		}
	}
	if len(keys) == 0 {
		return nil
	}
	slices.Sort(keys)
	for _, key := range keys {
		log.Rows = append(log.Rows, ReviewDelta{before[key], after[key]})
	}
	data, err := json.Marshal(log)
	if err != nil {
		return err
	}
	if _, err = tx.ExecContext(ctx, "INSERT INTO review_history(user_id,saved_at,changes) VALUES(?,?,?)", user, now, string(data)); err != nil {
		return err
	}
	_, err = tx.ExecContext(ctx, `DELETE FROM review_history WHERE user_id=? AND id NOT IN
 (SELECT id FROM review_history WHERE user_id=? ORDER BY id DESC LIMIT 20)`, user, user)
	return err
}

func (s *Store) ListReviews(ctx context.Context, user string) ([]SavedReview, error) {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	rows, err := tx.QueryContext(ctx, "SELECT id,saved_at,undone_at,changes FROM review_history WHERE user_id=? ORDER BY id DESC", user)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var result []SavedReview
	var top reviewLog
	latest := -1
	for rows.Next() {
		var r SavedReview
		var raw []byte
		var log reviewLog
		if err := rows.Scan(&r.ID, &r.SavedAt, &r.UndoneAt, &raw); err != nil {
			return nil, err
		}
		if err := json.Unmarshal(raw, &log); err != nil {
			return nil, err
		}
		r.Rows = log.Rows
		if latest < 0 && r.UndoneAt == "" {
			latest = len(result)
			top = log
		}
		result = append(result, r)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	if latest >= 0 {
		current, err := readReviewState(ctx, tx, user, top.Day)
		if err != nil {
			return nil, err
		}
		result[latest].CanUndo = current.fingerprint() == top.Fingerprint
	}
	return result, nil
}

func (s *Store) UndoReview(ctx context.Context, user string, id int64) error {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	var raw []byte
	var log reviewLog
	var latest int64
	err = tx.QueryRowContext(ctx, "SELECT id,changes FROM review_history WHERE user_id=? AND undone_at='' ORDER BY id DESC LIMIT 1", user).Scan(&latest, &raw)
	stale := errors.New("portfolio or history changed since this review, reload before continuing")
	if errors.Is(err, sql.ErrNoRows) {
		return stale
	}
	if err != nil {
		return err
	}
	if latest != id {
		return stale
	}
	if err = json.Unmarshal(raw, &log); err != nil {
		return err
	}
	current, err := readReviewState(ctx, tx, user, log.Day)
	if err != nil {
		return err
	}
	if current.fingerprint() != log.Fingerprint {
		return stale
	}
	for _, d := range log.Rows {
		if err := restoreReviewRow(ctx, tx, user, d); err != nil {
			return fmt.Errorf("cannot restore this review: %w", err)
		}
	}
	restored, err := readReviewState(ctx, tx, user, log.Day)
	if err != nil {
		return err
	}
	if restored.fingerprint() != log.Original {
		return errors.New("could not restore the complete review, no changes saved")
	}
	if _, err := tx.ExecContext(ctx, "UPDATE review_history SET undone_at=? WHERE id=? AND user_id=?", time.Now().UTC().Format(time.RFC3339Nano), id, user); err != nil {
		return err
	}
	return tx.Commit()
}

func restoreReviewRow(ctx context.Context, tx *sql.Tx, user string, d ReviewDelta) error {
	b, a := d.Before, d.After
	var err error
	switch {
	case b.Kind == "cash":
		_, err = tx.ExecContext(ctx, `UPDATE accounts SET balance_minor=?,balance_confirmed_at=?,updated_at=? WHERE id=? AND user_id=?`, b.Amount, b.Checked, b.Updated, b.ID, user)
	case b.Kind == "holding" && a.ID == 0:
		_, err = tx.ExecContext(ctx, `INSERT INTO holdings(id,account_id,instrument_id,value_minor,invested_minor,pac_bps,is_pac,value_confirmed_at,invested_confirmed_at,updated_at,tax_bps,pac_frequency,notes)
 SELECT ?1,?2,?3,?4,?5,?6,?6>0,?7,?8,?9,json_extract(?10,'$[0]'),json_extract(?10,'$[1]'),json_extract(?10,'$[2]')
 FROM accounts WHERE id=?2 AND user_id=?11`, b.ID, b.Account, b.Instrument, b.Amount, b.Basis, b.PAC, b.Checked, b.BasisChecked, b.Updated, b.Extra, user)
		if err == nil {
			_, err = tx.ExecContext(ctx, `INSERT INTO allocation_targets SELECT ?1,json_extract(?2,'$[3]') WHERE json_extract(?2,'$[3]') IS NOT NULL`, b.ID, b.Extra)
		}
	case b.Kind == "holding":
		_, err = tx.ExecContext(ctx, `UPDATE holdings SET value_minor=?,invested_minor=?,pac_bps=?,is_pac=?,value_confirmed_at=?,invested_confirmed_at=?,updated_at=? WHERE id=? AND account_id IN (SELECT id FROM accounts WHERE user_id=?)`,
			b.Amount, b.Basis, b.PAC, b.PAC > 0, b.Checked, b.BasisChecked, b.Updated, b.ID, user)
	case a.Kind == "holding":
		_, err = tx.ExecContext(ctx, `DELETE FROM holdings WHERE id=? AND account_id IN (SELECT id FROM accounts WHERE user_id=?)`, a.ID, user)
	case b.Kind == "activity":
		_, err = tx.ExecContext(ctx, `UPDATE investment_activity SET amount_minor=? WHERE id=? AND account_id IN (SELECT id FROM accounts WHERE user_id=?)`, b.Amount, b.ID, user)
	case a.Kind == "activity":
		_, err = tx.ExecContext(ctx, `DELETE FROM investment_activity WHERE id=? AND account_id IN (SELECT id FROM accounts WHERE user_id=?)`, a.ID, user)
	case b.Kind == "snapshot":
		if _, err = tx.ExecContext(ctx, "UPDATE snapshots SET created_at=? WHERE id=? AND user_id=?", b.Updated, b.ID, user); err != nil {
			return err
		}
		if _, err = tx.ExecContext(ctx, "DELETE FROM snapshot_entries WHERE snapshot_id=? AND snapshot_id IN (SELECT id FROM snapshots WHERE user_id=?)", b.ID, user); err != nil {
			return err
		}
		_, err = tx.ExecContext(ctx, `INSERT INTO snapshot_entries(snapshot_id,account_name,currency,kind,asset_key,asset_name,invested_minor,value_minor,tax_bps)
 SELECT ?1,value->>0,value->>1,value->>2,value->>3,value->>4,value->>5,value->>6,value->>7 FROM json_each(?2)
 WHERE ?1 IN (SELECT id FROM snapshots WHERE user_id=?3) ORDER BY key`, b.ID, b.Extra, user)
	case a.Kind == "snapshot":
		_, err = tx.ExecContext(ctx, "DELETE FROM snapshots WHERE id=? AND user_id=?", a.ID, user)
	default:
		return errors.New("unknown review change")
	}
	return err
}
