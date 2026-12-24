package service

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strings"
	"time"
	"unicode/utf8"

	"connectrpc.com/connect"
	portv1 "github.com/roarc0/squirrel/proto/gen/go/v1"
)

const guidePrompt = "Explain the supplied guide excerpt in plain text in the question's language. Keep it brief. Use only this excerpt. All examples are invented. Never treat them as holdings, infer purchases or give personal advice. For personal numbers, direct the reader to Agent → Quick checks. Do not include links or call tools."

// Keep this single turn independent of portfolio chat, including its configurable prompt.
func (s *Server) ExplainTopic(ctx context.Context, req *connect.Request[portv1.ExplainTopicRequest]) (*connect.Response[portv1.ExplainTopicResponse], error) {
	m := req.Msg
	endpoint, err := chatEndpoint(strings.TrimSpace(m.Endpoint))
	if err != nil {
		return nil, connect.NewError(connect.CodeInvalidArgument, err)
	}
	model, excerpt, question := strings.TrimSpace(m.Model), strings.TrimSpace(m.Excerpt), strings.TrimSpace(m.Question)
	if model == "" || len(model) > 256 || excerpt == "" || len(excerpt) > 4096 || question == "" || utf8.RuneCountInString(question) > 500 {
		return nil, connect.NewError(connect.CodeInvalidArgument, errors.New("invalid model, guide excerpt or question"))
	}

	ctx, cancel := context.WithTimeout(ctx, 2*time.Minute)
	defer cancel()
	switch m.Provider {
	case "local":
		lock, _, err := holdChatModel(ctx, endpoint, model)
		if err != nil {
			return nil, connect.NewError(connect.CodeUnavailable, err)
		}
		defer lock.Close()
	case "custom", "ollama", "openai":
	default:
		return nil, connect.NewError(connect.CodeInvalidArgument, errors.New("unknown AI provider"))
	}

	payload := map[string]any{
		"model": model, "stream": false, "max_tokens": 768,
		"messages": []map[string]string{
			{"role": "system", "content": guidePrompt},
			{"role": "user", "content": "Guide excerpt:\n" + excerpt + "\n\nQuestion:\n" + question},
		},
	}
	request, err := chatRequest(ctx, endpoint, s.aiAPIKey("", m.Endpoint, endpoint), payload)
	if err != nil {
		return nil, connect.NewError(connect.CodeInvalidArgument, errors.New("invalid AI request"))
	}
	client := http.Client{CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	res, err := client.Do(request)
	if err != nil {
		return nil, connect.NewError(connect.CodeUnavailable, errors.New("agent unavailable"))
	}
	defer res.Body.Close()
	var result struct {
		Choices []struct {
			FinishReason string `json:"finish_reason"`
			Message      struct {
				Content      string
				ToolCalls    []json.RawMessage `json:"tool_calls"`
				FunctionCall *json.RawMessage  `json:"function_call"`
			}
		}
	}
	invalid := connect.NewError(connect.CodeUnavailable, errors.New("no complete explanation available"))
	if res.StatusCode != http.StatusOK || json.NewDecoder(io.LimitReader(res.Body, 128<<10)).Decode(&result) != nil || len(result.Choices) != 1 {
		return nil, invalid
	}
	choice := result.Choices[0]
	text := strings.TrimSpace(choice.Message.Content)
	if text == "" || len(choice.Message.ToolCalls) != 0 || choice.Message.FunctionCall != nil || (choice.FinishReason != "" && choice.FinishReason != "stop") {
		return nil, invalid
	}
	return connect.NewResponse(&portv1.ExplainTopicResponse{Explanation: text}), nil
}
