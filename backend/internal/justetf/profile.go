package justetf

import (
	"bytes"
	"context"
	"encoding/xml"
	"errors"
	"fmt"
	"log/slog"
	"math"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"time"

	"golang.org/x/net/html"

	"github.com/roarc0/squirrel/backend/internal/portfolio"
)

var currencyPattern = regexp.MustCompile(`^[A-Z]{3}\b`)
var numberPattern = regexp.MustCompile(`[0-9]+(?:[,.][0-9]+)*`)
var compositionCallbackPattern = regexp.MustCompile(`"u"\s*:\s*"([^"\n]*holdingsSection-(?:countries|sectors)-loadMore[^"\n]+)"`)

func (c *Client) fetchProfile(ctx context.Context, client *http.Client, isin string, previous portfolio.Instrument) (portfolio.Instrument, error) {
	if err := c.waitForProfile(ctx); err != nil {
		return portfolio.Instrument{}, err
	}
	profileURL := c.baseURL + "/en/etf-profile.html?isin=" + url.QueryEscape(isin)
	body, err := get(ctx, client, profileURL)
	if err != nil {
		if errors.Is(err, ErrRateLimited) {
			c.backOffProfiles(2 * time.Minute)
		}
		return portfolio.Instrument{}, fmt.Errorf("open justETF profile: %w", err)
	}
	doc, err := html.Parse(bytes.NewReader(body))
	if err != nil {
		return portfolio.Instrument{}, fmt.Errorf("parse justETF profile: %w", err)
	}
	value := func(id string) string { return testIDText(doc, id) }
	name := value("etf-profile-header_etf-name")
	if name == "" {
		name = testIDText(doc, "etf-profile_header_name")
		if name == "" {
			return portfolio.Instrument{}, fmt.Errorf("%w: %s", ErrNotFound, isin)
		}
	}

	// Pull whatever fields are available without failing if secondary metrics are missing
	ter, terErr := percentBPS(value("tl_etf-basics_value_ter"))
	if terErr != nil || ter < 0 || ter > 1_000 {
		ter = previous.TERBPS
	}

	size, _ := millions(value("etf-profile-header_fund-size-value-wrapper"))
	if size <= 0 {
		size, _ = millions(value("tl_etf-basics_value_fund-size"))
	}
	if size < 0 {
		size = 0
	}

	started, _ := profileDate(value("tl_etf-basics_value_launch-date"))
	if started == "" {
		started, _ = profileDate(tableValue(doc, "Inception/ Listing Date"))
	}

	dist := distribution(value("tl_etf-basics_value_distribution-policy"))
	if dist == "" {
		dist = previous.Distribution
	}
	if dist == "" {
		nameLower := strings.ToLower(name)
		if strings.Contains(nameLower, "dis") || strings.Contains(nameLower, "dist") {
			dist = portfolio.DistributionDistributing
		} else {
			dist = portfolio.DistributionAccumulating
		}
	}

	rep := replication(value("tl_etf-basics_value_replication") + " " + value("tl_etf-basics_value_replication-method"))
	if rep == "" {
		rep = previous.Replication
	}
	if rep == "" {
		nameLower := strings.ToLower(name)
		if strings.Contains(nameLower, "swap") || strings.Contains(nameLower, "synthetic") {
			rep = portfolio.ReplicationSynthetic
		} else {
			rep = portfolio.ReplicationPhysicalFull
		}
	}

	dom := countryCode(value("tl_etf-basics_value_domicile-country"))
	if dom == "" {
		dom = previous.Domicile
	}
	if dom == "" && len(isin) >= 2 {
		dom = strings.ToUpper(isin[:2])
	}

	currency := currencyCode(value("tl_etf-basics_value_fund-currency"))
	if len(currency) != 3 {
		currency = previous.FundCurrency
	}
	if len(currency) != 3 {
		currency = detectCurrencyFromName(name)
	}

	rawISIN := strings.ToUpper(value("etf-profile-header_isin-value"))
	if rawISIN == "" {
		rawISIN = isin
	}
	if rawISIN != isin {
		return portfolio.Instrument{}, errors.New("justETF returned a different ISIN")
	}

	ticker := strings.ToUpper(value("etf-profile-header_identifier-value-ticker"))
	if ticker == "-" {
		ticker = ""
	}

	now := time.Now().UTC().Format(time.RFC3339)
	etf := portfolio.Instrument{
		ISIN:            rawISIN,
		Name:            name,
		Ticker:          ticker,
		InstrumentType:  portfolio.InferInstrumentType(name),
		Provider:        value("tl_etf-basics_value_fund-provider"),
		IndexName:       value("tl_etf-basics_value_index-name"),
		InvestmentFocus: value("tl_etf-basics_value_investment-focus"),
		CurrencyHedged:  currencyHedged(value("tl_etf-basics_value_currency-hedge"), previous.CurrencyHedged),
		DataStatus:      portfolio.InstrumentStatusEnriched,
		Distribution:    dist,
		Replication:     rep,
		Domicile:        dom,
		FundCurrency:    currency,
		TERBPS:          ter,
		FundSizeMillion: size,
		InceptionDate:   started,
		UCITS:           strings.EqualFold(tableValue(doc, "UCITS compliance"), "Yes") || strings.Contains(strings.ToUpper(name), "UCITS"),
		SourceURL:       profileURL,
		RefreshedAt:     now,
	}
	if etf.IndexName == "" {
		etf.IndexName = previous.IndexName
	}
	if etf.InvestmentFocus == "" {
		etf.InvestmentFocus = previous.InvestmentFocus
	}
	if tableValue(doc, "UCITS compliance") == "" && previous.UCITS {
		etf.UCITS = true
	}
	etf.TrackingDifferenceBPS = previous.TrackingDifferenceBPS
	etf.TrackingErrorBPS = previous.TrackingErrorBPS
	portfolio.ClassifyInstrument(&etf)
	countries, sectors := profileWeights(doc, "countries"), profileWeights(doc, "sectors")
	for _, section := range []struct {
		kind    string
		weights *[]portfolio.ExposureWeight
	}{{"countries", &countries}, {"sectors", &sectors}} {
		expanded, err := c.expandedProfileWeights(ctx, client, profileURL, body, section.kind)
		if err != nil {
			if ctx.Err() != nil {
				return portfolio.Instrument{}, ctx.Err()
			}
			slog.WarnContext(ctx, "using summarized ETF composition", "isin", isin, "section", section.kind, "error", err)
			if errors.Is(err, ErrRateLimited) {
				c.backOffProfiles(2 * time.Minute)
				break
			}
			continue
		}
		if len(expanded) > 0 {
			*section.weights = expanded
		}
	}
	if len(countries)+len(sectors) > 0 {
		asOf, _ := time.Parse("02/01/2006", strings.TrimPrefix(value("tl_etf-holdings_reference-date"), "As of "))
		etf.Composition = &portfolio.InstrumentComposition{Countries: countries, Sectors: sectors, SourceURL: profileURL}
		if !asOf.IsZero() {
			etf.Composition.AsOf = asOf.Format(time.DateOnly)
		}
	}
	if prev := previous.Composition; prev != nil && etf.Composition != nil {
		next := etf.Composition
		if next.AsOf < prev.AsOf || len(prev.Countries) > 0 && len(next.Countries) == 0 || len(prev.Sectors) > 0 && len(next.Sectors) == 0 {
			etf.Composition = prev
		}
	}
	if err := portfolio.ValidateInstrument(etf); err != nil {
		return portfolio.Instrument{}, fmt.Errorf("justETF returned incomplete ETF data: %w", err)
	}
	return etf, nil
}

func (c *Client) expandedProfileWeights(ctx context.Context, client *http.Client, profileURL string, body []byte, kind string) ([]portfolio.ExposureWeight, error) {
	var callback string
	for _, match := range compositionCallbackPattern.FindAllSubmatch(body, -1) {
		if strings.Contains(string(match[1]), "holdingsSection-"+kind+"-") {
			var err error
			callback, err = strconv.Unquote(`"` + string(match[1]) + `"`)
			if err != nil {
				return nil, err
			}
			break
		}
	}
	if callback == "" {
		return nil, nil
	}
	base, err := url.Parse(profileURL)
	if err != nil {
		return nil, err
	}
	relative, err := url.Parse(callback)
	if err != nil {
		return nil, err
	}
	address := base.ResolveReference(relative)
	if address.Scheme != base.Scheme || address.Host != base.Host {
		return nil, errors.New("justETF composition callback changed origin")
	}
	if err := c.waitForProfile(ctx); err != nil {
		return nil, err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, address.String(), nil)
	if err != nil {
		return nil, err
	}
	requestHeaders(req)
	req.Header.Set("Referer", profileURL)
	req.Header.Set("Wicket-Ajax", "true")
	req.Header.Set("Wicket-Ajax-BaseURL", strings.TrimPrefix(base.RequestURI(), "/"))
	req.Header.Set("X-Requested-With", "XMLHttpRequest")
	response, err := do(client, req)
	if err != nil {
		return nil, err
	}
	var payload struct {
		Components []string `xml:"component"`
	}
	if err := xml.Unmarshal(response, &payload); err != nil {
		return nil, err
	}
	doc, err := html.Parse(strings.NewReader(strings.Join(payload.Components, "\n")))
	if err != nil {
		return nil, err
	}
	return profileWeights(doc, kind), nil
}

func profileWeights(doc *html.Node, kind string) []portfolio.ExposureWeight {
	var weights []portfolio.ExposureWeight
	var total int64
	valid := true
	var walk func(*html.Node)
	walk = func(node *html.Node) {
		for _, attr := range node.Attr {
			if attr.Key != "data-testid" || attr.Val != "etf-holdings_"+kind+"_row" {
				continue
			}
			name := testIDText(node, "tl_etf-holdings_"+kind+"_value_name")
			raw := testIDText(node, "tl_etf-holdings_"+kind+"_value_percentage")
			percentage, err := strconv.ParseFloat(strings.ReplaceAll(strings.TrimSuffix(raw, "%"), ",", "."), 64)
			if name == "" || !strings.HasSuffix(raw, "%") || err != nil || math.IsNaN(percentage) || math.IsInf(percentage, 0) || percentage < 0 || percentage > 100 {
				valid = false
				return
			}
			bps := int64(math.Round(percentage * 100))
			if bps > 0 {
				weights = append(weights, portfolio.ExposureWeight{Name: name, WeightBPS: bps})
				total += bps
			}
			return
		}
		for child := node.FirstChild; child != nil; child = child.NextSibling {
			walk(child)
		}
	}
	walk(doc)
	// Published tables can total 100.09%; tolerate at most 0.1% reporting drift.
	if !valid || total > 10010 {
		return nil
	}
	if total > 10000 {
		var cumulative, assigned int64
		for i := range weights {
			cumulative += weights[i].WeightBPS
			next := int64(math.Round(float64(cumulative) / float64(total) * 10000))
			weights[i].WeightBPS, assigned = next-assigned, next
		}
	}
	return weights
}

func testIDText(node *html.Node, id string) string {
	if node.Type == html.ElementNode {
		for _, attr := range node.Attr {
			if attr.Key == "data-testid" && attr.Val == id {
				return nodeText(node)
			}
		}
	}
	for child := node.FirstChild; child != nil; child = child.NextSibling {
		if value := testIDText(child, id); value != "" {
			return value
		}
	}
	return ""
}

func nodeText(node *html.Node) string {
	var parts []string
	var walk func(*html.Node)
	walk = func(current *html.Node) {
		if current.Type == html.TextNode {
			parts = append(parts, current.Data)
		}
		for child := current.FirstChild; child != nil; child = child.NextSibling {
			walk(child)
		}
	}
	walk(node)
	return strings.Join(strings.Fields(strings.Join(parts, " ")), " ")
}

func tableValue(node *html.Node, label string) string {
	if node.Type == html.ElementNode && node.Data == "tr" {
		var cells []*html.Node
		for child := node.FirstChild; child != nil; child = child.NextSibling {
			if child.Type == html.ElementNode && (child.Data == "td" || child.Data == "th") {
				cells = append(cells, child)
			}
		}
		if len(cells) >= 2 && strings.EqualFold(nodeText(cells[0]), label) {
			return nodeText(cells[1])
		}
	}
	for child := node.FirstChild; child != nil; child = child.NextSibling {
		if value := tableValue(child, label); value != "" {
			return value
		}
	}
	return ""
}

func percentBPS(value string) (int64, error) {
	match := numberPattern.FindString(value)
	if match == "" {
		return 0, errors.New("value is missing")
	}
	number, err := strconv.ParseFloat(strings.ReplaceAll(match, ",", "."), 64)
	return int64(math.Round(number * 100)), err
}

func millions(value string) (int64, error) {
	match := numberPattern.FindString(value)
	if match == "" {
		return 0, errors.New("value is missing")
	}
	number, err := strconv.ParseFloat(strings.ReplaceAll(match, ",", ""), 64)
	return int64(math.Round(number)), err
}

func profileDate(value string) (string, error) {
	value = strings.TrimSpace(value)
	if value == "" || value == "-" {
		return "", errors.New("missing date")
	}
	for _, format := range []string{
		"2 January 2006",
		"02.01.06",
		"02.01.2006",
		"2006-01-02",
		"02/01/2006",
		"01/02/2006",
		"January 2, 2006",
	} {
		if parsed, err := time.Parse(format, value); err == nil {
			return parsed.Format(time.DateOnly), nil
		}
	}
	return "", errors.New("unsupported date")
}

func distribution(value string) string {
	if strings.Contains(strings.ToLower(value), "accum") {
		return portfolio.DistributionAccumulating
	}
	if strings.Contains(strings.ToLower(value), "distribut") {
		return portfolio.DistributionDistributing
	}
	return ""
}

func replication(value string) string {
	value = strings.ToLower(value)
	if strings.Contains(value, "synthetic") || strings.Contains(value, "swap") {
		return portfolio.ReplicationSynthetic
	}
	if strings.Contains(value, "sampling") {
		return portfolio.ReplicationSampling
	}
	if strings.Contains(value, "physical") || strings.Contains(value, "full") {
		return portfolio.ReplicationPhysicalFull
	}
	return ""
}

func countryCode(value string) string {
	return map[string]string{
		"denmark": "DK", "france": "FR", "germany": "DE", "ireland": "IE", "jersey": "JE",
		"luxembourg": "LU", "netherlands": "NL", "sweden": "SE", "switzerland": "CH",
		"united kingdom": "GB", "united states": "US",
	}[strings.ToLower(strings.TrimSpace(value))]
}

func currencyCode(value string) string {
	return currencyPattern.FindString(strings.ToUpper(strings.TrimSpace(value)))
}

func currencyHedged(label string, previous bool) bool {
	switch strings.ToLower(strings.Trim(label, " ()")) {
	case "hedged", "currency hedged":
		return true
	case "unhedged", "currency unhedged":
		return false
	default:
		return previous
	}
}

func detectCurrencyFromName(name string) string {
	upper := strings.ToUpper(name)
	for _, code := range []string{"USD", "EUR", "GBP", "CHF", "JPY", "CAD", "AUD"} {
		if strings.Contains(upper, code) {
			return code
		}
	}
	return "EUR"
}
