package service

import (
	"cmp"
	"context"
	"errors"
	"fmt"
	"slices"
	"time"

	"connectrpc.com/connect"

	"github.com/roarc0/squirrel/backend/internal/auth"
	"github.com/roarc0/squirrel/backend/internal/portfolio"
	portv1 "github.com/roarc0/squirrel/proto/gen/go/v1"
)

type currencySummary struct {
	currency        string
	balanceMinor    int64
	grossMinor      int64
	taxMinor        int64
	feesMinor       int64
	netMinor        int64
	investedMinor   int64
	portfolioMinor  int64
	totalMinor      int64
	assetClassValue map[string]int64
}

func (s *Server) GetSummary(ctx context.Context, req *connect.Request[portv1.GetSummaryRequest]) (*connect.Response[portv1.GetSummaryResponse], error) {
	accounts, err := s.accountsWithRevenue(ctx)
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}
	holdings, err := s.store.ListHoldings(ctx, auth.UserIDOrEmpty(ctx))
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}
	instruments, err := s.store.ListHeldInstruments(ctx, auth.UserIDOrEmpty(ctx))
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}

	summaries := make(map[string]*currencySummary)
	getSummary := func(currency string) *currencySummary {
		if summary, ok := summaries[currency]; ok {
			return summary
		}
		summary := &currencySummary{currency: currency, assetClassValue: make(map[string]int64)}
		summaries[currency] = summary
		return summary
	}

	for _, account := range accounts {
		if account.Archived {
			continue
		}
		summary := getSummary(account.Currency)
		summary.balanceMinor += account.BalanceMinor
		summary.grossMinor += account.GrossRevenueMinor
		summary.taxMinor += account.TaxMinor
		summary.feesMinor += account.AnnualFeeMinor
		summary.netMinor += account.NetRevenueMinor
	}

	for _, holding := range holdings {
		currency := holding.Currency
		if currency == "" {
			currency = "EUR"
		}
		summary := getSummary(currency)
		summary.investedMinor += holding.InvestedMinor
		summary.portfolioMinor += holding.ValueMinor
		assetClass := holding.AssetClass
		if assetClass == "" {
			assetClass = "other"
		}
		summary.assetClassValue[assetClass] += holding.ValueMinor
	}

	result := make([]*portv1.CurrencySummary, 0, len(summaries))
	for _, summary := range summaries {
		summary.totalMinor = summary.balanceMinor + summary.portfolioMinor
		allocations := make([]*portv1.InstrumentAllocation, 0, len(summary.assetClassValue))
		for assetClass, value := range summary.assetClassValue {
			allocations = append(allocations, &portv1.InstrumentAllocation{
				AssetClass: assetClass,
				ValueMinor: value,
			})
		}
		slices.SortFunc(allocations, func(a, b *portv1.InstrumentAllocation) int {
			if order := cmp.Compare(b.ValueMinor, a.ValueMinor); order != 0 {
				return order
			}
			return cmp.Compare(a.AssetClass, b.AssetClass)
		})
		result = append(result, &portv1.CurrencySummary{
			Currency:          summary.currency,
			BalanceMinor:      summary.balanceMinor,
			GrossRevenueMinor: summary.grossMinor,
			TaxMinor:          summary.taxMinor,
			FeesMinor:         summary.feesMinor,
			NetRevenueMinor:   summary.netMinor,
			InvestedMinor:     summary.investedMinor,
			PortfolioMinor:    summary.portfolioMinor,
			TotalMinor:        summary.totalMinor,
			Allocations:       allocations,
		})
	}

	slices.SortFunc(result, func(a, b *portv1.CurrencySummary) int {
		if a.Currency == s.baseCurrency {
			return -1
		}
		if b.Currency == s.baseCurrency {
			return 1
		}
		return cmp.Compare(a.Currency, b.Currency)
	})

	profile, err := s.store.GetProfile(ctx, auth.UserIDOrEmpty(ctx))
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}
	targetCashMinor := profile.MonthlyExpensesMinor * int64(profile.ReserveMonths)
	source := "expenses"
	if profile.EmergencyGoalMinor > 0 {
		targetCashMinor = profile.EmergencyGoalMinor
		source = "goal"
	}
	if req.Msg.TargetCashMinor != nil {
		targetCashMinor = *req.Msg.TargetCashMinor
		if targetCashMinor < 0 || targetCashMinor > 120_000_000_000_000 {
			return nil, connect.NewError(connect.CodeInvalidArgument, errors.New("invalid reserve target"))
		}
		source = "override"
	}
	if targetCashMinor == 0 {
		source = "unavailable"
	}

	rawDiagnostics := portfolio.EvaluateDiagnostics(accounts, holdings, instruments, s.baseCurrency, targetCashMinor, time.Now())
	pbDiagnostics := make([]*portv1.Diagnostic, len(rawDiagnostics))
	for i, d := range rawDiagnostics {
		pbDiagnostics[i] = &portv1.Diagnostic{
			Id:        d.ID,
			Category:  d.Category,
			Severity:  string(d.Severity),
			Title:     d.Title,
			Message:   d.Message,
			HoldingId: d.HoldingID,
			AccountId: d.AccountID,
			Isin:      d.ISIN,
		}
	}

	return connect.NewResponse(&portv1.GetSummaryResponse{
		Summary: &portv1.Summary{
			BaseCurrency:         s.baseCurrency,
			ReserveTargetMinor:   targetCashMinor,
			MonthlyExpensesMinor: profile.MonthlyExpensesMinor,
			ReserveSource:        source,
			Currencies:           result,
			Diagnostics:          pbDiagnostics,
		},
	}), nil
}

func (s *Server) GetGeoRadar(ctx context.Context, req *connect.Request[portv1.GetGeoRadarRequest]) (*connect.Response[portv1.GetGeoRadarResponse], error) {
	accounts, err := s.store.ListAccounts(ctx, auth.UserIDOrEmpty(ctx))
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}
	holdings, err := s.store.ListHoldings(ctx, auth.UserIDOrEmpty(ctx))
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}
	requested := make(map[int64]bool)
	for _, id := range req.Msg.AccountIds {
		requested[id] = true
	}
	valuation := cmp.Or(req.Msg.ValuationCurrency, "EUR")
	accounts = slices.DeleteFunc(accounts, func(a portfolio.Account) bool {
		return a.Archived || len(requested) > 0 && !requested[a.ID]
	})
	selected := make(map[int64]portfolio.Account, len(accounts))
	for _, a := range accounts {
		if valuation != "EUR" && a.Currency != valuation {
			return nil, connect.NewError(connect.CodeInvalidArgument, errors.New("select one account currency or use EUR for combined values"))
		}
		selected[a.ID] = a
	}
	holdings = slices.DeleteFunc(holdings, func(h portfolio.Holding) bool {
		_, ok := selected[h.AccountID]
		return !ok
	})
	if req.Msg.AfterPac {
		holdings, err = portfolio.ProjectNextPAC(holdings, selected)
		if err != nil {
			return nil, connect.NewError(connect.CodeInvalidArgument, err)
		}
	}

	metrics, err := s.store.ListMarketMetrics(ctx)
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}
	var eurUsdRate float64
	var eurUsdObservedOn, eurUsdSourceURL string
	for _, metric := range metrics {
		if metric.Code == "FX_EURUSD" {
			eurUsdRate = metric.Value
			eurUsdObservedOn = metric.ObservedOn
			eurUsdSourceURL = metric.SourceURL
			break
		}
	}
	needsUSD := false
	for _, account := range accounts {
		if !account.Archived && account.Currency == "USD" && account.BalanceMinor > 0 && req.Msg.GetIncludeCash() {
			needsUSD = true
		}
	}
	for _, holding := range holdings {
		if holding.Currency == "USD" && holding.ValueMinor > 0 {
			needsUSD = true
		}
	}
	if valuation == "EUR" && eurUsdRate <= 0 && needsUSD {
		market, err := s.ecb.FetchEURUSD(ctx, 1)
		if err != nil {
			return nil, connect.NewError(connect.CodeUnavailable, fmt.Errorf("EUR/USD market data unavailable: %w", err))
		}
		if len(market.Metrics) == 0 || market.Metrics[0].Value <= 0 {
			return nil, connect.NewError(connect.CodeUnavailable, errors.New("EUR/USD market data unavailable: provider returned no valid rate"))
		}
		metric := market.Metrics[0]
		eurUsdRate, eurUsdObservedOn, eurUsdSourceURL = metric.Value, metric.ObservedOn, metric.SourceURL
		if err := s.store.SaveMarketContext(ctx, market); err != nil {
			return nil, connect.NewError(connect.CodeInternal, fmt.Errorf("cache EUR/USD market data: %w", err))
		}
	}

	includeCash := req.Msg.GetIncludeCash()
	instruments, err := s.store.ListHeldInstruments(ctx, auth.UserIDOrEmpty(ctx))
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}
	byID := make(map[int64]portfolio.Instrument, len(instruments))
	for _, inst := range instruments {
		byID[inst.ID] = inst
	}
	radar := portfolio.CalculateGeoRadar(accounts, holdings, byID, eurUsdRate, includeCash, valuation)

	res := &portv1.GetGeoRadarResponse{
		SectorCoveragePct:       radar.SectorCoveragePct,
		CurrentEurUsdRate:       radar.CurrentEURUSDRate,
		CurrentEurUsdObservedOn: eurUsdObservedOn,
		CurrentEurUsdSourceUrl:  eurUsdSourceURL,
	}

	for _, sector := range radar.Sectors {
		res.Sectors = append(res.Sectors, &portv1.SectorExposure{Sector: sector.Sector, ValueMinor: sector.ValueMinor, Percentage: sector.Percentage, Contributions: exposureContributions(sector.Contributions)})
	}
	for _, source := range radar.Sources {
		res.Sources = append(res.Sources, &portv1.ExposureSource{Isin: source.ISIN, Name: source.Name, AsOf: source.AsOf, SourceUrl: source.SourceURL})
	}

	for _, r := range radar.Regions {
		res.Regions = append(res.Regions, &portv1.GeoExposure{
			Region:        r.Region,
			ValueMinor:    r.ValueMinor,
			Percentage:    r.Percentage,
			Contributions: exposureContributions(r.Contributions),
		})
	}

	for _, c := range radar.Countries {
		res.Countries = append(res.Countries, &portv1.GeoExposure{
			Region:        c.Region,
			CountryCode:   c.CountryCode,
			CountryName:   c.CountryName,
			ValueMinor:    c.ValueMinor,
			Percentage:    c.Percentage,
			Contributions: exposureContributions(c.Contributions),
		})
	}

	for _, curr := range radar.Currencies {
		res.Currencies = append(res.Currencies, &portv1.CurrencyExposure{
			Currency:           curr.Currency,
			IsHedged:           curr.IsHedged,
			ValueMinor:         curr.ValueMinor,
			Percentage:         curr.Percentage,
			FxImpact_5PctMinor: curr.FXImpact5PctMinor,
			Contributions:      exposureContributions(curr.Contributions),
		})
	}

	for _, d := range radar.Diagnostics {
		res.Diagnostics = append(res.Diagnostics, &portv1.Diagnostic{
			Id:       d.ID,
			Category: d.Category,
			Severity: string(d.Severity),
			Title:    d.Title,
			Message:  d.Message,
		})
	}

	return connect.NewResponse(res), nil
}

func (s *Server) ListFundCompositions(ctx context.Context, _ *connect.Request[portv1.ListFundCompositionsRequest]) (*connect.Response[portv1.ListFundCompositionsResponse], error) {
	instruments, err := s.store.ListHeldInstruments(ctx, auth.UserIDOrEmpty(ctx))
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}
	weights := func(items []portfolio.ExposureWeight) []*portv1.FundWeight {
		var result []*portv1.FundWeight
		for _, w := range items {
			result = append(result, &portv1.FundWeight{Name: w.Name, WeightBps: w.WeightBPS})
		}
		return result
	}
	result := &portv1.ListFundCompositionsResponse{}
	for _, inst := range instruments {
		c := inst.Composition
		if c == nil {
			continue
		}
		fund := &portv1.FundComposition{InstrumentId: inst.ID, AsOf: c.AsOf, HoldingsAsOf: c.HoldingsAsOf,
			SourceUrl: c.SourceURL, Countries: weights(c.Countries), Sectors: weights(c.Sectors)}
		for _, w := range c.Holdings {
			fund.Holdings = append(fund.Holdings, &portv1.FundWeight{Name: w.Name, Isin: w.ISIN, WeightBps: w.WeightBPS})
		}
		result.Funds = append(result.Funds, fund)
	}
	return connect.NewResponse(result), nil
}

func exposureContributions(parts []portfolio.ExposureContribution) []*portv1.ExposureContribution {
	out := make([]*portv1.ExposureContribution, len(parts))
	for i, p := range parts {
		out[i] = &portv1.ExposureContribution{AccountId: p.AccountID, HoldingId: p.HoldingID, ValueMinor: p.ValueMinor}
	}
	return out
}
