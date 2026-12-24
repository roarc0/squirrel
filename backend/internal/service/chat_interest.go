package service

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"

	"github.com/roarc0/squirrel/backend/internal/portfolio"
)

// Only expose the projection inputs and results. Account records also contain private notes.
func (s *Server) cashInterest(ctx context.Context, args map[string]any) (string, error) {
	if len(args) != 0 {
		return "", errors.New("get_cash_interest takes no arguments")
	}
	accounts, err := s.accountsWithRevenue(ctx)
	if err != nil {
		return "", err
	}
	type projection struct {
		AnnualGross string `json:"annualGross"`
		DailyGross  string `json:"dailyGross"`
		AnnualNet   string `json:"annualNet"`
		DailyNet    string `json:"dailyNet"`
	}
	type row struct {
		Account     string   `json:"account"`
		Institution string   `json:"institution,omitempty"`
		Currency    string   `json:"currency"`
		Balance     string   `json:"balance"`
		Tiers       []string `json:"annualRates"`
		projection
	}
	amount := func(minor int64) string { return fmt.Sprintf("%.2f", float64(minor)/100) }
	project := func(gross, net int64) projection {
		return projection{amount(gross), amount(portfolio.DailyAverage(gross)), amount(net), amount(portfolio.DailyAverage(net))}
	}
	totals := make(map[string]portfolio.Revenue)
	rows := make([]row, 0, len(accounts))
	for _, a := range accounts {
		if a.Archived {
			continue
		}
		r := row{
			Account: a.Name, Institution: a.Institution, Currency: a.Currency,
			Balance: amount(a.BalanceMinor), Tiers: []string{},
			projection: project(a.GrossRevenueMinor, a.NetRevenueMinor),
		}
		for _, tier := range a.Tiers {
			rate := amount(tier.ResolvedRateBPS) + "%"
			if tier.UpToMinor != nil {
				rate += " up to " + amount(*tier.UpToMinor)
			}
			r.Tiers = append(r.Tiers, rate)
		}
		rows = append(rows, r)
		total := totals[a.Currency]
		total.GrossMinor += a.GrossRevenueMinor
		total.NetMinor += a.NetRevenueMinor
		totals[a.Currency] = total
	}
	byCurrency := make(map[string]projection)
	for currency, total := range totals {
		byCurrency[currency] = project(total.GrossMinor, total.NetMinor)
	}
	data, err := json.Marshal(struct {
		Basis    string                `json:"basis"`
		Totals   map[string]projection `json:"totals"`
		Accounts []row                 `json:"accounts"`
	}{"Currency units. Estimated daily averages = annual interest / 365. Net includes tax and account fees. Empty rates mean no rate configured.", byCurrency, rows})
	return string(data), err
}
