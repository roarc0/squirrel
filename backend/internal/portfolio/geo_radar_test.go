package portfolio

import (
	"math"
	"slices"
	"testing"
)

func TestGeoRadarUsesEURValuesAndUnknownExposures(t *testing.T) {
	accounts := []Account{{ID: 1, Currency: "EUR", BalanceMinor: 10000}, {ID: 2, Currency: "USD", BalanceMinor: 10000}, {ID: 3, Currency: "EUR", BalanceMinor: 999999, Archived: true}, {ID: 4, Currency: "GBP", BalanceMinor: 999999}}
	result := CalculateGeoRadar(accounts, nil, nil, 2, true, "EUR")
	var usd CurrencyExposureItem
	for _, item := range result.Currencies {
		if item.Currency == "USD" {
			usd = item
		}
	}
	if usd.ValueMinor != 5000 || math.Abs(usd.Percentage-100.0/3) > 0.0001 || usd.FXImpact5PctMinor != 250 {
		t.Fatalf("incorrect converted exposure: %+v", usd)
	}
	if !slices.Equal(result.Regions[0].Contributions, []ExposureContribution{{1, 0, 10000}, {2, 0, 5000}}) {
		t.Fatalf("cash attribution: %+v", result.Regions)
	}
	if len(result.Countries) != 1 || result.Countries[0].CountryCode != "UNKNOWN" || result.Countries[0].ValueMinor != 15000 {
		t.Fatalf("invented geography or included archived assets: %+v", result.Countries)
	}
	excluded := false
	for _, d := range result.Diagnostics {
		if d.ID == "fx-excluded-GBP" {
			excluded = true
		}
	}
	if !excluded {
		t.Fatal("unsupported currency excluded silently")
	}
	holdings := []Holding{{AccountID: 1, ValueMinor: 10000}, {AccountID: 3, ValueMinor: 999999}}
	result = CalculateGeoRadar(accounts, holdings, nil, 2, false, "EUR")
	if len(result.Currencies) != 1 || result.Currencies[0].Currency != "UNKNOWN" || result.Currencies[0].ValueMinor != 10000 || result.Currencies[0].FXImpact5PctMinor != 0 {
		t.Fatalf("invented investment currency exposure: %+v", result)
	}
	for _, rate := range []float64{0, -1, math.NaN(), math.Inf(1)} {
		result = CalculateGeoRadar(accounts[:2], nil, nil, rate, true, "EUR")
		if len(result.Currencies) != 1 || result.Currencies[0].Currency != "EUR" || result.Currencies[0].ValueMinor != 10000 {
			t.Fatalf("invalid FX rate was used: %+v", result)
		}
	}
}

func TestGeoRadarRestoresEstimatedLookThrough(t *testing.T) {
	accounts := []Account{{ID: 1, Currency: "EUR"}}
	holdings := []Holding{{AccountID: 1, InstrumentID: 1, ValueMinor: 10001}}
	instruments := map[int64]Instrument{1: {IndexName: "MSCI World", AssetClass: "equity"}}
	r := CalculateGeoRadar(accounts, holdings, instruments, 0, false, "EUR")
	var countries, currencies int64
	var us bool
	for _, item := range r.Countries {
		countries += item.ValueMinor
		us = us || item.CountryCode == "US"
	}
	for _, item := range r.Currencies {
		currencies += item.ValueMinor
	}
	if !us || countries != 10001 || currencies != 10001 || len(r.Diagnostics) == 0 {
		t.Fatalf("missing estimates or lost value: %+v", r)
	}
	// Fund denomination alone must not invent a geographic allocation.
	instruments[1] = Instrument{FundCurrency: "USD"}
	r = CalculateGeoRadar(accounts, holdings, instruments, 0, false, "EUR")
	if len(r.Countries) != 1 || r.Countries[0].CountryCode != "UNKNOWN" {
		t.Fatalf("invented geography: %+v", r)
	}
}

func TestGeoRadarReportedWeightsAndHedges(t *testing.T) {
	accounts := []Account{{ID: 1, Currency: "EUR", BalanceMinor: 90000}, {ID: 2, Currency: "EUR", Archived: true}}
	holdings := []Holding{{ID: 11, AccountID: 1, InstrumentID: 1, ValueMinor: 10000}, {ID: 12, AccountID: 1, InstrumentID: 2, ValueMinor: 10000}, {AccountID: 2, InstrumentID: 1, ValueMinor: 999999}}
	instruments := map[int64]Instrument{
		1: {AssetClass: "equity", IndexName: "FTSE Global All Cap", Composition: &InstrumentComposition{
			Countries: []ExposureWeight{{"United States", 6000}, {"Japan", 1000}, {"Other", 3000}},
			Sectors:   []ExposureWeight{{"Technology", 3500}, {"Finance", 2000}, {"Other", 4500}},
		}},
		2: {AssetClass: "bond", Name: "Global Aggregate Bond EUR Hedged", CurrencyHedged: true, Composition: &InstrumentComposition{Countries: []ExposureWeight{{"United States", 4000}, {"France", 6000}}}},
	}
	for _, cash := range []bool{false, true} {
		r := CalculateGeoRadar(accounts, holdings, instruments, 0, cash, "EUR")
		if r.SectorCoveragePct != 50 || len(r.Sectors) != 3 || r.Sectors[0].ValueMinor != 4500 || r.Sectors[0].Percentage != 22.5 {
			t.Fatalf("missing sector data was guessed or cash changed coverage: %+v", r)
		}
		var total int64
		if !slices.Equal(r.Sectors[0].Contributions, []ExposureContribution{{1, 11, 4500}}) {
			t.Fatalf("sector attribution: %+v", r.Sectors)
		}
		var us []ExposureContribution
		for _, row := range r.Countries {
			if row.CountryCode == "US" {
				us = row.Contributions
			}
		}
		if !slices.Equal(us, []ExposureContribution{{1, 11, 6000}, {1, 12, 4000}}) {
			t.Fatalf("country attribution: %+v", us)
		}
		var hedged bool
		for _, c := range r.Currencies {
			total += c.ValueMinor
			if c.IsHedged {
				if !slices.Equal(c.Contributions, []ExposureContribution{{1, 12, 10000}}) {
					t.Fatalf("hedge split across countries: %+v", c)
				}
				hedged = c.Currency == "EUR" && c.ValueMinor == 10000 && c.FXImpact5PctMinor == 0
			}
		}
		want := int64(20000)
		if cash {
			want += 90000
		}
		if total != want || !hedged {
			t.Fatalf("incorrect FX exposure: %+v", r.Currencies)
		}
	}
	for _, tc := range []struct {
		name, currency string
		hedged         bool
	}{
		{"Global Bond EUR Hedged", "EUR", true},
		{"Global Bond (USD Hedged)", "USD", true},
		{"Global Bond EUR-Hedged", "EUR", true},
		{"Global Bond", "UNKNOWN", true},
		{"Global Bond USD Unhedged", "UNKNOWN", false},
	} {
		instruments[2] = Instrument{Name: tc.name, AssetClass: "bond", CurrencyHedged: tc.hedged, FundCurrency: "EUR", Composition: &InstrumentComposition{Countries: []ExposureWeight{{"United States", 10000}}}}
		r := CalculateGeoRadar(accounts, holdings[1:2], instruments, 0, false, "EUR")
		if len(r.Currencies) != 1 || r.Currencies[0].Currency != tc.currency || len(r.Sectors) != 0 {
			t.Fatalf("%s: invented currency/sector data: %+v", tc.name, r)
		}
	}
	// Partial data stays partial; tiny holdings cannot produce negative remainders.
	instruments[1] = Instrument{AssetClass: "equity", Composition: &InstrumentComposition{Countries: []ExposureWeight{{"United States", 6000}}, Sectors: []ExposureWeight{{"Technology", 3500}}}}
	for _, value := range []int64{1, 7, 10001} {
		holdings[0].ValueMinor = value
		r := CalculateGeoRadar(accounts, holdings[:1], instruments, 0, false, "EUR")
		var total int64
		for _, c := range r.Countries {
			if c.ValueMinor < 0 {
				t.Fatal("negative allocation")
			}
			total += c.ValueMinor
		}
		if total != value || r.SectorCoveragePct > 36 {
			t.Fatalf("inflated partial allocation: %+v", r)
		}
	}
}

func TestNextPACRoundingAndInvalidSchedules(t *testing.T) {
	accounts := map[int64]Account{1: {PACAmountMinor: 101}}
	rows := []Holding{{ID: 2, AccountID: 1, PACBPS: 5000}, {ID: 1, AccountID: 1, PACBPS: 5000}}
	projected, err := ProjectNextPAC(rows, accounts)
	if err != nil || projected[0].ID != 1 || projected[0].ValueMinor != 51 || projected[1].ValueMinor != 50 || rows[0].ValueMinor != 0 {
		t.Fatalf("rounding or mutation: %+v %v", projected, err)
	}
	rows[0].PACFrequency = "yearly"
	if _, err := ProjectNextPAC(rows, accounts); err == nil {
		t.Fatal("mixed schedules projected")
	}
	rows[0].PACFrequency, rows[0].PACBPS = "monthly", 5001
	if _, err := ProjectNextPAC(rows, accounts); err == nil {
		t.Fatal("overallocated PAC projected")
	}
}
