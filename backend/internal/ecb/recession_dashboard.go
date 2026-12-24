package ecb

import (
	"context"
	"fmt"
	"io"
	"net/http"
	"regexp"
	"strconv"
	"time"
)

const recessionDashboardURL = "https://recessiondashboard.com/"

var scoreRegexp = regexp.MustCompile(`aria-label="Composite recession score:\s*(\d+)\s*out of 100"`)

func parseRecessionScore(html string) (float64, error) {
	match := scoreRegexp.FindStringSubmatch(html)
	if match == nil {
		return 0, fmt.Errorf("composite recession score unavailable")
	}
	score, err := strconv.Atoi(match[1])
	if err != nil || score > 100 {
		return 0, fmt.Errorf("invalid composite recession score")
	}
	return float64(score), nil
}

func (c *Client) FetchRecessionDashboard(ctx context.Context) (MarketContext, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, recessionDashboardURL, nil)
	if err != nil {
		return MarketContext{}, err
	}
	req.Header.Set("User-Agent", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36")

	resp, err := c.http.Do(req)
	if err != nil {
		return MarketContext{}, fmt.Errorf("fetch RecessionDashboard: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return MarketContext{}, fmt.Errorf("RecessionDashboard returned HTTP %d", resp.StatusCode)
	}

	body, err := io.ReadAll(io.LimitReader(resp.Body, 2<<20))
	if err != nil {
		return MarketContext{}, fmt.Errorf("read RecessionDashboard HTML: %w", err)
	}

	scoreVal, err := parseRecessionScore(string(body))
	if err != nil {
		return MarketContext{}, err
	}

	todayStr := time.Now().UTC().Format("2006-01-02")

	var result MarketContext
	result.Metrics = []Metric{
		{
			Code:       "US_RECESSION_SCORE",
			Label:      "US Recession Risk Score",
			Category:   "economic_cycle",
			Value:      scoreVal,
			Unit:       "/100",
			ObservedOn: todayStr,
			SourceURL:  recessionDashboardURL,
		},
	}

	result.Observations = []Observation{
		{
			Code:       "US_RECESSION_SCORE",
			ObservedOn: todayStr,
			Value:      scoreVal,
		},
	}

	return result, nil
}
