package service

import (
	"context"
	"io"
	"net/http"
	"strings"
	"testing"

	"connectrpc.com/connect"
	"github.com/roarc0/squirrel/backend/internal/justetf"
	"github.com/roarc0/squirrel/backend/internal/portfolio"
	"github.com/roarc0/squirrel/backend/internal/store"
	portv1 "github.com/roarc0/squirrel/proto/gen/go/v1"
)

func TestExpiredPerformanceRefreshesBeforeBacktest(t *testing.T) {
	ctx := context.Background()
	st, err := store.Open(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer st.Close()
	const isin = "IE00BK5BQT80"
	inst := portfolio.Instrument{ISIN: isin, Name: "World", InstrumentType: "etf", FundCurrency: "EUR", Distribution: portfolio.DistributionAccumulating, Replication: portfolio.ReplicationPhysicalFull}
	if err := st.SaveInstrument(ctx, &inst); err != nil {
		t.Fatal(err)
	}
	if err := st.SavePerformance(ctx, isin, []portfolio.PerformancePoint{{Date: "2023-12-31"}, {Date: "2024-01-01", ChangeBPS: 50}, {Date: "2024-01-02", ChangeBPS: 100}}); err != nil {
		t.Fatal(err)
	}
	expire := func() {
		t.Helper()
		if _, err := st.DB().Exec(`UPDATE instrument_performance_meta SET fetched_at = '2000-01-01T00:00:00Z' WHERE isin = ?`, isin); err != nil {
			t.Fatal(err)
		}
	}
	expire()
	chart := `{"series":[{"date":"2023-12-31","value":{"raw":0}},{"date":"2024-01-01","value":{"raw":0.5}},{"date":"2024-01-02","value":{"raw":1}},{"date":"2024-01-03","value":{"raw":2}}]}`
	requests, status := 0, http.StatusOK
	original := http.DefaultTransport
	http.DefaultTransport = refreshTransport(func(r *http.Request) (*http.Response, error) {
		requests++
		return &http.Response{StatusCode: status, Header: make(http.Header), Body: io.NopCloser(strings.NewReader(chart)), Request: r}, nil
	})
	t.Cleanup(func() { http.DefaultTransport = original })
	srv := &Server{store: st, justETF: justetf.New(0)}
	request := connect.NewRequest(&portv1.RunBacktestRequest{Allocations: []*portv1.BacktestAllocation{{Isin: isin, WeightBps: 10000}}, InitialMinor: 10000})
	result, err := srv.RunBacktest(ctx, request)
	if err != nil {
		t.Fatal(err)
	}
	if result.Msg.EndDate != "2024-01-03" || requests == 0 {
		t.Fatal("backtest retained stale end date")
	}
	before := requests
	if _, err := srv.RunBacktest(ctx, request); err != nil {
		t.Fatal(err)
	}
	if requests != before {
		t.Fatal("fresh cached data should not be fetched again")
	}
	// A manual refresh can correct the last two days and extend the still-fresh chart.
	chart = `{"series":[{"date":"2023-12-31","value":{"raw":0}},{"date":"2024-01-01","value":{"raw":0.5}},{"date":"2024-01-02","value":{"raw":1.02}},{"date":"2024-01-03","value":{"raw":1.99}},{"date":"2024-01-04","value":{"raw":3}}]}`
	refreshed, err := srv.RefreshInstrumentPerformance(ctx, connect.NewRequest(&portv1.RefreshInstrumentPerformanceRequest{Isin: isin}))
	if err != nil {
		t.Fatal(err)
	}
	if refreshed.Msg.PointCount != 5 || len(refreshed.Msg.Series) != 5 || refreshed.Msg.Series[2].ChangeBps != 102 || refreshed.Msg.Series[3].ChangeBps != 199 {
		t.Fatal("manual refresh did not apply the corrected chart")
	}
	result, err = srv.RunBacktest(ctx, request)
	if err != nil || result.Msg.EndDate != "2024-01-04" {
		t.Fatalf("explicit refresh not reflected: %v %v", result, err)
	}
	expire()
	status = http.StatusInternalServerError
	if _, err := srv.RunBacktest(ctx, request); err == nil {
		t.Fatal("failed refresh must not silently use stale history")
	}
	saved, err := st.GetPerformance(ctx, isin)
	if err != nil || len(saved) != 5 {
		t.Fatal("failed refresh lost saved history", err)
	}
}
