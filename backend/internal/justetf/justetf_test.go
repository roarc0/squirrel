package justetf

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/roarc0/squirrel/backend/internal/portfolio"
)

func TestProfileRequestsAreRateLimited(t *testing.T) {
	client := &Client{profileInterval: 30 * time.Millisecond}
	if err := client.waitForProfile(context.Background()); err != nil {
		t.Fatal(err)
	}
	started := time.Now()
	if err := client.waitForProfile(context.Background()); err != nil {
		t.Fatal(err)
	}
	if elapsed := time.Since(started); elapsed < 25*time.Millisecond {
		t.Fatalf("second profile request waited only %s", elapsed)
	}
}

func TestProfileBlockIsRecognized(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusTooManyRequests)
	}))
	defer server.Close()
	client := &Client{baseURL: server.URL, timeout: time.Second}
	_, err := client.Lookup(context.Background(), "IE00BK5BQT80")
	if !errors.Is(err, ErrRateLimited) {
		t.Fatalf("expected rate limit error, got %v", err)
	}
}

func TestLookupByTicker(t *testing.T) {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /en/search.html", func(w http.ResponseWriter, r *http.Request) {
		fmt.Fprint(w, `<script>{"fetchCallbackUrl":"/search-results","etfsParams":"query=VWCE&ls=any"}</script>`)
	})
	mux.HandleFunc("POST /search-results", func(w http.ResponseWriter, r *http.Request) {
		if r.FormValue("etfsParams") != "query=VWCE&ls=any" || r.Header.Get("Wicket-Ajax") != "true" {
			t.Fatalf("unexpected search request: form=%v headers=%v", r.Form, r.Header)
		}
		w.Header().Set("Content-Type", "application/json")
		fmt.Fprint(w, `{"data":[
			{"ticker":"VWCE","isin":"IE00BK5BQT80","name":"Vanguard FTSE All-World UCITS ETF (USD) Accumulating","distributionPolicy":"Accumulating","replicationMethod":"Optimized sampling","domicileCountry":"Ireland","fundCurrency":"USD","ter":"0.14%","fundSize":"48,874","inceptionDate":"23.07.19"},
			{"ticker":"GOLD","isin":"IE00B4ND3602","name":"Physical Gold ETC","distributionPolicy":"Accumulating","replicationMethod":"Physical","domicileCountry":"Ireland","fundCurrency":"USD","ter":"0.12%","fundSize":"1,000","inceptionDate":"23.07.19"}
		]}`)
	})
	mux.HandleFunc("GET /en/etf-profile.html", func(w http.ResponseWriter, r *http.Request) {
		fmt.Fprint(w, profileFixture("IE00BK5BQT80", "Vanguard FTSE All-World UCITS ETF (USD) Accumulating", "VWCE", "Equity, World", "Yes"))
	})
	server := httptest.NewServer(mux)
	defer server.Close()

	client := &Client{baseURL: server.URL, timeout: time.Second}
	etf, err := client.Lookup(context.Background(), "vwce")
	if err != nil {
		t.Fatal(err)
	}
	if etf.ISIN != "IE00BK5BQT80" || etf.Ticker != "VWCE" || etf.Provider != "Vanguard" || etf.IndexName != "FTSE All-World" || etf.InvestmentFocus != "Equity, World" || etf.AssetClass != "equity" || etf.Strategy != "broad" || etf.DataStatus != portfolio.InstrumentStatusEnriched || etf.RefreshedAt == "" || etf.CurrencyHedged || etf.Distribution != portfolio.DistributionAccumulating || etf.Replication != portfolio.ReplicationSampling || etf.Domicile != "IE" || etf.FundCurrency != "USD" || etf.TERBPS != 14 || etf.FundSizeMillion != 48_874 || etf.InceptionDate != "2019-07-23" || !etf.UCITS {
		t.Fatalf("unexpected ETF: %+v", etf)
	}
	results, err := client.Search(context.Background(), "world")
	if err != nil {
		t.Fatal(err)
	}
	if len(results) != 2 || results[0].ISIN != "IE00BK5BQT80" || !results[0].UCITS || results[1].UCITS {
		t.Fatalf("unexpected search results: %+v", results)
	}
}

func TestLookupAllowsNonUCITSProducts(t *testing.T) {
	for _, tc := range []struct{ name, isin, kind, focus, asset string }{
		{"Invesco Physical Gold ETC", "IE00B579F325", portfolio.InstrumentTypeETC, "Commodities, Gold", "commodity"},
		{"Bitcoin ETN", "IE00B579F325", portfolio.InstrumentTypeETN, "Cryptocurrency", "crypto"},
		{"21shares Aave ETP", "CH1135202120", portfolio.InstrumentTypeETP, "Cryptocurrency", "crypto"},
	} {
		t.Run(tc.kind, func(t *testing.T) {
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
				fmt.Fprint(w, profileFixture(tc.isin, tc.name, "TEST", tc.focus, "No"))
			}))
			defer server.Close()
			client := &Client{baseURL: server.URL, timeout: time.Second}
			inst, err := client.Lookup(context.Background(), tc.isin)
			if err != nil {
				t.Fatal(err)
			}
			if inst.UCITS || inst.InstrumentType != tc.kind || inst.AssetClass != tc.asset || inst.Name != tc.name {
				t.Fatalf("incorrect non-UCITS classification: %+v", inst)
			}
		})
	}
}

func TestSearchRejectsCrossOriginCallback(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		fmt.Fprint(w, `<script>{"fetchCallbackUrl":"https://evil.example/collect","etfsParams":"query=test"}</script>`)
	}))
	defer server.Close()
	client := &Client{baseURL: server.URL, timeout: time.Second}
	if _, err := client.Search(context.Background(), "test"); err == nil {
		t.Fatal("cross-origin callback accepted")
	}
}

func profileFixture(isin, name, ticker, focus, ucits string) string {
	provider, index := "Invesco", "LBMA Gold Price"
	if ticker == "VWCE" {
		provider, index = "Vanguard", "FTSE All-World"
	}
	return fmt.Sprintf(`<html><body>
		<h1 data-testid="etf-profile-header_etf-name">%s</h1>
		<span data-testid="etf-profile-header_isin-value">%s</span>
		<span data-testid="etf-profile-header_identifier-value-ticker">%s</span>
		<div data-testid="etf-profile-header_fund-size-value-wrapper"><span>EUR 48,874 m</span></div>
		<div data-testid="tl_etf-basics_value_index-name">%s</div>
		<div data-testid="tl_etf-basics_value_investment-focus">%s</div>
		<div data-testid="tl_etf-basics_value_currency-hedge">Currency unhedged</div>
		<div data-testid="tl_etf-basics_value_ter">0.14%% p.a.</div>
		<span data-testid="tl_etf-basics_value_replication">Physical</span>
		<span data-testid="tl_etf-basics_value_replication-method">Optimized sampling</span>
		<div data-testid="tl_etf-basics_value_fund-currency">USD</div>
		<div data-testid="tl_etf-basics_value_launch-date">23 July 2019</div>
		<div data-testid="tl_etf-basics_value_distribution-policy">Accumulating</div>
		<div data-testid="tl_etf-basics_value_domicile-country">Ireland</div>
		<div data-testid="tl_etf-basics_value_fund-provider">%s</div>
		<table><tr><td>UCITS compliance</td><td>%s</td></tr></table>
	</body></html>`, name, isin, ticker, index, focus, provider, ucits)
}

func TestCatalogIncludesETCsAndNonUCITS(t *testing.T) {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /en/search.html", func(w http.ResponseWriter, r *http.Request) {
		fmt.Fprint(w, `<script>var etfsParams = 'search=ETFS&query='; var fetchCallbackUrl = '/catalog-results';</script>`)
	})
	mux.HandleFunc("POST /catalog-results", func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Wicket-Ajax-BaseURL") != "en/search.html?search=ETFS" {
			t.Fatalf("unexpected base URL: %s", r.Header.Get("Wicket-Ajax-BaseURL"))
		}
		fmt.Fprint(w, `{"recordsFiltered":3,"data":[
			{"ticker":"VWCE","isin":"IE00BK5BQT80","name":"Vanguard FTSE All-World UCITS ETF (USD) Accumulating","distributionPolicy":"Accumulating","replicationMethod":"Optimized sampling","domicileCountry":"Ireland","fundCurrency":"USD Hedged","ter":"0.22%","fundSize":"12,000","inceptionDate":"23.07.19"},
			{"ticker":"SGLD","isin":"IE00B579F325","name":"Invesco Physical Gold ETC","distributionPolicy":"Accumulating","replicationMethod":"Physical","domicileCountry":"Ireland","fundCurrency":"USD","ter":"0.12%","fundSize":"1,000","inceptionDate":"23.07.19"},
			{"ticker":"ANON","isin":"LU0378449770","name":"Some New Fund","distributionPolicy":"","replicationMethod":"","domicileCountry":"Ireland","fundCurrency":"EUR","ter":"","fundSize":"","inceptionDate":""}
		]}`)
	})
	server := httptest.NewServer(mux)
	defer server.Close()

	client := &Client{baseURL: server.URL, timeout: time.Second}
	instruments, total, received, err := client.Catalog(context.Background(), 10)
	if err != nil {
		t.Fatal(err)
	}
	if received != 3 || total != 3 || len(instruments) != 3 {
		t.Fatalf("unexpected catalog: total=%d len=%d", total, len(instruments))
	}
	etf, etc, incomplete := instruments[0], instruments[1], instruments[2]
	if !etf.UCITS || etf.FundCurrency != "USD" || !etf.CurrencyHedged || etf.DataStatus != portfolio.InstrumentStatusCatalog {
		t.Fatalf("unexpected ETF: %+v", etf)
	}
	if etc.InstrumentType != portfolio.InstrumentTypeETC || etc.UCITS {
		t.Fatalf("unexpected ETC: %+v", etc)
	}
	if incomplete.TERBPS != 0 || incomplete.FundSizeMillion != 0 || incomplete.InceptionDate != "" {
		t.Fatalf("incomplete instrument should use zero values: %+v", incomplete)
	}
}

func TestLookupWithMissingFundSizeAndTER(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		fmt.Fprint(w, `<html><body>
			<h1 data-testid="etf-profile-header_etf-name">Dimensional US Core Equity Market UCITS ETF USD (Acc)</h1>
			<span data-testid="etf-profile-header_isin-value">IE000XKK4AV2</span>
			<span data-testid="etf-profile-header_identifier-value-ticker">-</span>
			<div data-testid="etf-profile-header_fund-size-value-wrapper"><span>-</span></div>
			<div data-testid="tl_etf-basics_value_index-name">Active</div>
			<div data-testid="tl_etf-basics_value_investment-focus">Equity, North America</div>
			<div data-testid="tl_etf-basics_value_currency-hedge">Currency unhedged</div>
			<div data-testid="tl_etf-basics_value_ter">-</div>
			<span data-testid="tl_etf-basics_value_replication">Physical</span>
			<span data-testid="tl_etf-basics_value_replication-method">Full replication</span>
			<div data-testid="tl_etf-basics_value_fund-currency">-</div>
			<div data-testid="tl_etf-basics_value_launch-date">-</div>
			<div data-testid="tl_etf-basics_value_distribution-policy">-</div>
			<div data-testid="tl_etf-basics_value_domicile-country">Ireland</div>
			<div data-testid="tl_etf-basics_value_fund-provider">Dimensional</div>
			<table><tr><td>UCITS compliance</td><td>Yes</td></tr></table>
		</body></html>`)
	}))
	defer server.Close()

	client := &Client{baseURL: server.URL, timeout: time.Second}
	etf, err := client.Lookup(context.Background(), "IE000XKK4AV2")
	if err != nil {
		t.Fatalf("expected successful lookup with missing metrics, got: %v", err)
	}
	if etf.ISIN != "IE000XKK4AV2" {
		t.Fatalf("expected ISIN IE000XKK4AV2, got %s", etf.ISIN)
	}
	if etf.FundSizeMillion != 0 {
		t.Fatalf("expected fund size 0, got %d", etf.FundSizeMillion)
	}
	if etf.TERBPS != 0 {
		t.Fatalf("expected TER 0, got %d", etf.TERBPS)
	}
	if etf.FundCurrency != "USD" {
		t.Fatalf("expected currency USD (inferred from name), got %s", etf.FundCurrency)
	}
	if etf.Distribution != portfolio.DistributionAccumulating {
		t.Fatalf("expected accumulating (inferred from Acc), got %s", etf.Distribution)
	}
}

func TestShortAndRepeatedCatalogPagesAndAmbiguousTicker(t *testing.T) {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /en/search.html", func(w http.ResponseWriter, r *http.Request) {
		fmt.Fprint(w, `<script>{"fetchCallbackUrl":"/results","etfsParams":"query=test"}</script>`)
	})
	mux.HandleFunc("POST /results", func(w http.ResponseWriter, r *http.Request) {
		a := `{"ticker":"TEST","isin":"IE00BK5BQT80","name":"First","fundCurrency":"EUR"}`
		b := `{"ticker":"TEST","isin":"IE00B579F325","name":"Second","fundCurrency":"EUR"}`
		if r.FormValue("length") == "10" {
			fmt.Fprintf(w, `{"recordsFiltered":2,"data":[%s,%s]}`, a, b)
			return
		}
		if r.FormValue("start") != "0" {
			a = b
		}
		fmt.Fprintf(w, `{"recordsFiltered":20,"data":[%s]}`, a)
	})
	server := httptest.NewServer(mux)
	defer server.Close()
	client := &Client{baseURL: server.URL, timeout: time.Second}
	rows, available, received, err := client.Catalog(t.Context(), 20)
	if err != nil || available != 20 || received != 2 || len(rows) != 2 {
		t.Fatalf("catalog: %v %d %d %v", rows, available, received, err)
	}
	if _, err := client.ResolveISIN(t.Context(), "test"); !errors.Is(err, ErrInvalidQuery) {
		t.Fatalf("ambiguous ticker: %v", err)
	}
}

func TestPartialProfilePreservesKnownMetadata(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		fmt.Fprint(w, `<h1 data-testid="etf-profile-header_etf-name">Example</h1><span data-testid="tl_etf-basics_value_ter">0.00%</span>`)
	}))
	defer server.Close()
	client := &Client{baseURL: server.URL, timeout: time.Second}
	previous := portfolio.Instrument{ISIN: "IE00BK5BQT80", TERBPS: 12, Distribution: "distributing", Replication: "synthetic", FundCurrency: "EUR", IndexName: "Example Index"}
	next, err := client.RefreshProfile(t.Context(), previous.ISIN, previous)
	if err != nil || next.Distribution != previous.Distribution || next.Replication != previous.Replication || next.IndexName != previous.IndexName || next.TERBPS != 0 {
		t.Fatalf("partial refresh: %+v %v", next, err)
	}
}

func TestCatalogHedgeStatus(t *testing.T) {
	client := &Client{}
	for label, hedged := range map[string]bool{"USD Hedged": true, "USD (Hedged)": true, "USD Unhedged": false, "USD": false} {
		rows := client.catalogInstruments([]searchRow{{ISIN: "IE00BK5BQT80", Name: "Example", FundCurrency: label}})
		if len(rows) != 1 || rows[0].FundCurrency != "USD" || rows[0].CurrencyHedged != hedged {
			t.Errorf("%s: %+v", label, rows)
		}
	}
}

func TestRefreshCurrencyMetadata(t *testing.T) {
	for _, tc := range []struct {
		currency, hedge string
		wantCode        string
		wantHedged      bool
	}{
		{"N/A", "-", "EUR", true},
		{"Unknown", "N/A", "EUR", true},
		{"USD", "Currency unhedged", "USD", false},
	} {
		t.Run(tc.currency, func(t *testing.T) {
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				fmt.Fprintf(w, `<h1 data-testid="etf-profile-header_etf-name">Example</h1>
					<div data-testid="tl_etf-basics_value_fund-currency">%s</div>
					<div data-testid="tl_etf-basics_value_currency-hedge">%s</div>`, tc.currency, tc.hedge)
			}))
			defer server.Close()
			client := &Client{baseURL: server.URL, timeout: time.Second}
			previous := portfolio.Instrument{ISIN: "IE00BK5BQT80", FundCurrency: "EUR", CurrencyHedged: true}
			next, err := client.RefreshProfile(t.Context(), previous.ISIN, previous)
			if err != nil || next.FundCurrency != tc.wantCode || next.CurrencyHedged != tc.wantHedged {
				t.Fatalf("got currency=%q hedged=%t err=%v", next.FundCurrency, next.CurrencyHedged, err)
			}
		})
	}
}
