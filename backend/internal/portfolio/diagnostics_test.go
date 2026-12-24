package portfolio

import (
	"slices"
	"strings"
	"testing"
	"time"
)

func TestDiagnosticsSharedIndexCountsDistinctActiveFunds(t *testing.T) {
	accounts := []Account{{ID: 1}, {ID: 2}, {ID: 3, Archived: true}}
	funds := []Instrument{
		{ISIN: "IE00B4L5Y983", Name: "Alpha", IndexName: "World Index", InstrumentType: InstrumentTypeETF},
		{ISIN: "IE00B3RBWM25", Name: "Beta", IndexName: " WORLD-Index ", InstrumentType: InstrumentTypeFund},
		{ISIN: "IE00BK5BQT80", Name: "Stock", IndexName: "World Index", InstrumentType: InstrumentTypeStock},
	}
	positions := []Holding{
		{AccountID: 1, InstrumentISIN: funds[0].ISIN, ValueMinor: 100},
		{AccountID: 2, InstrumentISIN: strings.ToLower(funds[0].ISIN), ValueMinor: 100},
		{AccountID: 1, InstrumentISIN: funds[1].ISIN, ValueMinor: 0, PACBPS: 10000},
		{AccountID: 3, InstrumentISIN: funds[1].ISIN, ValueMinor: 100},
		{AccountID: 4, InstrumentISIN: funds[1].ISIN, ValueMinor: 100},
		{AccountID: 1, InstrumentISIN: funds[2].ISIN, ValueMinor: 100},
		{AccountID: 1, InstrumentISIN: "missing", ValueMinor: 100},
	}
	evaluate := func() []Diagnostic {
		return EvaluateDiagnostics(accounts, positions, funds, "EUR", 0, time.Time{})
	}
	if got := evaluate(); len(got) != 0 {
		t.Fatalf("one eligible fund created a shared index signal: %+v", got)
	}
	positions[2].ValueMinor = 1
	got := evaluate()
	if len(got) != 1 || got[0].ID != "overlap_world index" || got[0].Severity != SeverityInfo ||
		strings.Count(got[0].Message, "Alpha") != 1 || strings.Count(got[0].Message, "Beta") != 1 {
		t.Fatalf("expected one shared index signal for two funds: %+v", got)
	}
	slices.Reverse(positions)
	if !slices.Equal(got, evaluate()) {
		t.Fatal("position order changed the shared index signal")
	}
	for _, missing := range []string{"", " — ", "N/A", "Unknown", "Not applicable", "Actively managed"} {
		funds[0].IndexName, funds[1].IndexName = missing, missing
		if got := evaluate(); len(got) != 0 {
			t.Errorf("%q treated as an index: %+v", missing, got)
		}
	}
}

func TestDiagnosticsKeepCurrenciesSeparate(t *testing.T) {
	accounts := []Account{
		{Currency: "EUR", BalanceMinor: 100_00},
		{Currency: "USD", BalanceMinor: 10_000_00},
	}
	holdings := []Holding{
		{ID: 1, Currency: "EUR", InstrumentName: "EUR ETF", ActualBPS: 5000},
		{ID: 2, Currency: "USD", InstrumentName: "USD ETF", ActualBPS: 9000},
		{ID: 3, Currency: "EUR", InstrumentName: "Empty ETF"},
	}

	diagnostics := EvaluateDiagnostics(accounts, holdings, nil, "EUR", 200_00, time.Now())
	if len(diagnostics) != 1 || diagnostics[0].ID != "cash_below_reserve" || !strings.Contains(diagnostics[0].Message, "EUR 100.00") {
		t.Fatalf("unexpected diagnostics: %+v", diagnostics)
	}
}
