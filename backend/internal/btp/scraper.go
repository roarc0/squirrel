package btp

import (
	"bytes"
	"context"
	"fmt"
	"io"
	"math"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/PuerkitoBio/goquery"
)

var (
	isinRegex   = regexp.MustCompile(`^IT[0-9A-Z]{10}$`)
	couponRegex = regexp.MustCompile(`([0-9]+(?:[.,][0-9]+)?)\s*%`)
	countRegex  = regexp.MustCompile(`(\d+) BTP\b`)
	numberRegex = regexp.MustCompile(`^[0-9]+(?:[.,][0-9]+)?$`)
)

const maxScrapeResponse = 4 << 20

type Scraper struct {
	client             *http.Client
	baseURL, quotesURL string
}

func NewScraper(baseURL string) *Scraper {
	quotesURL := baseURL + "/btp"
	if baseURL == "" {
		baseURL = "https://www.borsaitaliana.it/borsa/obbligazioni/mot/btp/lista.html"
		quotesURL = "https://www.rendimenti.it/btp"
	}
	return &Scraper{client: &http.Client{Timeout: 15 * time.Second}, baseURL: baseURL, quotesURL: quotesURL}
}

func (s *Scraper) fetch(ctx context.Context, url string) (*goquery.Document, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Accept-Language", "it-IT,it;q=0.9")
	resp, err := s.client.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("HTTP status %d", resp.StatusCode)
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, maxScrapeResponse+1))
	if err != nil {
		return nil, err
	}
	if len(body) > maxScrapeResponse {
		return nil, fmt.Errorf("BTP response is too large")
	}
	return goquery.NewDocumentFromReader(bytes.NewReader(body))
}

func number(s string) (float64, error) {
	if !numberRegex.MatchString(s) {
		return 0, fmt.Errorf("invalid decimal")
	}
	return strconv.ParseFloat(strings.ReplaceAll(s, ",", "."), 64)
}

func parseListing(row *goquery.Selection) (BTP, error) {
	cells := row.ChildrenFiltered("td")
	cell := func(n int) string { return strings.Join(strings.Fields(cells.Eq(n).Text()), " ") }
	b := BTP{ISIN: strings.TrimSpace(cells.First().Find("a.u-hidden").Text()), Name: cell(1), ExpiryDate: cell(4)}
	if !isinRegex.MatchString(b.ISIN) || !strings.HasPrefix(strings.ToUpper(b.Name), "BTP") {
		return b, fmt.Errorf("invalid listing")
	}
	if _, err := time.Parse("02/01/2006", b.ExpiryDate); err != nil {
		return b, fmt.Errorf("invalid maturity for %s", b.ISIN)
	}
	if p := cell(2); p != "" {
		price, err := number(p)
		if err != nil {
			return b, fmt.Errorf("invalid price for %s", b.ISIN)
		}
		b.Price = price
	}
	// MOT's coupon column is for one payment, which can be irregular.
	if c := cell(3); c != "" {
		coupon, err := number(c)
		if err != nil {
			return b, fmt.Errorf("invalid coupon for %s", b.ISIN)
		}
		b.PeriodCoupon = &coupon
	}
	if match := couponRegex.FindStringSubmatch(b.Name); match != nil {
		coupon, err := number(match[1])
		if err != nil || coupon > 100 {
			return b, fmt.Errorf("invalid annual rate for %s", b.ISIN)
		}
		b.Coupon = coupon
	} else if upper := strings.ToUpper(b.Name); upper == "BTP FX" || upper == "BTP TF" || upper == "BTP" {
		return b, fmt.Errorf("missing annual rate for %s", b.ISIN)
	}
	b.BondType = DetectBondType(b.Name, b.Coupon)
	return b, nil
}

func (s *Scraper) ScrapeAll(ctx context.Context, cfg ScoringConfig) ([]BTP, error) {
	ctx, cancel := context.WithTimeout(ctx, 45*time.Second)
	defer cancel()
	var bonds []BTP
	index := map[string]int{}
	for page := 1; ; page++ {
		if page > 25 {
			return nil, fmt.Errorf("MOT page limit exceeded")
		}
		doc, err := s.fetch(ctx, fmt.Sprintf("%s?lang=it&page=%d", s.baseURL, page))
		if err != nil {
			return nil, fmt.Errorf("MOT page %d: %w", page, err)
		}
		nav := doc.Find(".m-pagination")
		rows := doc.Find("table.m-table tr:has(td)")
		if strings.TrimSpace(nav.Find("a.active").Text()) != strconv.Itoa(page) || rows.Length() == 0 {
			return nil, fmt.Errorf("missing or repeated MOT page %d", page)
		}
		for _, row := range rows.EachIter() {
			b, err := parseListing(row)
			if err != nil {
				return nil, fmt.Errorf("MOT page %d: %w", page, err)
			}
			if _, exists := index[b.ISIN]; exists {
				return nil, fmt.Errorf("duplicate listing %s", b.ISIN)
			}
			index[b.ISIN] = len(bonds)
			bonds = append(bonds, b)
		}
		if nav.Find("a[title=Successiva]").Length() == 0 {
			if nav.Find("a.active").Parent().Next().Length() > 0 {
				return nil, fmt.Errorf("missing next link on MOT page %d", page)
			}
			break
		}
		// shortcut: MOT currently serves 20 rows per full page, revisit if pagination changes.
		if rows.Length() != 20 {
			return nil, fmt.Errorf("incomplete MOT page %d", page)
		}
	}
	doc, err := s.fetch(ctx, s.quotesURL)
	if err != nil {
		return nil, fmt.Errorf("price snapshot: %w", err)
	}
	now := time.Now().UTC()
	stamp := doc.Find(".riga-dato time").AttrOr("datetime", "")
	snapshot, err := time.Parse(time.RFC3339, stamp)
	if err != nil || snapshot.After(now.Add(5*time.Minute)) {
		return nil, fmt.Errorf("invalid price snapshot time")
	}
	rows := doc.Find("table.lst tr[data-v]")
	count := countRegex.FindStringSubmatch(doc.Find("table.lst caption").Text())
	if len(count) != 2 || rows.Length() == 0 || count[1] != strconv.Itoa(rows.Length()) {
		return nil, fmt.Errorf("incomplete BTP price snapshot")
	}
	// Join by ISIN and maturity. An undated MOT last price is display-only.
	for _, row := range rows.EachIter() {
		isin := strings.TrimSpace(row.Find("td.isin").Text())
		i, ok := index[isin]
		if !ok || bonds[i].SnapshotAt != "" {
			return nil, fmt.Errorf("unknown or repeated BTP in price snapshot")
		}
		fields := strings.Split(row.AttrOr("data-v", ""), "|")
		expiry, err := time.Parse(time.DateOnly, fields[0])
		if len(fields) < 2 || err != nil || expiry.Format("02/01/2006") != bonds[i].ExpiryDate {
			return nil, fmt.Errorf("conflicting maturity for %s", isin)
		}
		price, err := number(fields[1])
		// The provider renders the unrounded price in data-v and two decimals in the table.
		displayed, displayErr := number(strings.TrimSpace(row.ChildrenFiltered("td").Eq(2).Text()))
		if err != nil || price <= 0 || displayErr != nil || math.Abs(displayed-price) > 0.005001 {
			return nil, fmt.Errorf("invalid snapshot price for %s", isin)
		}
		bonds[i].Price = price
		bonds[i].SnapshotAt = snapshot.UTC().Format(time.RFC3339)
	}
	for i := range bonds {
		b := &bonds[i]
		b.ScrapedAt = now.Format(time.RFC3339)
		b.calculateAtSnapshot(cfg.TaxRate, now)
	}
	return ComputeAdvancedScores(bonds, cfg), nil
}
