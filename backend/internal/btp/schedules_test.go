package btp

import (
	"math"
	"strings"
	"testing"
	"time"
)

func TestCatalogNameSafety(t *testing.T) {
	for name, kind := range map[string]BondType{
		"Btp Green Fx 3.2% Jan39 Eur":    BondTypeFixed,
		"Btpgreen 3%Ap39eur":             BondTypeFixed,
		"Btp-1ag39 3%":                   BondTypeFixed,
		"Btp Tf 2,1% St39 Eur":           BondTypeFixed,
		"Btpi Fx Feb39 Eur":              BondTypeInflation,
		"BTP I TF 2%":                    BondTypeInflation,
		"Btp Italia Si' Jun39 Eur":       BondTypeItalia,
		"Btp Hybrid Cpn Strip Mar39 Eur": BondTypeZeroCoupon,
		"Btpstripital Zc Dec39 Eur":      BondTypeZeroCoupon,
		"Btp Tv 3%":                      BondTypeFloating,
	} {
		var coupon float64
		if match := couponRegex.FindStringSubmatch(name); match != nil {
			coupon, _ = number(match[1])
		}
		if got := DetectBondType(name, coupon); got != kind {
			t.Errorf("%s classified as %s", name, got)
		}
	}
	ref := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)
	bad := .75
	for _, b := range []BTP{
		{Name: "Btp Fx 3% Callable", Coupon: 3, BondType: BondTypeFixed},
		{Name: "Btp Special 3%", Coupon: 3},
		{Name: "Btp Fx"},
		{Name: "Btp Fx 3%", Coupon: 4},
		{Name: "Btp Fx 3%", Coupon: 3, ISIN: "IT0005733636"},
		{Name: "Btp Valore Insieme Oc"},
		{Name: "Btp Strip Indexed"},
		{Name: "Btp Tf 3%", Coupon: 3, PeriodCoupon: &bad},
		{Name: "Btp Strip", PeriodCoupon: &bad},
		{Name: "Btp Valore Sc", ISIN: "IT0005583486"},
		{Name: "Btp Valore Sc", ISIN: "IT0000000000"},
	} {
		b.Price, b.ExpiryDate, b.SnapshotAt = 99, "01/01/2030", ref.Format(time.RFC3339)
		b.calculateAtSnapshot(.125, ref)
		if b.AnalyticsAvailable || b.YTMNet != 0 {
			t.Errorf("unverified %s ranked", b.Name)
		}
	}
}

func TestRetailCashFlows(t *testing.T) {
	for _, tc := range []struct {
		kind                  BondType
		isin, start, maturity string
		rate, total           float64
		frequency             string
	}{
		{BondTypeValore, "IT0005547408", "13/06/2023", "13/06/2027", 3.25, 14.5, "Semiannual"},
		{BondTypeValore, "IT0005583486", "05/03/2027", "05/03/2030", 4, 12, "Quarterly"},
		{BondTypeFutura, "IT0005442097", "27/04/2025", "27/04/2037", 1.20, 19.4, "Semiannual"},
		{BondTypePiu, "IT0005634800", "25/02/2025", "25/02/2033", 2.85, 26.2, "Quarterly"},
	} {
		b := BTP{BondType: tc.kind, ISIN: tc.isin, ExpiryDate: tc.maturity, Price: 100}
		ref, _ := time.Parse("02/01/2006", tc.start)
		b.CalculateMetrics(.125, ref.Add(16*time.Hour))
		if !b.AnalyticsAvailable || b.Coupon != tc.rate || b.TotalReturnGross != tc.total || math.Abs(b.TotalReturnNet-tc.total*.875) > .00501 || !strings.Contains(b.AnalyticsNote, tc.frequency) {
			t.Errorf("%s got rate %.3f total %.2f net %.2f %s", tc.isin, b.Coupon, b.TotalReturnGross, b.TotalReturnNet, b.AnalyticsNote)
		}
		if tc.isin == "IT0005583486" && math.Abs(b.YTMGross-4.06) > .01 {
			t.Errorf("quarterly rate at par %.3f", b.YTMGross)
		}
	}
}

func TestInsiemeSinglePayment(t *testing.T) {
	b := BTP{ISIN: "IT0005735227", BondType: BondTypeInsieme, ExpiryDate: "27/10/2031", Price: 98}
	ref := time.Date(2027, 1, 31, 0, 0, 0, 0, time.UTC)
	b.CalculateMetrics(.125, ref)
	accrued := 22.7 * 93 / 1800
	years := time.Date(2031, 10, 27, 0, 0, 0, 0, time.UTC).Sub(ref).Hours() / 24 / 365.25
	gross := math.Pow(122.7/(98+accrued), 1/years) - 1
	net := math.Pow((100-2*.125+22.7*.875)/(98+accrued*.875), 1/years) - 1
	if !b.AnalyticsAvailable || math.Abs(b.YTMGross-gross*100) > .005 || math.Abs(b.YTMNet-net*100) > .005 || math.Abs(b.DurationMod-years/(1+gross)) > .005 || b.Coupon != 0 {
		t.Errorf("single payment %+v", b)
	}
}

func TestShortFirstCoupon(t *testing.T) {
	b := BTP{ISIN: "IT0005733636", BondType: BondTypeFixed, ExpiryDate: "01/02/2032", Price: 100, Coupon: 3.95}
	b.CalculateMetrics(.125, time.Date(2026, 10, 1, 0, 0, 0, 0, time.UTC))
	if !b.AnalyticsAvailable || b.TotalReturnGross != 21.07 {
		t.Errorf("first stub + 10 full payments got %v", b.TotalReturnGross)
	}
	b.CalculateMetrics(.125, time.Date(2027, 2, 1, 0, 0, 0, 0, time.UTC))
	if b.TotalReturnGross != 19.75 {
		t.Errorf("after first coupon got %v", b.TotalReturnGross)
	}
}

func TestSnapshotSettlement(t *testing.T) {
	for stamp, want := range map[string]string{
		"2026-12-24T16:00:00Z": "2026-12-29",
		"2026-04-02T12:00:00Z": "2026-04-08",
		"2026-04-29T12:00:00Z": "2026-05-04",
		"2026-12-30T12:00:00Z": "2027-01-04",
		"2027-10-11T12:00:00Z": "2027-10-12",
		"2027-10-11T22:30:00Z": "2027-10-13",
	} {
		now, _ := time.Parse(time.RFC3339, stamp)
		settle, _ := time.Parse(time.DateOnly, want)
		b := BTP{Name: "Btp Strip", SnapshotAt: stamp, Price: 96, ExpiryDate: "01/01/2029"}
		b.calculateAtSnapshot(.125, now)
		expected := time.Date(2029, 1, 1, 0, 0, 0, 0, time.UTC).Sub(settle).Hours() / 24 / 365.25
		if !b.AnalyticsAvailable || math.Abs(b.MaturityYears-expected) > 1e-8 {
			t.Errorf("%s expected settlement %s", stamp, want)
		}
		b.ExpiryDate = settle.Format("02/01/2006")
		b.calculateAtSnapshot(.125, now)
		if b.AnalyticsAvailable {
			t.Error("ranked maturity on settlement date")
		}
	}
}

func TestStepUpYieldAndSensitivity(t *testing.T) {
	// Buy on a coupon date. One payment remains at 3.25%, then four at 4%.
	ref := time.Date(2024, 12, 13, 0, 0, 0, 0, time.UTC)
	price := func(y float64) float64 {
		pv := 0.0
		for i, amount := range []float64{1.625, 2, 2, 2, 102} {
			years := ref.AddDate(0, 6*(i+1), 0).Sub(ref).Hours() / 24 / 365.25
			pv += amount * math.Pow(1+y, -years)
		}
		return pv
	}
	b := BTP{ISIN: "IT0005547408", BondType: BondTypeValore, ExpiryDate: "13/06/2027", Price: price(.05)}
	b.CalculateMetrics(.125, ref)
	duration := (price(.0499) - price(.0501)) / (.0002 * b.Price)
	if !b.AnalyticsAvailable || b.YTMGross != 5 || math.Abs(b.DurationMod-duration) > .005 {
		t.Fatalf("step-up yield %.2f duration %.2f, expected 5 and %.2f", b.YTMGross, b.DurationMod, duration)
	}
}
