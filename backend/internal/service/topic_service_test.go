package service

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"reflect"
	"strings"
	"sync/atomic"
	"testing"

	"connectrpc.com/connect"
	"github.com/roarc0/squirrel/backend/internal/config"
	portv1 "github.com/roarc0/squirrel/proto/gen/go/v1"
	"github.com/roarc0/squirrel/proto/gen/go/v1/portv1connect"
)

func TestExplainTopicIsOneIsolatedTurn(t *testing.T) {
	var calls atomic.Int32
	model := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != "POST" || r.URL.String() != "/v1/chat/completions" || r.Header.Get("Authorization") != "Bearer test-key" || r.Header.Get("Cookie") != "" {
			t.Error("unexpected provider request")
		}
		var payload map[string]any
		want := map[string]any{
			"model": "demo", "max_tokens": float64(768), "stream": false,
			"messages": []any{
				map[string]any{"role": "system", "content": guidePrompt},
				map[string]any{"role": "user", "content": "Guide excerpt:\nPAC example\n\nQuestion:\nHow does it work?"},
			},
		}
		if err := json.NewDecoder(r.Body).Decode(&payload); err != nil || !reflect.DeepEqual(payload, want) {
			t.Error("provider received something other than the reviewed turn")
		}
		switch calls.Add(1) {
		case 1:
			fmt.Fprint(w, `{"choices":[{"finish_reason":"stop","message":{"content":"An example."}}]}`)
		case 2:
			fmt.Fprint(w, `{"choices":[{"message":{"content":"hidden","tool_calls":[{"function":{"name":"list_accounts"}}]}}]}`)
		case 3:
			fmt.Fprint(w, `{"choices":[{"finish_reason":"length","message":{"content":"hidden"}}]}`)
		case 4:
			http.Redirect(w, r, "/other", http.StatusTemporaryRedirect)
		default:
			t.Error("unexpected follow-up request")
		}
	}))
	defer model.Close()
	st := mustOpenStore(t)
	defer st.Close()
	endpoint := model.URL + "/v1"
	server := httptest.NewServer(NewWithConfig(t.Context(), st, config.Config{
		AIEndpoint: endpoint, AIAPIKey: "test-key", AISystemPrompt: "Private profile", BaseCurrency: "EUR",
	}, ""))
	defer server.Close()
	client := portv1connect.NewSystemServiceClient(server.Client(), server.URL)
	m := &portv1.ExplainTopicRequest{Endpoint: endpoint, Provider: "custom", Model: "demo", Excerpt: "PAC example", Question: "How does it work?"}
	req := connect.NewRequest(m)
	req.Header().Set("Cookie", "private=test")
	result, err := client.ExplainTopic(t.Context(), req)
	if err != nil || result.Msg.Explanation != "An example." {
		t.Fatalf("explanation failed: %v", err)
	}
	for range 3 {
		if _, err := client.ExplainTopic(t.Context(), req); connect.CodeOf(err) != connect.CodeUnavailable || strings.Contains(err.Error(), "hidden") {
			t.Error("invalid provider reply was accepted or exposed")
		}
	}
	for _, endpoint := range []string{"", "http://example.org", model.URL + "/v1?secret", model.URL + "/v1#other"} {
		m.Endpoint = endpoint
		if _, err := client.ExplainTopic(t.Context(), req); connect.CodeOf(err) != connect.CodeInvalidArgument {
			t.Error("accepted invalid endpoint")
		}
	}
	m.Endpoint = endpoint
	for _, question := range []string{"  ", strings.Repeat("x", 501)} {
		m.Question = question
		if _, err := client.ExplainTopic(t.Context(), req); connect.CodeOf(err) != connect.CodeInvalidArgument {
			t.Error("accepted invalid question")
		}
	}
	if calls.Load() != 4 {
		t.Fatal("expected exactly one request per valid submission")
	}
}
