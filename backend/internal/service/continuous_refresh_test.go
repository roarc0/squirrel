package service

import (
	"context"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"connectrpc.com/connect"
	"github.com/roarc0/squirrel/backend/internal/auth"
	"github.com/roarc0/squirrel/backend/internal/config"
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
	ch := s.refresh.subscribe()
	for user, want := range map[string]connect.Code{"other": connect.CodePermissionDenied, "admin": connect.CodeInternal} {
		ctx := auth.WithUser(t.Context(), auth.User{GoogleID: user})
		_, err := s.SetContinuousRefresh(ctx, connect.NewRequest(&portv1.SetContinuousRefreshRequest{Enabled: true}))
		if connect.CodeOf(err) != want || s.refresh.enabled.Load() || len(ch) != 0 {
			t.Fatalf("failed toggle as %s: err=%v, enabled=%v, ticks=%d", user, err, s.refresh.enabled.Load(), len(ch))
		}
	}
}
