package store

import (
	"reflect"
	"testing"
)

func TestUndoReview(t *testing.T) {
	s, err := Open(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	ctx := t.Context()
	seed := []byte(`{"version":1,"app":"squirrel","accounts":[{"name":"Demo","account_type":"bank","currency":"EUR","balance_minor":5,
 "holdings":[{"instrument_isin":"IE00B4L5Y983","pac_frequency":"monthly","value_minor":1000,"invested_minor":600,"is_pac":true,"pac_bps":1000,"target_bps":2000}]}],"snapshots":[]}`)
	for _, user := range []string{"a", "b"} {
		if err := s.RestoreBackup(ctx, user, seed, true, false); err != nil {
			t.Fatal(err)
		}
	}
	a, _ := s.ListAccounts(ctx, "a")
	h, _ := s.ListHoldings(ctx, "a")
	offset := int32(0)
	amount := int64(100)
	activity := ReviewedActivity{AccountID: a[0].ID, InstrumentID: h[0].InstrumentID, Currency: "EUR", HoldingID: &h[0].ID, Entry: InvestmentActivity{ISIN: "IE00B4L5Y983", ObservedOn: "2025-01-03", Kind: "fee", Amount: &amount}}
	edit := SituationUpdate{DailyUTCOffsetMinutes: &offset, Cash: map[int64]CashUpdate{a[0].ID: {BalanceMinor: 700}},
		Positions: map[int64]PositionUpdate{h[0].ID: {ValueMinor: 1100}}, Activity: []ReviewedActivity{activity}}
	save := func(change SituationUpdate) int64 {
		t.Helper()
		if _, err := s.UpdateSituation(ctx, "a", change); err != nil {
			t.Fatal(err)
		}
		history, err := s.ListReviews(ctx, "a")
		if err != nil || len(history) == 0 || !history[0].CanUndo {
			t.Fatal("missing review", err)
		}
		return history[0].ID
	}
	state := func(user string) reviewState {
		t.Helper()
		tx, err := s.db.BeginTx(ctx, nil)
		if err != nil {
			t.Fatal(err)
		}
		defer tx.Rollback()
		var day string
		tx.QueryRow("SELECT observed_on FROM snapshots WHERE user_id=?", user).Scan(&day)
		rows, err := readReviewState(ctx, tx, user, day)
		if err != nil {
			t.Fatal(err)
		}
		return rows
	}
	initial, other := state("a"), state("b")
	first := save(edit)
	changed := state("a")
	if len(changed) != 4 {
		t.Fatal("missing rows")
	}
	if history, err := s.ListReviews(ctx, "b"); err != nil || len(history) != 0 {
		t.Fatal("history crossed users")
	}
	if s.UndoReview(ctx, "b", first) == nil {
		t.Fatal("cross-user undo")
	}
	current, _ := s.ListHoldings(ctx, "a")
	second := save(SituationUpdate{DailyUTCOffsetMinutes: &offset, Changes: []HoldingChange{{Kind: "remove", Holding: current[0]}}})
	if err := s.UndoReview(ctx, "a", first); err == nil {
		t.Fatal("accepted out-of-order undo")
	}
	if err := s.UndoReview(ctx, "a", second); err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(changed, state("a")) {
		t.Fatal("did not restore previous daily state")
	}
	if _, err = s.db.Exec("CREATE TRIGGER fail_undo BEFORE UPDATE ON holdings BEGIN SELECT RAISE(ABORT,'fail'); END"); err != nil {
		t.Fatal(err)
	}
	if s.UndoReview(ctx, "a", first) == nil || !reflect.DeepEqual(changed, state("a")) {
		t.Fatal("partial undo")
	}
	s.db.Exec("DROP TRIGGER fail_undo")
	if err := s.UndoReview(ctx, "a", first); err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(initial, state("a")) || !reflect.DeepEqual(other, state("b")) {
		t.Fatal("original state changed")
	}
	if s.UndoReview(ctx, "a", first) == nil {
		t.Fatal("repeated undo")
	}
	third := save(edit)
	if _, err = s.db.Exec("UPDATE accounts SET balance_minor=300 WHERE user_id='a'"); err != nil {
		t.Fatal(err)
	}
	if s.UndoReview(ctx, "a", third) == nil {
		t.Fatal("overwrote a later edit")
	}
	if err := s.RestoreBackup(ctx, "a", seed, true, false); err != nil {
		t.Fatal(err)
	}
	if history, err := s.ListReviews(ctx, "a"); err != nil || len(history) != 0 {
		t.Fatal("stale history after restore")
	}
}
