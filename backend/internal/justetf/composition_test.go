package justetf

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"golang.org/x/net/html"
)

func TestProfileWeightsRejectInvalidData(t *testing.T) {
	for _, tc := range []struct {
		values []string
		count  int
		total  int64
	}{
		{[]string{"34.31%", "19,22%", "46.47%"}, 3, 10000},
		{[]string{"33.34%", "33.34%", "33.33%"}, 3, 10000},
		{[]string{"51.05%", "49.04%"}, 2, 10000},
		{[]string{"51.05%", "49.06%"}, 0, 0},
		{[]string{"35%"}, 1, 3500},
		{[]string{"0%"}, 0, 0},
		{[]string{"70%", "60%"}, 0, 0},
		{[]string{"NaN%"}, 0, 0},
		{[]string{"-1%"}, 0, 0},
		{[]string{"101%"}, 0, 0},
		{[]string{"35%", "-"}, 0, 0},
		{[]string{"35"}, 0, 0},
		{nil, 0, 0},
	} {
		body := "<table>"
		for i, value := range tc.values {
			body += fmt.Sprintf(`<tr data-testid="etf-holdings_sectors_row"><td data-testid="tl_etf-holdings_sectors_value_name">Sector %d</td><td data-testid="tl_etf-holdings_sectors_value_percentage">%s</td></tr>`, i, value)
		}
		doc, err := html.Parse(strings.NewReader(body + "</table>"))
		if err != nil {
			t.Fatal(err)
		}
		weights := profileWeights(doc, "sectors")
		var total int64
		for _, w := range weights {
			total += w.WeightBPS
		}
		if len(weights) != tc.count || total != tc.total {
			t.Fatalf("%v: %+v", tc.values, weights)
		}
	}
}

func TestLookupCollectsExpandedComposition(t *testing.T) {
	row := func(kind, name, value string) string {
		return fmt.Sprintf(`<table><tr data-testid="etf-holdings_%s_row"><td data-testid="tl_etf-holdings_%s_value_name">%s</td><td data-testid="tl_etf-holdings_%s_value_percentage">%s</td></tr></table>`, kind, kind, name, kind, value)
	}
	for _, mode := range []string{"expanded", "unavailable", "cross-origin"} {
		t.Run(mode, func(t *testing.T) {
			callbacks := 0
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				if r.URL.Query().Has("expand") {
					callbacks++
					cookie, err := r.Cookie("profile")
					if err != nil || cookie.Value != "loaded" || r.Header.Get("Wicket-Ajax") != "true" {
						t.Error("missing profile session or AJAX headers")
					}
					if mode == "unavailable" {
						w.WriteHeader(503)
						return
					}
					kind := r.URL.Query().Get("expand")
					name := "Technology"
					if kind == "countries" {
						name = "United States"
					}
					fmt.Fprintf(w, `<?xml version="1.0"?><ajax-response><component id="weights"><![CDATA[%s]]></component></ajax-response>`, row(kind, name, "100%"))
					return
				}
				http.SetCookie(w, &http.Cookie{Name: "profile", Value: "loaded"})
				fmt.Fprint(w, profileFixture("IE00BK5BQT80", "Vanguard FTSE All-World UCITS ETF", "VWCE", "Equity, World", "Yes"))
				fmt.Fprint(w, row("countries", "Other", "100%"), row("sectors", "Other", "100%"))
				prefix := ""
				if mode == "cross-origin" {
					prefix = "https://untrusted.example"
				}
				for _, kind := range []string{"countries", "sectors"} {
					fmt.Fprintf(w, `<script>Wicket.Ajax.ajax({"u":"%s/en/etf-profile.html?0-1.0-holdingsSection-%s-loadMore&expand=%s&isin=IE00BK5BQT80"});</script>`, prefix, kind, kind)
				}
			}))
			defer server.Close()
			client := &Client{baseURL: server.URL, timeout: time.Second}
			inst, err := client.Lookup(context.Background(), "IE00BK5BQT80")
			if err != nil {
				t.Fatal(err)
			}
			c := inst.Composition
			if c == nil || len(c.Countries) != 1 || len(c.Sectors) != 1 {
				t.Fatalf("composition lost: %+v", c)
			}
			if mode == "expanded" && (c.Countries[0].Name != "United States" || c.Sectors[0].Name != "Technology" || callbacks != 2) {
				t.Fatalf("summary not replaced: %+v", c)
			}
			if mode != "expanded" && (c.Countries[0].Name != "Other" || c.Sectors[0].Name != "Other") {
				t.Fatalf("summary fallback lost: %+v", c)
			}
			if mode == "cross-origin" && callbacks != 0 {
				t.Fatal("cross-origin callback fetched")
			}
		})
	}
}
