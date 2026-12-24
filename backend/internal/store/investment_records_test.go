package store

import (
	"encoding/json"
	"testing"

	"github.com/roarc0/squirrel/backend/internal/portfolio"
)

func TestInvestmentRecords(t *testing.T) {
	ctx := t.Context()
	db, err := Open(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	a := portfolio.Account{Name: "Plan", Currency: "EUR"}
	if err := db.SaveAccount(ctx, &a, "a"); err != nil {
		t.Fatal(err)
	}
	for _, isin := range []string{"IE00B4L5Y983", "IE00BK5BQT80"} {
		i := portfolio.Instrument{ISIN: isin, Name: isin, FundCurrency: "USD", Distribution: "accumulating", Replication: "physical_full"}
		if err := db.SaveInstrument(ctx, &i); err != nil {
			t.Fatal(err)
		}
		if err := db.SaveHolding(ctx, &portfolio.Holding{AccountID: a.ID, InstrumentID: i.ID, ValueMinor: 250, PACBPS: 1000}); err != nil {
			t.Fatal(err)
		}
	}
	get := func() ([]AllocationTarget, []InvestmentActivity) {
		t.Helper()
		rows, entries, err := db.InvestmentRecords(ctx, "a", a.ID, "EUR")
		if err != nil {
			t.Fatal(err)
		}
		return rows, entries
	}
	old, _ := get()
	if len(old) != 2 || old[0].Weight != nil {
		t.Fatal("inferred targets")
	}
	x, y := int64(10000), int64(0)
	old[0].Weight = &x
	old[1].Weight = &y
	save := func(user string, items []AllocationTarget) error {
		return db.SaveAllocationTargets(ctx, user, a.ID, "EUR", items)
	}
	if save("b", old) == nil || save("a", old[:1]) == nil {
		t.Fatal("accepted out of scope")
	}
	if err := save("a", old); err != nil {
		t.Fatal(err)
	}
	if rows, err := db.AllocationTargets(ctx, "a"); err != nil || len(rows) != 2 || *rows[0].Weight != x || *rows[1].Weight != 0 {
		t.Fatalf("dashboard targets: %v, %v", rows, err)
	}
	if rows, err := db.AllocationTargets(ctx, "b"); err != nil || len(rows) != 0 {
		t.Fatalf("cross-user targets: %v, %v", rows, err)
	}
	old[0].Previous = &x
	old[0].Weight, old[1].Weight = &y, &x
	if save("a", old) == nil {
		t.Fatal("overwrote changed second target")
	}
	if rows, _ := get(); *rows[0].Weight != x {
		t.Fatal("partial target write")
	}
	e := InvestmentActivity{ISIN: "IE00B4L5Y983", ObservedOn: "2025-01-31", Kind: "valuation", Amount: &x}
	if err := db.AddInvestmentActivity(ctx, "a", a.ID, "EUR", e); err != nil {
		t.Fatal(err)
	}
	if db.AddInvestmentActivity(ctx, "a", a.ID, "EUR", e) == nil || db.AddInvestmentActivity(ctx, "b", a.ID, "EUR", e) == nil || db.AddInvestmentActivity(ctx, "a", a.ID, "USD", e) == nil {
		t.Fatal("invalid activity")
	}
	if _, _, err := db.InvestmentRecords(ctx, "b", a.ID, "EUR"); err == nil {
		t.Fatal("cross-user read")
	}
	_, entries := get()
	if len(entries) != 1 || db.DeleteInvestmentActivity(ctx, "b", a.ID, entries[0].ID) == nil || db.DeleteAccount(ctx, a.ID, "a") == nil {
		t.Fatal("lost activity")
	}
	changed := a
	changed.Currency = "USD"
	if db.SaveAccount(ctx, &changed, "a") == nil {
		t.Fatal("reinterpreted currency")
	}
	bytes, _, err := db.ExportBackup(ctx, "a")
	if err != nil {
		t.Fatal(err)
	}
	var backup UserBackup
	if err := json.Unmarshal(bytes, &backup); err != nil {
		t.Fatal(err)
	}
	backup.Accounts[0].Activity[0].Amount = nil
	invalid, _ := json.Marshal(backup)
	if db.RestoreBackup(ctx, "a", invalid, true, false) == nil {
		t.Fatal("accepted missing amount")
	}
	if _, entries := get(); len(entries) != 1 {
		t.Fatal("failed restore changed history")
	}
	if err := db.RestoreBackup(ctx, "a", bytes, true, false); err != nil {
		t.Fatal(err)
	}
	accounts, err := db.ListAccounts(ctx, "a")
	if err != nil {
		t.Fatal(err)
	}
	a = accounts[0]
	rows, entries := get()
	if len(rows) != 2 || *rows[0].Weight+*rows[1].Weight != 10000 || len(entries) != 1 || *entries[0].Amount != x {
		t.Fatal("restore lost records")
	}
	hs, err := db.ListHoldings(ctx, "a")
	if err != nil || hs[0].ValueMinor != 250 || hs[0].PACBPS != 1000 {
		t.Fatal("changed holdings")
	}
	if err := db.DeleteHolding(ctx, hs[0].ID, "a"); err != nil {
		t.Fatal(err)
	}
	if rows, entries := get(); len(rows) != 1 || len(entries) != 1 {
		t.Fatal("position closure erased history")
	}
	if err := db.DeleteInvestmentActivity(ctx, "a", a.ID, entries[0].ID); err != nil {
		t.Fatal(err)
	}
}
