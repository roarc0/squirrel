package justetf

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"reflect"
	"strings"
	"testing"
	"time"

	"github.com/roarc0/squirrel/backend/internal/portfolio"
	"github.com/roarc0/squirrel/backend/internal/store"
)

func TestTopHoldingsRefresh(t *testing.T) {
	const isin = "IE00BK5BQT80"
	const top = `<span data-testid="tl_etf-holdings_top-holdings_weight">12.01%</span>
	<table>
	<tr data-testid="etf-holdings_top-holdings_row"><td><a data-testid="tl_etf-holdings_top-holdings_link_name" href="/en/stock-profiles/US0378331005"><span>Example A</span></a></td><td><span data-testid="tl_etf-holdings_top-holdings_value_percentage">7.00%</span></td></tr>
	<tr data-testid="etf-holdings_top-holdings_row"><td data-testid="tl_etf-holdings_top-holdings_value_name">Example B</td><td data-testid="tl_etf-holdings_top-holdings_value_percentage">5,01%</td></tr>
	<tr data-testid="etf-holdings_top-holdings_row"><td data-testid="tl_etf-holdings_top-holdings_value_name">Others</td><td data-testid="tl_etf-holdings_top-holdings_value_percentage">87.99%</td></tr>
	</table>`
	const countries = `<table><tr data-testid="etf-holdings_countries_row"><td data-testid="tl_etf-holdings_countries_value_name">France</td><td data-testid="tl_etf-holdings_countries_value_percentage">100%</td></tr></table>`
	const sectors = `<table><tr data-testid="etf-holdings_sectors_row"><td data-testid="tl_etf-holdings_sectors_value_name">Technology</td><td data-testid="tl_etf-holdings_sectors_value_percentage">100%</td></tr></table>`

	requests := 0
	var body string
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		requests++
		fmt.Fprint(w, `<h1 data-testid="etf-profile-header_etf-name">Example Fund</h1>`, body)
	}))
	defer server.Close()
	client := &Client{baseURL: server.URL, timeout: time.Second}
	refresh := func(date, tables string, prev portfolio.Instrument) portfolio.Instrument {
		t.Helper()
		body = `<div data-testid="tl_etf-holdings_reference-date">As of ` + date + `</div>` + tables
		before := requests
		inst, err := client.RefreshProfile(t.Context(), isin, prev)
		if err != nil || requests != before+1 {
			t.Fatalf("profile refresh: %v, %d requests", err, requests-before)
		}
		return inst
	}
	initial := refresh("01/02/2026", countries+sectors+top, portfolio.Instrument{})
	c := initial.Composition
	want := []portfolio.HoldingWeight{{Name: "Example A", ISIN: "US0378331005", WeightBPS: 700}, {Name: "Example B", WeightBPS: 501}}
	if c == nil || c.HoldingsAsOf != "2026-02-01" || c.AsOf != c.HoldingsAsOf || !reflect.DeepEqual(c.Holdings, want) {
		t.Fatalf("published top holdings: %+v", c)
	}

	db, err := store.Open(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	if err := db.SaveInstrument(t.Context(), &initial); err != nil {
		t.Fatal(err)
	}
	saved, err := db.GetInstrumentByISIN(t.Context(), isin)
	if err != nil || !reflect.DeepEqual(saved.Composition, c) {
		t.Fatalf("persisted composition: %+v %v", saved.Composition, err)
	}

	// Failed expansion must not overwrite previously saved detail with the short summary.
	saved.Composition.Countries = []portfolio.ExposureWeight{{Name: "France", WeightBPS: 6000}, {Name: "Germany", WeightBPS: 4000}}
	partialTable := countries + sectors + `<script>{"u":"https://untrusted.example/en/etf-profile.html?0-1.0-holdingsSection-countries-loadMore&expand=countries"}</script>`
	fallback := refresh("01/03/2026", partialTable, saved).Composition
	if fallback.AsOf != saved.Composition.AsOf || !reflect.DeepEqual(fallback.Countries, saved.Composition.Countries) {
		t.Fatalf("lost expanded table: %+v", fallback)
	}
	saved.Composition = c

	changedTop := strings.Replace(top, "Example A", "Renamed", 1)
	partial := refresh("01/03/2026", strings.Replace(countries, "France", "Germany", 1)+changedTop, saved)
	next := partial.Composition
	if next.HoldingsAsOf != "2026-03-01" || next.Holdings[0].Name != "Renamed" || next.AsOf != c.AsOf || !reflect.DeepEqual(next.Countries, c.Countries) || !reflect.DeepEqual(next.Sectors, c.Sectors) {
		t.Fatalf("partial country update relabeled the other tables: %+v", next)
	}
	for _, bad := range []string{"", strings.Replace(top, "7.00%", "NaN%", 1), strings.Replace(top, "5,01%", "-0.01%", 1), strings.Replace(top, "12.01%", "15.00%", 1), strings.Replace(top, "US0378331005", "US0378331006", 1), top + top} {
		last := refresh("01/04/2026", countries+sectors+bad, partial).Composition
		if last.AsOf != "2026-04-01" || last.HoldingsAsOf != next.HoldingsAsOf || !reflect.DeepEqual(last.Holdings, next.Holdings) {
			t.Fatalf("invalid top table replaced good data: %+v", last)
		}
	}
	for _, date := range []string{"01/01/2026", "invalid"} {
		if got := refresh(date, countries+sectors+top, partial).Composition; !reflect.DeepEqual(got, next) {
			t.Fatalf("stale refresh: %+v", got)
		}
	}
}
