package portfolio

import (
	"fmt"
	"maps"
	"slices"
	"strings"
	"time"
)

type DiagnosticSeverity string

const (
	SeverityInfo    DiagnosticSeverity = "info"
	SeverityWarning DiagnosticSeverity = "warning"
	SeverityAlert   DiagnosticSeverity = "alert"
)

type Diagnostic struct {
	ID        string             `json:"id"`
	Category  string             `json:"category"` // cash, drift, cost, overlap, stale, tax
	Severity  DiagnosticSeverity `json:"severity"`
	Title     string             `json:"title"`
	Message   string             `json:"message"`
	HoldingID int64              `json:"holding_id,omitempty"`
	AccountID int64              `json:"account_id,omitempty"`
	ISIN      string             `json:"isin,omitempty"`
}

func EvaluateDiagnostics(accounts []Account, holdings []Holding, instruments []Instrument, baseCurrency string, targetCashMinor int64, now time.Time) []Diagnostic {
	var results []Diagnostic
	baseCurrency = strings.ToUpper(strings.TrimSpace(baseCurrency))

	instByISIN := make(map[string]Instrument, len(instruments))
	for _, inst := range instruments {
		instByISIN[strings.ToUpper(inst.ISIN)] = inst
	}

	// Emergency Reserve & Cash Diagnostic
	var totalCashMinor int64
	active := make(map[int64]bool, len(accounts))
	for _, acc := range accounts {
		active[acc.ID] = !acc.Archived
		if active[acc.ID] && strings.EqualFold(acc.Currency, baseCurrency) {
			totalCashMinor += acc.BalanceMinor
		}
	}
	var totalHoldingMinor int64
	for _, h := range holdings {
		if strings.EqualFold(h.Currency, baseCurrency) {
			totalHoldingMinor += h.ValueMinor
		}
	}
	totalAssetsMinor := totalCashMinor + totalHoldingMinor

	if targetCashMinor > 0 {
		if totalCashMinor < targetCashMinor {
			results = append(results, Diagnostic{
				ID:       "cash_below_reserve",
				Category: "cash",
				Severity: SeverityInfo,
				Title:    "Cash Below Emergency Reserve Target",
				Message: fmt.Sprintf(
					"Your liquid cash (%s %.2f) is below your configured emergency reserve target (%s %.2f). Consider allocating surplus income to build your cash buffer.",
					baseCurrency, float64(totalCashMinor)/100, baseCurrency, float64(targetCashMinor)/100,
				),
			})
		} else if totalCashMinor > targetCashMinor+500_00 { // > €500 surplus over target
			surplusMinor := totalCashMinor - targetCashMinor
			results = append(results, Diagnostic{
				ID:       "excessive_cash_reserve",
				Category: "cash",
				Severity: SeverityWarning,
				Title:    "Cash Exceeds Emergency Reserve Target",
				Message: fmt.Sprintf(
					"Your liquid cash (%s %.2f) exceeds your configured emergency reserve target (%s %.2f) by %s %.2f. Consider placing excess cash in yield accounts or investing.",
					baseCurrency, float64(totalCashMinor)/100, baseCurrency, float64(targetCashMinor)/100, baseCurrency, float64(surplusMinor)/100,
				),
			})
		}
	} else if totalAssetsMinor > 200_000 && totalCashMinor > 200_000 {
		cashPct := float64(totalCashMinor) / float64(totalAssetsMinor) * 100
		if cashPct > 35.0 {
			results = append(results, Diagnostic{
				ID:       "excessive_cash",
				Category: "cash",
				Severity: SeverityWarning,
				Title:    "High Idle Cash Ratio",
				Message: fmt.Sprintf(
					"Cash represents %.1f%% of your %s portfolio (%s %.2f cash / %s %.2f total). Consider configuring an emergency cash reserve under Settings.",
					cashPct, baseCurrency, baseCurrency, float64(totalCashMinor)/100, baseCurrency, float64(totalAssetsMinor)/100,
				),
			})
		}
	}

	// High TER Check
	for _, h := range holdings {
		inst, exists := instByISIN[strings.ToUpper(h.InstrumentISIN)]
		if exists && inst.TERBPS > 40 { // TER > 0.40%
			results = append(results, Diagnostic{
				ID:        fmt.Sprintf("high_ter_%s", inst.ISIN),
				Category:  "cost",
				Severity:  SeverityWarning,
				Title:     "High Expense Ratio (TER)",
				Message:   fmt.Sprintf("%s has a TER of %.2f%%. Consider searching for lower-cost ETF alternatives.", inst.Name, float64(inst.TERBPS)/100),
				HoldingID: h.ID,
				ISIN:      inst.ISIN,
			})
		}
	}

	// One fund can appear in several accounts. Count it once per index.
	fundsByIndex := map[string][]string{}
	seen := map[string]bool{}
	for _, h := range holdings {
		isin := strings.ToUpper(strings.TrimSpace(h.InstrumentISIN))
		if h.ValueMinor <= 0 || !active[h.AccountID] || isin == "" || seen[isin] {
			continue
		}
		inst, known := instByISIN[isin]
		if !known || (!isETF(inst) && inst.InstrumentType != InstrumentTypeFund) {
			continue
		}
		key := comparisonKey(inst.IndexName)
		switch key {
		case "", "n a", "na", "none", "unknown", "not available", "not applicable", "no index", "actively managed":
			continue
		}
		seen[isin] = true
		fundsByIndex[key] = append(fundsByIndex[key], isin)
	}
	for _, key := range slices.Sorted(maps.Keys(fundsByIndex)) {
		isins := fundsByIndex[key]
		if len(isins) < 2 {
			continue
		}
		slices.Sort(isins)
		names := make([]string, len(isins))
		for i, isin := range isins {
			names[i] = instByISIN[isin].Name
		}
		index := strings.TrimSpace(instByISIN[isins[0]].IndexName)
		results = append(results, Diagnostic{
			ID:       "overlap_" + key,
			Category: "overlap",
			Severity: SeverityInfo,
			Title:    "Shared index",
			Message:  fmt.Sprintf("%d funds list %q as their index (%s).", len(names), index, strings.Join(names, ", ")),
		})
	}

	// Stale Instrument Data Check
	for _, h := range holdings {
		inst, exists := instByISIN[strings.ToUpper(h.InstrumentISIN)]
		if exists {
			if inst.DataStatus == InstrumentStatusCatalog {
				results = append(results, Diagnostic{
					ID:        fmt.Sprintf("stale_catalog_%s", inst.ISIN),
					Category:  "stale",
					Severity:  SeverityInfo,
					Title:     "Instrument Profile Not Refreshed",
					Message:   fmt.Sprintf("%s has basic catalog data. Refresh profile to retrieve TER, fund size, and tracking error metrics.", inst.Name),
					HoldingID: h.ID,
					ISIN:      inst.ISIN,
				})
			} else if inst.RefreshedAt != "" {
				if parsed, err := time.Parse(time.RFC3339, inst.RefreshedAt); err == nil {
					if now.Sub(parsed) > 30*24*time.Hour {
						results = append(results, Diagnostic{
							ID:        fmt.Sprintf("stale_days_%s", inst.ISIN),
							Category:  "stale",
							Severity:  SeverityInfo,
							Title:     "Stale Instrument Profile",
							Message:   fmt.Sprintf("%s profile was last refreshed %d days ago.", inst.Name, int(now.Sub(parsed).Hours()/24)),
							HoldingID: h.ID,
							ISIN:      inst.ISIN,
						})
					}
				}
			}
		}
	}

	return results
}
