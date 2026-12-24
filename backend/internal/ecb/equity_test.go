package ecb

import (
	"fmt"
	"io"
	"net/http"
	"strconv"
	"strings"
	"testing"
)

type quoteHistory int

func (n quoteHistory) RoundTrip(*http.Request) (*http.Response, error) {
	var dates, closes []string
	for day := 0; day < int(n); day++ {
		dates = append(dates, strconv.Itoa(86400*day))
		closes = append(closes, "100")
	}
	closes[len(closes)-1] = "50"
	body := fmt.Sprintf(`{"chart":{"result":[{"timestamp":[%s],"indicators":{"quote":[{"close":[%s]}]}}]}}`, strings.Join(dates, ","), strings.Join(closes, ","))
	return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(body))}, nil
}

func TestIndexTrendNeedsFullWindows(t *testing.T) {
	for _, n := range []quoteHistory{1, 199, 200, 252, 253} {
		client := EquityFetcher{http: &http.Client{Transport: n}}
		result, err := client.FetchIndexTrend(t.Context(), EquityIndexConfig{Symbol: "TEST"})
		if err != nil {
			t.Fatal(err)
		}
		m := result.Metrics[0]
		if (m.SMA200 != nil) != (n >= 200) || (m.Change1Y != nil) != (n >= 253) || (m.Distance52WHigh != nil) != (n >= 253) {
			t.Fatalf("unexpected windows for %d closes: %+v", n, m)
		}
		if n == 253 && (*m.Change1Y != -50 || *m.Distance52WHigh != -50 || *m.SMA200 != 99.75) {
			t.Fatal("incorrect trend for a final drop of 50%")
		}
	}
}
