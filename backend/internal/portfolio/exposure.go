package portfolio

import (
	"regexp"
	"strings"
)

var hedgeCurrencyPattern = regexp.MustCompile(`\b(EUR|USD|GBP|CHF|JPY|CAD|AUD)[\s-]+(?:CURRENCY[\s-]+)?HEDGED\b`)

func hedgeCurrency(inst Instrument) string {
	match := hedgeCurrencyPattern.FindStringSubmatch(strings.ToUpper(inst.Name + " " + inst.IndexName))
	if len(match) > 1 {
		return match[1]
	}
	return ""
}

// ponytail: equity FX uses country currencies; replace with published currency weights when available.
// Country currencies do not identify bond issuance currencies.
func countryWeight(name string) itemWeight {
	countries := map[string]itemWeight{
		"United States":  {countryCode: "US", region: "North America", currency: "USD"},
		"Canada":         {countryCode: "CA", region: "North America", currency: "CAD"},
		"Japan":          {countryCode: "JP", region: "Developed Asia", currency: "JPY"},
		"United Kingdom": {countryCode: "GB", region: "Europe", currency: "GBP"},
		"Switzerland":    {countryCode: "CH", region: "Europe", currency: "CHF"},
		"Sweden":         {countryCode: "SE", region: "Europe", currency: "SEK"},
		"Denmark":        {countryCode: "DK", region: "Europe", currency: "DKK"},
		"Norway":         {countryCode: "NO", region: "Europe", currency: "NOK"},
		"France":         {countryCode: "FR", region: "Europe", currency: "EUR"},
		"Germany":        {countryCode: "DE", region: "Europe", currency: "EUR"},
		"Italy":          {countryCode: "IT", region: "Europe", currency: "EUR"},
		"Spain":          {countryCode: "ES", region: "Europe", currency: "EUR"},
		"Netherlands":    {countryCode: "NL", region: "Europe", currency: "EUR"},
		"Ireland":        {countryCode: "IE", region: "Europe", currency: "EUR"},
		"Luxembourg":     {countryCode: "LU", region: "Europe", currency: "EUR"},
		"Belgium":        {countryCode: "BE", region: "Europe", currency: "EUR"},
		"Finland":        {countryCode: "FI", region: "Europe", currency: "EUR"},
		"Austria":        {countryCode: "AT", region: "Europe", currency: "EUR"},
		"Portugal":       {countryCode: "PT", region: "Europe", currency: "EUR"},
		"China":          {countryCode: "CN", region: "Emerging Markets", currency: "CNY"},
		"India":          {countryCode: "IN", region: "Emerging Markets", currency: "INR"},
		"Taiwan":         {countryCode: "TW", region: "Emerging Markets", currency: "TWD"},
		"South Korea":    {countryCode: "KR", region: "Emerging Markets", currency: "KRW"},
		"Brazil":         {countryCode: "BR", region: "Emerging Markets", currency: "BRL"},
		"Australia":      {countryCode: "AU", region: "Oceania", currency: "AUD"},
		"Hong Kong":      {countryCode: "HK", region: "Developed Asia", currency: "HKD"},
		"Singapore":      {countryCode: "SG", region: "Developed Asia", currency: "SGD"},
		"Other":          {countryCode: "OTHER", region: "Other", currency: "UNKNOWN"},
	}
	w, ok := countries[name]
	if !ok {
		// Preserve a published country even when its region/currency is unmapped.
		w = itemWeight{countryCode: name, region: "Unknown", currency: "UNKNOWN"}
	}
	w.countryName = name
	return w
}

func reportedCountryWeights(inst Instrument) []itemWeight {
	if inst.Composition == nil || len(inst.Composition.Countries) == 0 {
		return nil
	}
	var weights []itemWeight
	var total int64
	for _, item := range inst.Composition.Countries {
		w := countryWeight(item.Name)
		w.weight = float64(item.WeightBPS) / 10000
		if inst.AssetClass != "equity" {
			w.currency = "UNKNOWN"
		}
		weights = append(weights, w)
		total += item.WeightBPS
	}
	if total < 10000 {
		weights = append(weights, itemWeight{countryCode: "UNKNOWN", countryName: "Unknown", region: "Unknown", currency: "UNKNOWN", weight: float64(10000-total) / 10000})
	}
	return weights
}
