package btp

import (
	"fmt"
	"math"
	"regexp"
	"strings"
	"time"
)

type BondType string

const (
	BondTypeOther      BondType = "Other"
	BondTypeFixed      BondType = "Fixed"
	BondTypePiu        BondType = "Più"
	BondTypeFutura     BondType = "Futura"
	BondTypeInsieme    BondType = "Valore Insieme"
	BondTypeValore     BondType = "Valore"
	BondTypeItalia     BondType = "Italia"
	BondTypeZeroCoupon BondType = "ZeroCoupon"
	BondTypeInflation  BondType = "Inflation"
	BondTypeFloating   BondType = "Floating"
)

// Accept the known MOT name formats only. A number or a missing coupon
// alone cannot identify the cash flows of a new issue.
const maturitySuffix = `(?: ?[A-Z]{2,3}[0-9]{2}(?: ?EUR)?| [0-9]{2}/[0-9]{2}/[0-9]{4})?$`

var fixedName = regexp.MustCompile(`^BTP(?:(?: ?GREEN)?(?: (?:TF|FX))? |-[0-9]{1,2}[A-Z]{2}[0-9]{2} )` +
	couponRegex.String() + maturitySuffix)
var zeroName = regexp.MustCompile(`^(?:CTZ|BTP(?:STRIPITAL ZC| (?:HYBRID )?(?:(?:CPN|COUPON) )?STRIP(?: ZC)?| ZC| ZERO(?: COUPON)?| STR))` + maturitySuffix)

func DetectBondType(name string, coupon float64) BondType {
	upper := strings.ToUpper(strings.TrimSpace(name))

	if zeroName.MatchString(upper) {
		return BondTypeZeroCoupon
	}

	if strings.Contains(upper, "ITALIA") {
		return BondTypeItalia
	}

	if strings.Contains(upper, "PIU") || strings.Contains(upper, "PIÙ") {
		return BondTypePiu
	}
	if strings.Contains(upper, "FUTURA") {
		return BondTypeFutura
	}

	if strings.Contains(upper, "VALORE INSIEME") {
		return BondTypeInsieme
	}
	if strings.Contains(upper, "VALORE") {
		return BondTypeValore
	}

	if strings.HasPrefix(upper, "BTP I ") || strings.Contains(upper, "BTP €I") || strings.Contains(upper, "BTP€I") ||
		strings.Contains(upper, "BTPEI") ||
		strings.Contains(upper, "BTPI") ||
		strings.Contains(upper, "€I ") ||
		strings.Contains(upper, "INDICIZZATO") ||
		strings.Contains(upper, "INFLATION") ||
		strings.Contains(upper, " REAL") {
		return BondTypeInflation
	}

	if strings.HasPrefix(upper, "BTP TV ") || strings.Contains(upper, "CCT") ||
		strings.Contains(upper, "VARIABILE") ||
		strings.Contains(upper, "FLOATING") {
		return BondTypeFloating
	}

	if match := fixedName.FindStringSubmatch(upper); match != nil {
		rate, err := number(match[1])
		if err != nil || rate != coupon {
			return BondTypeOther
		}
		if rate == 0 {
			return BondTypeZeroCoupon
		}
		return BondTypeFixed
	}
	return BondTypeOther
}

type BTP struct {
	SnapshotAt         string   `json:"snapshot_at"`
	PeriodCoupon       *float64 `json:"period_coupon,omitempty"`
	ISIN               string   `json:"isin"`
	Name               string   `json:"name"`
	BondType           BondType `json:"bond_type"`
	Price              float64  `json:"price"`
	Coupon             float64  `json:"coupon"`
	ExpiryDate         string   `json:"expiry_date"`
	MaturityYears      float64  `json:"maturity_years"`
	DurationMac        float64  `json:"duration_mac"`
	DurationMod        float64  `json:"duration_mod"`
	RateHikeImpact     float64  `json:"rate_hike_impact"`
	SimpleYieldNet     float64  `json:"simple_yield_net"`
	SimpleYieldGross   float64  `json:"simple_yield_gross"`
	YTMGross           float64  `json:"ytm_gross"`
	YTMNet             float64  `json:"ytm_net"`
	TotalReturnNet     float64  `json:"total_return_net"`
	TotalReturnGross   float64  `json:"total_return_gross"`
	Score              float64  `json:"score"`
	TierRank           string   `json:"tier_rank"`
	IsTraded           bool     `json:"is_traded"`
	ScrapedAt          string   `json:"scraped_at"`
	AnalyticsAvailable bool     `json:"analytics_available"`
	AnalyticsNote      string   `json:"analytics_note"`
	IsStarred          bool     `json:"is_starred"`
}

type ScoringConfig struct {
	TaxRate            float64
	TargetMaturityYear int
	CommissionEur      float64
	InvestmentEur      float64
}

func (b *BTP) calculateAtSnapshot(taxRate float64, now time.Time) {
	// Older caches may have defaulted an unknown issue to fixed or zero.
	if b.Name != "" {
		b.BondType = DetectBondType(b.Name, b.Coupon)
	}
	observed, err := time.Parse(time.RFC3339, b.SnapshotAt)
	if err != nil || observed.After(now.Add(5*time.Minute)) {
		b.calculateMetrics(taxRate, marketDate(now), false)
		return
	}
	expiry, _ := time.Parse("02/01/2006", b.ExpiryDate)
	settlement := settlementDate(marketDate(observed))
	if !expiry.After(marketDate(now)) {
		settlement = marketDate(now)
	}
	b.CalculateMetrics(taxRate, settlement)
}

func (b *BTP) CalculateMetrics(taxRate float64, referenceTime time.Time) {
	b.calculateMetrics(taxRate, referenceTime, true)
}

func (b *BTP) calculateMetrics(taxRate float64, referenceTime time.Time, dated bool) {
	if b.BondType == "" {
		b.BondType = DetectBondType(b.Name, b.Coupon)
	}

	if referenceTime.IsZero() {
		referenceTime = time.Now()
	}

	referenceTime = time.Date(referenceTime.Year(), referenceTime.Month(), referenceTime.Day(), 0, 0, 0, 0, time.UTC)
	// Clear derived values even when recalculating records from an older cache.
	b.MaturityYears, b.DurationMac, b.DurationMod, b.RateHikeImpact = 0, 0, 0, 0
	b.SimpleYieldNet, b.SimpleYieldGross, b.YTMGross, b.YTMNet = 0, 0, 0, 0
	b.TotalReturnNet, b.TotalReturnGross, b.Score = 0, 0, 0
	b.TierRank, b.AnalyticsAvailable, b.IsTraded = "N/A", false, false
	b.AnalyticsNote = "Analytics unavailable: invalid quote or maturity on or before settlement."
	expiry, err := time.Parse("02/01/2006", b.ExpiryDate)
	if err != nil || !expiry.After(referenceTime) {
		return
	}
	b.MaturityYears = expiry.Sub(referenceTime).Hours() / (24 * 365.25)
	if b.Price <= 0 || math.IsNaN(b.Price) || math.IsInf(b.Price, 0) {
		b.AnalyticsNote = "No price available."
		return
	}
	b.IsTraded = true
	if !dated {
		b.AnalyticsNote = "No dated price available. Undated prices are excluded from comparisons."
		return
	}
	if taxRate < 0 || taxRate > 1 || math.IsNaN(taxRate) || b.Coupon < 0 || math.IsNaN(b.Coupon) || math.IsInf(b.Coupon, 0) {
		return
	}
	flows, accrued, note := b.payments(referenceTime, expiry)
	b.AnalyticsNote = note
	if len(flows) == 0 {
		return
	}
	var interest float64
	for _, flow := range flows {
		interest += flow.coupon
	}
	grossCost, netCost := b.Price+accrued, b.Price+accrued*(1-taxRate)
	netRedemption := 100 - math.Max(0, 100-b.Price)*taxRate
	presentValue := func(yield, retained, redemption float64) (pv, weighted float64) {
		for i, flow := range flows {
			years := flow.date.Sub(referenceTime).Hours() / (24 * 365.25)
			amount := flow.coupon * retained
			if i == 0 {
				amount += redemption
			}
			discounted := amount / math.Pow(1+yield, years)
			pv += discounted
			weighted += years * discounted
		}
		return
	}
	solve := func(cost, retained, redemption float64) float64 {
		lo, hi := -0.999999, 1.0
		for pv, _ := presentValue(hi, retained, redemption); pv > cost && hi < 1e12; pv, _ = presentValue(hi, retained, redemption) {
			hi *= 2
		}
		for range 100 {
			mid := (lo + hi) / 2
			pv, _ := presentValue(mid, retained, redemption)
			if pv > cost {
				lo = mid
			} else {
				hi = mid
			}
		}
		return (lo + hi) / 2
	}
	grossYield := solve(grossCost, 1, 100)
	netYield := solve(netCost, 1-taxRate, netRedemption)
	pv, weighted := presentValue(grossYield, 1, 100)
	b.AnalyticsAvailable = true
	b.AnalyticsNote = note + fmt.Sprintf(" Estimated settlement %s. Gross accrued interest €%.4f per €100 face value. Redemption at par. Annual effective yield (ACT/365.25) with %.2f%% tax on coupons and positive gains. Excludes fees, tax credits and original subscriber benefits.", referenceTime.Format("02 Jan 2006"), accrued, taxRate*100)
	b.YTMGross, b.YTMNet = sanitizeFloatValue(grossYield*100, 2), sanitizeFloatValue(netYield*100, 2)
	b.DurationMac = sanitizeFloatValue(weighted/pv, 2)
	b.DurationMod = sanitizeFloatValue(weighted/pv/(1+grossYield), 2)
	b.RateHikeImpact = sanitizeFloatValue(-weighted/pv/(1+grossYield), 1)
	grossReturn := ((100+interest)/grossCost - 1) * 100
	netReturn := ((netRedemption+interest*(1-taxRate))/netCost - 1) * 100
	b.TotalReturnGross = sanitizeFloatValue(grossReturn, 2)
	b.TotalReturnNet = sanitizeFloatValue(netReturn, 2)
	b.SimpleYieldGross = sanitizeFloatValue(grossReturn/b.MaturityYears, 2)
	b.SimpleYieldNet = sanitizeFloatValue(netReturn/b.MaturityYears, 2)
}

func sanitizeFloatValue(val float64, decimals int) float64 {
	if math.IsNaN(val) || math.IsInf(val, 0) {
		return 0.0
	}
	pow := math.Pow(10, float64(decimals))
	return math.Round(val*pow) / pow
}
