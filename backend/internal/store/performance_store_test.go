package store

import (
	"slices"
	"strings"
	"testing"

	"github.com/roarc0/squirrel/backend/internal/portfolio"
)

func TestPerformanceCorrectionsAreAtomic(t *testing.T) {
	ctx := t.Context()
	s, err := Open(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	const isin = "IE00BK5BQT80"
	inst := portfolio.Instrument{ISIN: isin, Name: "Example", InstrumentType: "etf", FundCurrency: "EUR", Distribution: "accumulating", Replication: "physical_full"}
	if err := s.SaveInstrument(ctx, &inst); err != nil {
		t.Fatal(err)
	}
	users := []string{"one", "two"}
	for i, user := range users {
		account := portfolio.Account{Name: "Broker", Currency: "EUR"}
		if err := s.SaveAccount(ctx, &account, user); err != nil {
			t.Fatal(err)
		}
		if err := s.SaveHolding(ctx, &portfolio.Holding{AccountID: account.ID, InstrumentID: inst.ID, ValueMinor: int64(i) * 10000}); err != nil {
			t.Fatal(err)
		}
	}
	original := []portfolio.PerformancePoint{
		{Date: "2026-09-28"}, {Date: "2026-09-29", ChangeBPS: 100},
		{Date: "2026-09-30", ChangeBPS: 150}, {Date: "2026-10-01", ChangeBPS: 170},
	}
	if err := s.SavePerformance(ctx, isin, original); err != nil {
		t.Fatal(err)
	}
	revised := portfolio.PerformancePoint{Date: "2026-09-30", ChangeBPS: 149}
	next := portfolio.PerformancePoint{Date: "2026-10-02", ChangeBPS: 175}
	for name, points := range map[string][]portfolio.PerformancePoint{
		"missing day":       {original[0], original[1], revised, next},
		"new origin":        {{Date: "2026-09-28", ChangeBPS: 10}, original[1], revised, original[3]},
		"only zero matches": {original[0], {Date: "2026-09-29", ChangeBPS: -10}, revised, {Date: "2026-10-01", ChangeBPS: -20}},
		"duplicate":         {original[0], original[1], revised, original[2], original[3]},
		"no overlap":        {next},
	} {
		if err := s.SavePerformance(ctx, isin, points); err == nil {
			t.Fatalf("accepted %s", name)
		}
	}
	corrected := []portfolio.PerformancePoint{original[0], original[1], revised, original[3], next}
	if _, err := s.db.Exec(`CREATE TRIGGER reject_meta BEFORE UPDATE ON instrument_performance_meta BEGIN SELECT RAISE(ABORT, 'metadata failed'); END`); err != nil {
		t.Fatal(err)
	}
	if err := s.SavePerformance(ctx, isin, corrected); err == nil || !strings.Contains(err.Error(), "metadata failed") {
		t.Fatalf("expected metadata failure, got %v", err)
	}
	if saved, err := s.GetPerformance(ctx, isin); err != nil || !slices.Equal(saved, original) {
		t.Fatal("failed refresh changed history", err)
	}
	if _, err := s.db.Exec("DROP TRIGGER reject_meta"); err != nil {
		t.Fatal(err)
	}
	if err := s.SavePerformance(ctx, isin, corrected); err != nil {
		t.Fatal(err)
	}
	for i, user := range users {
		if holdings, err := s.ListHoldings(ctx, user); err != nil || len(holdings) != 1 || holdings[0].ValueMinor != int64(i)*10000 {
			t.Fatal("chart refresh changed a personal holding", err)
		}
	}
}
