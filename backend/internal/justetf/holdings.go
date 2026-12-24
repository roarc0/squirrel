package justetf

import (
	"math"
	"net/url"
	"strconv"
	"strings"
	"time"

	"golang.org/x/net/html"

	"github.com/roarc0/squirrel/backend/internal/portfolio"
)

func profileComposition(doc *html.Node, source string, countries, sectors []portfolio.ExposureWeight, previous *portfolio.InstrumentComposition) *portfolio.InstrumentComposition {
	next := portfolio.InstrumentComposition{SourceURL: source}
	if previous != nil {
		next = *previous
	}
	date, err := time.Parse("02/01/2006", strings.TrimPrefix(testIDText(doc, "tl_etf-holdings_reference-date"), "As of "))
	asOf := ""
	if err == nil {
		asOf = date.Format(time.DateOnly)
	}

	// Countries and sectors share one reporting date, so never replace just one of an existing pair.
	if len(countries)+len(sectors) > 0 && asOf >= next.AsOf &&
		(len(countries) > 0 || len(next.Countries) == 0) && (len(sectors) > 0 || len(next.Sectors) == 0) {
		next.Countries, next.Sectors, next.AsOf = countries, sectors, asOf
	}
	if asOf >= next.HoldingsAsOf {
		if holdings := topHoldings(doc, len(next.Holdings)); len(holdings) > 0 {
			next.Holdings, next.HoldingsAsOf = holdings, asOf
		}
	}
	if len(next.Countries)+len(next.Sectors)+len(next.Holdings) == 0 {
		return nil
	}
	return &next
}

func attribute(node *html.Node, key string) string {
	for _, a := range node.Attr {
		if a.Key == key {
			return a.Val
		}
	}
	return ""
}

func weightBPS(raw string) (int64, bool) {
	value, ok := strings.CutSuffix(raw, "%")
	pct, err := strconv.ParseFloat(strings.ReplaceAll(value, ",", "."), 64)
	if !ok || err != nil || math.IsNaN(pct) || pct < 0 || pct > 100 {
		return 0, false
	}
	return int64(math.Round(pct * 100)), true
}

func topHoldings(doc *html.Node, previousCount int) []portfolio.HoldingWeight {
	var holdings []portfolio.HoldingWeight
	var total int64
	seen := map[string]bool{}
	for row := range doc.Descendants() {
		if attribute(row, "data-testid") != "etf-holdings_top-holdings_row" {
			continue
		}
		name := testIDText(row, "tl_etf-holdings_top-holdings_value_name")
		var isin string
		for link := range row.Descendants() {
			if attribute(link, "data-testid") != "tl_etf-holdings_top-holdings_link_name" {
				continue
			}
			name = nodeText(link)
			href := attribute(link, "href")
			if href == "" {
				break
			}
			u, err := url.Parse(href)
			if err != nil || u.IsAbs() || u.Host != "" || !strings.HasPrefix(u.Path, "/en/stock-profiles/") {
				return nil
			}
			isin = strings.TrimPrefix(u.Path, "/en/stock-profiles/")
			if !portfolio.ValidISIN(isin) {
				return nil
			}
			break
		}

		key := strings.ToLower(name)
		switch key {
		case "other", "others", "other holdings":
			continue
		case "", "-", "n/a":
			return nil
		}
		if isin != "" {
			key = isin
		}
		bps, ok := weightBPS(testIDText(row, "tl_etf-holdings_top-holdings_value_percentage"))
		if !ok || bps == 0 || seen[key] || total+bps > 10000 {
			return nil
		}
		seen[key] = true
		total += bps
		holdings = append(holdings, portfolio.HoldingWeight{Name: name, ISIN: isin, WeightBPS: bps})
	}
	// The separately rounded headline catches truncated or partial tables.
	if raw := testIDText(doc, "tl_etf-holdings_top-holdings_weight"); raw != "" {
		reported, ok := weightBPS(raw)
		if !ok || math.Abs(float64(reported-total)) > float64(len(holdings)+1)/2 {
			return nil
		}
	} else if len(holdings) < previousCount {
		return nil
	}
	return holdings
}
