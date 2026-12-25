package portfolio

import (
	"fmt"
	"math"
	"sort"
	"strings"
)

type ExposureContribution struct {
	AccountID  int64 `json:"account_id"`
	HoldingID  int64 `json:"holding_id"`
	ValueMinor int64 `json:"value_minor"`
}

type exposureAmounts struct {
	ValueMinor    int64                  `json:"value_minor"`
	Contributions []ExposureContribution `json:"contributions"`
}

func (a *exposureAmounts) add(c ExposureContribution) {
	if c.ValueMinor <= 0 {
		return
	}
	a.ValueMinor += c.ValueMinor
	// Several countries in one position can contribute to the same region or currency.
	if n := len(a.Contributions); n > 0 {
		last := &a.Contributions[n-1]
		if last.AccountID == c.AccountID && last.HoldingID == c.HoldingID {
			last.ValueMinor += c.ValueMinor
			return
		}
	}
	a.Contributions = append(a.Contributions, c)
}

type GeoExposureItem struct {
	Region      string `json:"region"`
	CountryCode string `json:"country_code"`
	CountryName string `json:"country_name"`
	exposureAmounts
	Percentage float64 `json:"percentage"`
}

type CurrencyExposureItem struct {
	Currency string `json:"currency"`
	IsHedged bool   `json:"is_hedged"`
	exposureAmounts
	Percentage        float64 `json:"percentage"`
	FXImpact5PctMinor int64   `json:"fx_impact_5pct_minor"`
}

type SectorExposureItem struct {
	Sector string `json:"sector"`
	exposureAmounts
	Percentage float64 `json:"percentage"`
}

type ExposureSource struct {
	ISIN      string `json:"isin"`
	Name      string `json:"name"`
	AsOf      string `json:"as_of"`
	SourceURL string `json:"source_url"`
}

type GeoRadarResult struct {
	Sectors           []SectorExposureItem   `json:"sectors"`
	SectorCoveragePct float64                `json:"sector_coverage_pct"`
	Sources           []ExposureSource       `json:"sources"`
	Regions           []GeoExposureItem      `json:"regions"`
	Countries         []GeoExposureItem      `json:"countries"`
	Currencies        []CurrencyExposureItem `json:"currencies"`
	Diagnostics       []Diagnostic           `json:"diagnostics"`
	CurrentEURUSDRate float64                `json:"current_eur_usd_rate"`
}

type itemWeight struct {
	countryCode string
	countryName string
	region      string
	currency    string
	weight      float64 // 0.0 to 1.0
}

// ProjectNextPAC uses the same cumulative rounding in holding ID order as monthlyAllocations in the UI.
func ProjectNextPAC(holdings []Holding, accounts map[int64]Account) ([]Holding, error) {
	projected := append([]Holding(nil), holdings...)
	sort.Slice(projected, func(i, j int) bool { return projected[i].ID < projected[j].ID })
	shares := make(map[int64]int64)
	for i, h := range projected {
		if h.PACBPS == 0 {
			continue
		}
		before := shares[h.AccountID]
		after := before + h.PACBPS
		if after > 10000 || (h.PACFrequency != "" && h.PACFrequency != "monthly") {
			return nil, fmt.Errorf("PAC preview requires monthly allocations of at most 100%% per account")
		}
		budget := accounts[h.AccountID].PACAmountMinor
		projected[i].ValueMinor += (budget*after+5000)/10000 - (budget*before+5000)/10000
		shares[h.AccountID] = after
	}
	return projected, nil
}

func CalculateGeoRadar(accounts []Account, holdings []Holding, instruments map[int64]Instrument, eurUsdRate float64, includeCash bool, valuation string) GeoRadarResult {
	var result GeoRadarResult
	if eurUsdRate > 0 && !math.IsNaN(eurUsdRate) && !math.IsInf(eurUsdRate, 0) {
		result.CurrentEURUSDRate = eurUsdRate
	}
	accountsByID := make(map[int64]Account, len(accounts))
	for _, account := range accounts {
		accountsByID[account.ID] = account
	}
	countryMap := make(map[string]*GeoExposureItem)
	regionMap := make(map[string]*GeoExposureItem)
	currencyMap := make(map[string]*CurrencyExposureItem)
	sectorMap := make(map[string]*SectorExposureItem)
	sources := make(map[int64]bool)
	var investmentTotal, sectorTotal int64
	excluded := make(map[string]bool)
	var total, unknown int64
	convert := func(value int64, currency string) (int64, bool) {
		if strings.EqualFold(currency, valuation) {
			return value, true
		}
		if valuation == "EUR" && currency == "USD" && result.CurrentEURUSDRate > 0 {
			return int64(math.Round(float64(value) / result.CurrentEURUSDRate)), true
		}
		excluded[currency] = true
		return 0, false
	}
	if includeCash {
		for _, account := range accounts {
			if account.Archived || account.BalanceMinor <= 0 {
				continue
			}
			value, ok := convert(account.BalanceMinor, account.Currency)
			if !ok {
				continue
			}
			total += value
			// Account currency identifies FX exposure, not the bank's country.
			cash := ExposureContribution{AccountID: account.ID, ValueMinor: value}
			addExposure(countryMap, "UNKNOWN", "Unknown", "Unknown", cash)
			addRegion(regionMap, "Unknown", cash)
			addCurrency(currencyMap, strings.ToUpper(account.Currency), false, cash)
		}
	}
	for _, holding := range holdings {
		account, ok := accountsByID[holding.AccountID]
		if !ok || account.Archived || holding.ValueMinor <= 0 {
			continue
		}
		currency := holding.Currency
		if currency == "" {
			currency = account.Currency
		}
		value, ok := convert(holding.ValueMinor, currency)
		if !ok {
			continue
		}
		total += value
		investmentTotal += value
		part := ExposureContribution{AccountID: holding.AccountID, HoldingID: holding.ID}
		inst := instruments[holding.InstrumentID]
		if c := inst.Composition; c != nil {
			if !sources[holding.InstrumentID] {
				result.Sources = append(result.Sources, ExposureSource{ISIN: inst.ISIN, Name: inst.Name, AsOf: c.AsOf, SourceURL: c.SourceURL})
				sources[holding.InstrumentID] = true
			}
			var cumulative, assigned int64
			for _, sector := range c.Sectors {
				cumulative += sector.WeightBPS
				next := int64(math.Round(float64(value) * float64(cumulative) / 10000))
				if sectorMap[sector.Name] == nil {
					sectorMap[sector.Name] = &SectorExposureItem{Sector: sector.Name}
				}
				part.ValueMinor = next - assigned
				sectorMap[sector.Name].add(part)
				sectorTotal += part.ValueMinor
				assigned = next
			}
		}
		targetCurrency := hedgeCurrency(inst)
		isHedged := inst.CurrencyHedged || targetCurrency != ""
		weights := resolveWeights(inst)
		var cumulative float64
		var assigned int64
		for i, w := range weights {
			cumulative += w.weight
			next := int64(math.Round(float64(value) * cumulative))
			if i == len(weights)-1 {
				next = value
			}
			part.ValueMinor = next - assigned
			assigned = next
			if part.ValueMinor <= 0 {
				continue
			}
			addExposure(countryMap, w.countryCode, w.countryName, w.region, part)
			addRegion(regionMap, w.region, part)
			currency := w.currency
			if inst.AssetClass == "bond" {
				// Investment focus states denomination; issuer country does not.
				currency = "UNKNOWN"
				for _, part := range strings.Split(inst.InvestmentFocus, ",") {
					if code := strings.TrimSpace(part); code == "EUR" || code == "USD" || code == "GBP" || code == "CHF" || code == "JPY" {
						currency = code
						break
					}
				}
			}
			if isHedged {
				currency = targetCurrency
				if currency == "" {
					currency = "UNKNOWN"
				}
			}
			addCurrency(currencyMap, currency, isHedged, part)
			if w.countryCode == "UNKNOWN" {
				unknown += part.ValueMinor
			}
		}
	}
	if investmentTotal > 0 {
		result.SectorCoveragePct = float64(sectorTotal) / float64(investmentTotal) * 100
		for _, sector := range sectorMap {
			if sector.ValueMinor > 0 {
				sector.Percentage = float64(sector.ValueMinor) / float64(investmentTotal) * 100
				result.Sectors = append(result.Sectors, *sector)
			}
		}
	}
	sort.Slice(result.Sectors, func(i, j int) bool {
		if result.Sectors[i].ValueMinor == result.Sectors[j].ValueMinor {
			return result.Sectors[i].Sector < result.Sectors[j].Sector
		}
		return result.Sectors[i].ValueMinor > result.Sectors[j].ValueMinor
	})
	if total > 0 {
		for _, item := range countryMap {
			item.Percentage = float64(item.ValueMinor) / float64(total) * 100
			result.Countries = append(result.Countries, *item)
		}
		for _, item := range regionMap {
			item.Percentage = float64(item.ValueMinor) / float64(total) * 100
			result.Regions = append(result.Regions, *item)
		}
		for _, item := range currencyMap {
			item.Percentage = float64(item.ValueMinor) / float64(total) * 100
			if item.Currency != valuation && item.Currency != "UNKNOWN" && !item.IsHedged {
				item.FXImpact5PctMinor = int64(math.Round(float64(item.ValueMinor) * 0.05))
			}
			result.Currencies = append(result.Currencies, *item)
		}
	}
	sort.Slice(result.Countries, func(i, j int) bool { return result.Countries[i].ValueMinor > result.Countries[j].ValueMinor })
	sort.Slice(result.Regions, func(i, j int) bool { return result.Regions[i].ValueMinor > result.Regions[j].ValueMinor })
	sort.Slice(result.Currencies, func(i, j int) bool {
		if result.Currencies[i].ValueMinor == result.Currencies[j].ValueMinor {
			return result.Currencies[i].Currency < result.Currencies[j].Currency
		}
		return result.Currencies[i].ValueMinor > result.Currencies[j].ValueMinor
	})
	if total > 0 {
		result.Diagnostics = append(result.Diagnostics, Diagnostic{ID: "geo-coverage", Category: "allocation", Severity: SeverityInfo, Title: "Estimated geographic and FX exposure", Message: "Published country weights are used where available; other investments use static index estimates. Equity currencies approximate country exposure, not company revenues. Explicit hedge currencies are recognized. Unreported countries, unspecified hedge currencies and cash geography remain unknown."})
	}
	if unknown > 0 {
		result.Diagnostics = append(result.Diagnostics, Diagnostic{ID: "fx-coverage", Category: "allocation", Severity: SeverityInfo, Title: "Partial exposure coverage", Message: "Some investments have no published country weights or recognized index estimate. Their unmapped values remain in the totals as unknown exposure."})
	}
	currencies := make([]string, 0, len(excluded))
	for currency := range excluded {
		currencies = append(currencies, currency)
	}
	sort.Strings(currencies)
	for _, currency := range currencies {
		result.Diagnostics = append(result.Diagnostics, Diagnostic{ID: "fx-excluded-" + currency, Category: "allocation", Severity: SeverityWarning, Title: "Incomplete valuation", Message: fmt.Sprintf("%s positions are excluded because no valid EUR conversion rate is available. Percentages refer only to included assets.", currency)})
	}
	return result
}

func addExposure(m map[string]*GeoExposureItem, code, name, region string, part ExposureContribution) {
	key := code
	if code == "OTHER" {
		key += "_" + region
	}
	if m[key] == nil {
		m[key] = &GeoExposureItem{CountryCode: code, CountryName: name, Region: region}
	}
	m[key].add(part)
}

func addRegion(m map[string]*GeoExposureItem, region string, part ExposureContribution) {
	if m[region] == nil {
		m[region] = &GeoExposureItem{Region: region}
	}
	m[region].add(part)
}

func addCurrency(m map[string]*CurrencyExposureItem, ccy string, isHedged bool, part ExposureContribution) {
	key := fmt.Sprintf("%s_%t", ccy, isHedged)
	if m[key] == nil {
		m[key] = &CurrencyExposureItem{Currency: ccy, IsHedged: isHedged}
	}
	m[key].add(part)
}

func resolveWeights(inst Instrument) []itemWeight {
	if weights := reportedCountryWeights(inst); len(weights) > 0 {
		return weights
	}
	isin := strings.ToUpper(inst.ISIN)
	focus := strings.ToLower(inst.InvestmentFocus + " " + inst.IndexName + " " + inst.Name)

	// ponytail: static index proxies restore estimated look-through; replace with sourced holdings when available.
	if inst.AssetClass != "bond" && !strings.Contains(focus, "ex ") && !strings.Contains(focus, "sector") && (strings.Contains(isin, "IE00B4L5Y983") || strings.Contains(isin, "IE00BK5BQT35") || strings.Contains(isin, "LU1781541179") || strings.Contains(focus, "msci world") || strings.Contains(focus, "ftse all-world") || strings.Contains(focus, "acwi")) {
		return []itemWeight{
			{countryCode: "US", countryName: "United States", region: "North America", currency: "USD", weight: 0.66},
			{countryCode: "JP", countryName: "Japan", region: "Developed Asia", currency: "JPY", weight: 0.06},
			{countryCode: "GB", countryName: "United Kingdom", region: "Europe", currency: "GBP", weight: 0.04},
			{countryCode: "FR", countryName: "France", region: "Europe", currency: "EUR", weight: 0.03},
			{countryCode: "DE", countryName: "Germany", region: "Europe", currency: "EUR", weight: 0.03},
			{countryCode: "CH", countryName: "Switzerland", region: "Europe", currency: "CHF", weight: 0.03},
			{countryCode: "CA", countryName: "Canada", region: "North America", currency: "CAD", weight: 0.03},
			{countryCode: "OTHER", countryName: "Other Global", region: "Other", currency: "UNKNOWN", weight: 0.12},
		}
	}

	if strings.Contains(focus, "s&p 500") || strings.Contains(focus, "sp500") || strings.Contains(focus, "nasdaq") || strings.Contains(focus, "us equity") || strings.Contains(focus, "usa") {
		return []itemWeight{
			{countryCode: "US", countryName: "United States", region: "North America", currency: "USD", weight: 1.0},
		}
	}

	if strings.Contains(focus, "msci europe") || strings.Contains(focus, "stoxx 600") || strings.Contains(focus, "europe") {
		return []itemWeight{
			{countryCode: "FR", countryName: "France", region: "Europe", currency: "EUR", weight: 0.28},
			{countryCode: "DE", countryName: "Germany", region: "Europe", currency: "EUR", weight: 0.24},
			{countryCode: "GB", countryName: "United Kingdom", region: "Europe", currency: "GBP", weight: 0.15},
			{countryCode: "NL", countryName: "Netherlands", region: "Europe", currency: "EUR", weight: 0.10},
			{countryCode: "CH", countryName: "Switzerland", region: "Europe", currency: "CHF", weight: 0.08},
			{countryCode: "IT", countryName: "Italy", region: "Europe", currency: "EUR", weight: 0.05},
			{countryCode: "OTHER", countryName: "Other Europe", region: "Europe", currency: "EUR", weight: 0.10},
		}
	}

	if strings.Contains(focus, "emerging") || strings.Contains(focus, "msci em") {
		return []itemWeight{
			{countryCode: "CN", countryName: "China", region: "Emerging Markets", currency: "CNY", weight: 0.25},
			{countryCode: "IN", countryName: "India", region: "Emerging Markets", currency: "INR", weight: 0.20},
			{countryCode: "TW", countryName: "Taiwan", region: "Emerging Markets", currency: "TWD", weight: 0.18},
			{countryCode: "KR", countryName: "South Korea", region: "Emerging Markets", currency: "KRW", weight: 0.12},
			{countryCode: "BR", countryName: "Brazil", region: "Emerging Markets", currency: "BRL", weight: 0.05},
			{countryCode: "OTHER", countryName: "Other EM", region: "Emerging Markets", currency: "UNKNOWN", weight: 0.20},
		}
	}

	if strings.Contains(focus, "ftse mib") || strings.Contains(focus, "italy") || (inst.InstrumentType == InstrumentTypeBond && strings.HasPrefix(isin, "IT")) {
		return []itemWeight{
			{countryCode: "IT", countryName: "Italy", region: "Europe", currency: "EUR", weight: 1.0},
		}
	}

	if strings.Contains(focus, "gold") || strings.Contains(focus, "precious metals") || strings.Contains(focus, "commodity") {
		return []itemWeight{
			{countryCode: "OTHER", countryName: "Gold Spot", region: "Global Commodity", currency: "USD", weight: 1.0},
		}
	}

	return []itemWeight{{countryCode: "UNKNOWN", countryName: "Unknown", region: "Unknown", currency: "UNKNOWN", weight: 1}}
}
