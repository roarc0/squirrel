package service

import (
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"

	"connectrpc.com/connect"
	"github.com/roarc0/squirrel/backend/internal/config"
	"github.com/roarc0/squirrel/backend/internal/store"
	portv1 "github.com/roarc0/squirrel/proto/gen/go/v1"
	"github.com/roarc0/squirrel/proto/gen/go/v1/portv1connect"
)

func TestSlowChatSubscriberCanReplay(t *testing.T) {
	b := newBroadcaster()
	slow, _, _ := b.Subscribe()
	for range cap(slow) {
		b.Broadcast(&portv1.StreamChatResponse{DeltaText: "x"})
	}
	b.Broadcast(&portv1.StreamChatResponse{Done: true})
	for range cap(slow) {
		<-slow
	}
	select {
	case _, ok := <-slow:
		if ok {
			t.Fatal("expected explicit disconnection")
		}
	default:
		t.Fatal("completion silently lost")
	}
	b.Unsubscribe(slow)
	ch, history, done := b.Subscribe()
	defer b.Unsubscribe(ch)
	if !done || len(history) != cap(slow)+1 || !history[len(history)-1].Done {
		t.Fatal("incomplete replay")
	}
}

func TestModelSearchDeniedAndResumeOnly(t *testing.T) {
	var calls atomic.Int32
	model := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/props" {
			fmt.Fprint(w, "{}")
			return
		}
		body, _ := io.ReadAll(r.Body)
		w.Header().Set("Content-Type", "text/event-stream")
		switch calls.Add(1) {
		case 1:
			for _, name := range []string{"web_search", "lookup_instrument", "list_accounts", "get_profile", "search_instruments", "list_holdings", "includePositions"} {
				if strings.Contains(string(body), name) {
					t.Errorf("advertised %s", name)
				}
			}
			fmt.Fprintln(w, `data: {"choices":[{"delta":{"tool_calls":[{"id":"test","index":0,"function":{"name":"web_search","arguments":"{}"}}]}}]}`)
			fmt.Fprintln(w, `data: {"choices":[{"delta":{"tool_calls":[{"id":"history","index":1,"function":{"name":"list_snapshots","arguments":"{\"include_positions\":true}"}}]}}]}`)
		case 2:
			if !strings.Contains(string(body), "snapshot tool only supports totals") {
				t.Error("model gained access to historical positions")
			}
			if !strings.Contains(string(body), "tool not enabled") {
				t.Error("unadvertised tool executed")
			}
			fmt.Fprintln(w, `data: {"choices":[{"delta":{"content":"finished"}}]}`)
		default:
			fmt.Fprintln(w, `data: {"choices":[{"delta":{"content":"unfinished"}}]}`)
			return
		}
		fmt.Fprintln(w, "data: [DONE]")
	}))
	defer model.Close()
	st, err := store.Open(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer st.Close()
	server := httptest.NewServer(NewWithConfig(t.Context(), st, config.Config{AIEndpoint: model.URL + "/v1", AIModel: "test", BaseCurrency: "EUR"}, ""))
	defer server.Close()
	client := portv1connect.NewSystemServiceClient(http.DefaultClient, server.URL)
	send := func(id string, resume bool) string {
		t.Helper()
		req := &portv1.StreamChatRequest{SessionId: id, ResumeOnly: resume}
		if !resume {
			req.Messages = []*portv1.ChatMessagePayload{{Role: "user", Content: "test"}}
		}
		stream, err := client.StreamChat(t.Context(), connect.NewRequest(req))
		if err != nil {
			return err.Error()
		}
		var result string
		for stream.Receive() {
			result += stream.Msg().DeltaText + stream.Msg().ErrorMessage
		}
		if stream.Err() != nil {
			return stream.Err().Error()
		}
		return result
	}
	if got := send("missing", true); !strings.Contains(got, "not_found") || calls.Load() != 0 {
		t.Fatal(got)
	}
	if got := send("one", false); got != "finished" {
		t.Fatal(got)
	}
	saved, err := st.GetChatSession(t.Context(), "one", "")
	if err != nil || saved == nil || len(saved.Messages) != 2 || saved.Messages[1].Content != "finished" {
		t.Fatalf("saved %v, %v", saved, err)
	}
	if got := send("two", false); !strings.Contains(got, "interrupted") {
		t.Fatal(got)
	}
	if saved, err := st.GetChatSession(t.Context(), "two", ""); err != nil || saved != nil {
		t.Fatal("partial answer persisted")
	}
}
