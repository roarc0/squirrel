package service

import (
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"testing/synctest"
	"time"

	"connectrpc.com/connect"
	"github.com/roarc0/squirrel/backend/internal/auth"
	"github.com/roarc0/squirrel/backend/internal/config"
	"github.com/roarc0/squirrel/backend/internal/portfolio"
	"github.com/roarc0/squirrel/backend/internal/store"
	portv1 "github.com/roarc0/squirrel/proto/gen/go/v1"
	"github.com/roarc0/squirrel/proto/gen/go/v1/portv1connect"
)

func TestContinuousRefreshSurvivesRestart(t *testing.T) {
	path := filepath.Join(t.TempDir(), "config.yaml")
	if err := os.WriteFile(path, []byte("# keep me\nbase_currency: USD\n"), 0600); err != nil {
		t.Fatal(err)
	}
	st, err := store.Open(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer st.Close()
	restart := func(want bool) {
		t.Helper()
		cfg, err := config.Load(path)
		if err != nil || cfg.BaseCurrency != "USD" {
			t.Fatalf("reload settings: %v", err)
		}
		ctx, cancel := context.WithTimeout(t.Context(), 5*time.Second)
		defer cancel()
		server := httptest.NewServer(NewWithConfig(ctx, st, cfg, path))
		defer server.Close()
		client := portv1connect.NewInstrumentServiceClient(server.Client(), server.URL)
		stream, err := client.WatchContinuousRefresh(ctx, connect.NewRequest(&portv1.WatchContinuousRefreshRequest{}))
		if err != nil {
			t.Fatal(err)
		}
		defer stream.Close()
		if !stream.Receive() || stream.Msg().Enabled != want {
			t.Fatalf("first tick after startup = %v, want enabled=%v, err=%v", stream.Msg(), want, stream.Err())
		}
		if _, err := client.SetContinuousRefresh(ctx, connect.NewRequest(&portv1.SetContinuousRefreshRequest{Enabled: !want})); err != nil {
			t.Fatal(err)
		}
		if !stream.Receive() || stream.Msg().Enabled == want {
			t.Fatalf("toggle not broadcast: %v", stream.Err())
		}
	}
	restart(false)
	restart(true)
	restart(false)
	data, err := os.ReadFile(path)
	if err != nil || !strings.Contains(string(data), "# keep me") {
		t.Fatal("lost config comment")
	}
}

func TestContinuousRefreshRejectsUnsavedChanges(t *testing.T) {
	s := &Server{configPath: filepath.Join(t.TempDir(), "missing", "config.yaml"), refresh: newRefreshState()}
	s.config.Auth = config.AuthConfig{SessionSecret: "test", AdminGoogleID: "admin"}
	ch := s.refresh.subscribe(0)
	<-ch
	for user, want := range map[string]connect.Code{"other": connect.CodePermissionDenied, "admin": connect.CodeInternal} {
		ctx := auth.WithUser(t.Context(), auth.User{GoogleID: user})
		_, err := s.SetContinuousRefresh(ctx, connect.NewRequest(&portv1.SetContinuousRefreshRequest{Enabled: true}))
		if connect.CodeOf(err) != want || s.refresh.enabled.Load() || len(ch) != 0 {
			t.Fatalf("failed toggle as %s: err=%v, enabled=%v, ticks=%d", user, err, s.refresh.enabled.Load(), len(ch))
		}
	}
}

func TestContinuousRefreshRunsWithoutBrowser(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		st, err := store.Open(":memory:")
		if err != nil {
			t.Fatal(err)
		}
		defer st.Close()
		inst := portfolio.Instrument{ISIN: "IE00BK5BQT80", Name: "Demo", InstrumentType: "etf", DataStatus: "catalog", FundCurrency: "EUR", Distribution: "accumulating", Replication: "physical_full"}
		if err := st.SaveInstrument(t.Context(), &inst); err != nil {
			t.Fatal(err)
		}
		original := http.DefaultTransport
		defer func() { http.DefaultTransport = original }()
		http.DefaultTransport = refreshTransport(func(r *http.Request) (*http.Response, error) {
			body := `<h1 data-testid="etf-profile-header_etf-name">Demo ETF</h1>`
			return &http.Response{StatusCode: http.StatusOK, Header: make(http.Header), Body: io.NopCloser(strings.NewReader(body)), Request: r}, nil
		})
		ctx, cancel := context.WithCancel(t.Context())
		defer cancel()
		NewWithConfig(ctx, st, config.Config{ContinuousRefresh: true}, "")
		time.Sleep(refreshInterval)
		synctest.Wait()
		saved, err := st.GetInstrumentByISIN(ctx, inst.ISIN)
		if err != nil || saved.DataStatus != "enriched" || saved.Name != "Demo ETF" {
			t.Fatalf("background refresh did not save profile: %v, %q, %q", err, saved.DataStatus, saved.Name)
		}
	})
}

func TestSlowRefreshSubscriberSeesPause(t *testing.T) {
	rs := newRefreshState()
	rs.enabled.Store(true)
	ch := rs.subscribe(0)
	<-ch
	for range cap(ch) {
		rs.broadcast(&portv1.RefreshTick{Phase: "refreshing"})
	}
	rs.enabled.Store(false)
	rs.broadcast(&portv1.RefreshTick{Phase: "idle"})
	var last *portv1.RefreshTick
	for len(ch) > 0 {
		last = <-ch
	}
	if last == nil || last.Enabled || last.Phase != "idle" {
		t.Fatalf("slow tab missed pause: %v", last)
	}
}

func TestReloadDuringContinuousRefresh(t *testing.T) {
	rs := newRefreshState()
	rs.enabled.Store(true)
	tick := &portv1.RefreshTick{Phase: "refreshing", Ticker: "DEMO"}
	rs.broadcast(tick)
	tick.Phase = "waiting"
	initial := <-rs.subscribe(3)
	if !initial.Enabled || initial.Phase != "refreshing" || initial.Ticker != "DEMO" || initial.RefreshedToday != 3 {
		t.Fatalf("reloaded tab lost active ETF: %v", initial)
	}
}
