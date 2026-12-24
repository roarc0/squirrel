package btp

import (
	"fmt"
	"math"
	"strings"
	"time"
)

type rateStep struct {
	years int
	rate  float64 // annual percent
}

type retailTerms struct {
	kind      BondType
	maturity  string
	frequency int
	steps     []rateStep
}

// Secondary-market ISINs. Check final placement results and MOT payment
// frequency before adding a series. Sources and exceptions in README, BTP Rank.
var retailIssues = map[string]retailTerms{
	"IT0005415291": {BondTypeFutura, "14/07/2030", 2, []rateStep{{4, 1.15}, {3, 1.30}, {3, 1.45}}},
	"IT0005425761": {BondTypeFutura, "17/11/2028", 2, []rateStep{{3, .35}, {3, .60}, {2, 1}}},
	"IT0005442097": {BondTypeFutura, "27/04/2037", 2, []rateStep{{4, .75}, {4, 1.20}, {4, 1.65}, {4, 2}}},
	"IT0005466351": {BondTypeFutura, "16/11/2033", 2, []rateStep{{4, .75}, {4, 1.35}, {4, 1.7}}},
	"IT0005547408": {BondTypeValore, "13/06/2027", 2, []rateStep{{2, 3.25}, {2, 4}}},
	"IT0005565400": {BondTypeValore, "10/10/2028", 4, []rateStep{{3, 4.10}, {2, 4.5}}},
	"IT0005583486": {BondTypeValore, "05/03/2030", 4, []rateStep{{3, 3.25}, {3, 4}}},
	"IT0005594483": {BondTypeValore, "14/05/2030", 4, []rateStep{{3, 3.35}, {3, 3.9}}},
	"IT0005672024": {BondTypeValore, "28/10/2032", 4, []rateStep{{3, 2.6}, {2, 3.1}, {2, 4}}},
	"IT0005696338": {BondTypeValore, "10/03/2032", 4, []rateStep{{2, 2.6}, {2, 3.2}, {2, 3.8}}},
	"IT0005735201": {BondTypeValore, "27/10/2031", 4, []rateStep{{2, 3.75}, {2, 4.2}, {1, 4.75}}},
	"IT0005634800": {BondTypePiu, "25/02/2033", 4, []rateStep{{4, 2.85}, {4, 3.70}}},
}

type payment struct {
	date   time.Time
	coupon float64 // euros per €100 face
}

// Work backwards so the first entry always includes redemption.
func (b *BTP) payments(ref, expiry time.Time) ([]payment, float64, string) {
	const unknown = "Payment terms could not be verified for this issue."
	matches := func(coupon float64) bool {
		return b.PeriodCoupon == nil || math.Abs(*b.PeriodCoupon-coupon) < .00001
	}
	if b.ISIN == "IT0005733636" && (b.BondType != BondTypeFixed || b.ExpiryDate != "01/02/2032" || b.Coupon != 3.95 || ref.Before(time.Date(2026, 10, 1, 0, 0, 0, 0, time.UTC))) {
		return nil, 0, unknown
	}
	if b.ISIN == "IT0005735227" {
		start := expiry.AddDate(-5, 0, 0)
		if b.BondType != BondTypeInsieme || b.ExpiryDate != "27/10/2031" || ref.Before(start) || !matches(22.7) {
			return nil, 0, unknown
		}
		days := 360*(ref.Year()-start.Year()) + 30*int(ref.Month()-start.Month()) + min(ref.Day(), 30) - start.Day()
		b.Coupon = 0
		return []payment{{expiry, 22.7}}, 22.7 * float64(days) / 1800, "One 22.70% coupon at maturity. Accrued interest uses 30E/360."
	}
	terms, retail := retailIssues[b.ISIN]
	if retail && (b.BondType != terms.kind || b.ExpiryDate != terms.maturity) {
		return nil, 0, unknown
	}
	switch b.BondType {
	case BondTypeItalia:
		return nil, 0, "Semiannual payments depend on Italian inflation (FOI excluding tobacco). Nominal yield requires future index values."
	case BondTypeInflation:
		return nil, 0, "Coupons and principal depend on euro area inflation (HICP excluding tobacco). Nominal yield requires future index values."
	case BondTypeFloating:
		return nil, 0, "Future coupon resets are unknown."
	case BondTypeZeroCoupon:
		if b.Coupon != 0 || !matches(0) {
			return nil, 0, unknown
		}
		return []payment{{expiry, 0}}, 0, "Zero coupon. One payment at maturity."
	case BondTypeFixed:
		if b.Coupon <= 0 {
			return nil, 0, unknown
		}
		terms = retailTerms{frequency: 2, steps: []rateStep{{expiry.Year() - ref.Year() + 1, b.Coupon}}}
	default:
		if !retail {
			return nil, 0, unknown
		}
	}
	var flows []payment
	var rates []string
	end := expiry
	for i := len(terms.steps) - 1; i >= 0; i-- {
		step := terms.steps[i]
		if retail {
			rates = append([]string{fmt.Sprintf("%g%% through %s", step.rate, end.Format("02 Jan 2006"))}, rates...)
		}
		for range step.years * terms.frequency {
			// All reviewed retail dates fall before month end. Anchor fixed coupons
			// to the original maturity day even when February is shorter.
			month := time.Date(end.Year(), end.Month()-time.Month(12/terms.frequency), 1, 0, 0, 0, 0, time.UTC)
			start := month.AddDate(0, 0, min(expiry.Day(), month.AddDate(0, 1, -1).Day())-1)
			coupon := step.rate / float64(terms.frequency)
			note := "Semiannual fixed coupons."
			if b.ISIN == "IT0005733636" && end.Equal(time.Date(2027, 2, 1, 0, 0, 0, 0, time.UTC)) {
				start = time.Date(2026, 10, 1, 0, 0, 0, 0, time.UTC)
				coupon = 1.32025
				note = "Short first coupon of 1.32025% on 1 Feb 2027, then 1.975% every six months."
			}
			flows = append(flows, payment{end, coupon})
			if !start.After(ref) {
				if !matches(coupon) {
					return nil, 0, "The MOT period coupon differs from the expected payment. Check the issue terms."
				}
				if retail {
					b.Coupon = step.rate
					frequency := "Semiannual"
					if terms.frequency == 4 {
						frequency = "Quarterly"
					}
					note = frequency + " payments. Annual rates of " + strings.Join(rates, ", ") + "."
				}
				return flows, coupon * float64(ref.Sub(start)) / float64(end.Sub(start)), note
			}
			end = start
		}
	}
	return nil, 0, unknown
}
