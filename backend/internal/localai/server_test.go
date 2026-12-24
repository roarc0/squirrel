package localai

import (
	"encoding/json"
	"fmt"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/roarc0/squirrel/backend/internal/config"
)

func TestManagedModelSettings(t *testing.T) {
	t.Chdir(t.TempDir())
	cfg, err := config.Load("")
	if err != nil {
		t.Fatal(err)
	}
	s, err := FromConfig(cfg)
	if err != nil || cfg.AIEnabled || s.Model != config.LocalModel || s.Endpoint() != config.LocalEndpoint || s.Context != config.LocalContext || s.Filename != config.DefaultLocalModel().Filename {
		t.Fatalf("unexpected defaults: %+v, %v", s, err)
	}
	if err := os.WriteFile("test.yaml", []byte("ai_enabled: true\nai_model: qwen3-8b\nai_context_size: 8192\nai_endpoint: http://localhost:17342/v1\n"), 0600); err != nil {
		t.Fatal(err)
	}
	cfg, err = config.Load("test.yaml")
	if err != nil {
		t.Fatal(err)
	}
	s, err = FromConfig(cfg)
	if err != nil || !cfg.AIEnabled || s.Port != 17342 || s.Context != 8192 || s.Filename != "Qwen_Qwen3-8B-Q4_K_M.gguf" {
		t.Fatalf("wrong YAML settings: %+v, %v", s, err)
	}
	for _, endpoint := range []string{"http://example.invalid:8000/v1", "http://localhost:8000/bad", "http://127.0.0.1:8000/v1?query"} {
		cfg.AIEndpoint = endpoint
		if _, err := FromConfig(cfg); err == nil {
			t.Fatal("unsafe managed endpoint accepted")
		}
	}
}

func TestReadyRequiresExpectedModelAndContext(t *testing.T) {
	t.Chdir(t.TempDir())
	s := Server{Model: "test", Filename: "test.gguf", Context: 8192}
	file := s.path()
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		fmt.Fprintf(w, `{"model_path":%q,"model_alias":"test","default_generation_settings":{"n_ctx":8192}}`, file)
	}))
	defer srv.Close()
	s.Port = srv.Listener.Addr().(*net.TCPAddr).Port
	if !s.ready(t.Context()) {
		t.Fatal("matching server not ready")
	}
	for _, other := range []Server{
		{Model: "other", Filename: s.Filename, Context: s.Context, Port: s.Port},
		{Model: s.Model, Filename: "other.gguf", Context: s.Context, Port: s.Port},
		{Model: s.Model, Filename: s.Filename, Context: 4096, Port: s.Port},
	} {
		if other.ready(t.Context()) {
			t.Fatal("accepted different server")
		}
	}
	if err := s.Apply(t.Context(), "start"); err == nil || !strings.Contains(err.Error(), "port unavailable") {
		t.Fatalf("unmanaged listener: %v", err)
	}
	if !s.ready(t.Context()) {
		t.Fatal("interfered with existing listener")
	}
}

func TestStalePIDAndFailedLaunch(t *testing.T) {
	t.Chdir(t.TempDir())
	s := Server{Model: "test", Filename: "test.gguf", Context: 8192, Port: 12345}
	if err := os.MkdirAll(dir, 0700); err != nil {
		t.Fatal(err)
	}
	b, _ := json.Marshal(process{s, os.Getpid()})
	if err := os.WriteFile(stateFile, b, 0600); err != nil {
		t.Fatal(err)
	}
	if _, ready := Status(t.Context()); ready {
		t.Fatal("stale PID is not ready")
	}
	if err := s.Apply(t.Context(), "stop"); err != nil {
		t.Fatal(err)
	}
	bin := t.TempDir()
	t.Setenv("PATH", bin+":"+os.Getenv("PATH"))
	if err := os.WriteFile(filepath.Join(bin, "llama-server"), []byte("#!/bin/sh\nexit 42\n"), 0700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(s.path(), []byte("GGUF"), 0600); err != nil {
		t.Fatal(err)
	}
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	s.Port = ln.Addr().(*net.TCPAddr).Port
	ln.Close()
	if err := s.Apply(t.Context(), "start"); err == nil || !strings.Contains(err.Error(), "exit status 42") {
		t.Fatalf("launch error: %v", err)
	}
	if _, err := os.Stat(stateFile); !os.IsNotExist(err) {
		t.Fatal("failed launch left a PID")
	}
}

func TestLlamaServerContext(t *testing.T) {
	for _, tc := range []struct {
		status int
		body   string
		want   int
	}{
		{200, `{"default_generation_settings":{"n_ctx":32768}}`, 32768},
		{200, `{"n_ctx":8192}`, 8192},
		{503, `{"n_ctx":8192}`, 0},
	} {
		srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if r.URL.Path != "/props" {
				t.Errorf("wrong path %s", r.URL.Path)
			}
			w.WriteHeader(tc.status)
			fmt.Fprint(w, tc.body)
		}))
		got := Probe(t.Context(), srv.URL+"/v1").Context
		srv.Close()
		if got != tc.want {
			t.Errorf("context = %d, want %d", got, tc.want)
		}
	}
}

// Run the test binary as a tiny stand-in for llama-server, including its process identity.
func TestMain(m *testing.M) {
	if len(os.Args) > 1 && os.Args[0] == "llama-server" && os.Args[1] == "-m" {
		if os.Args[12] == "broken" {
			os.Exit(42)
		}
		http.ListenAndServe("127.0.0.1:"+os.Args[4], http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			fmt.Fprintf(w, `{"model_path":%q,"model_alias":%q,"n_ctx":%s}`, os.Args[2], os.Args[12], os.Args[8])
		}))
		os.Exit(1)
	}
	os.Exit(m.Run())
}

func TestFailedSwitchRestoresReadyModel(t *testing.T) {
	bin, err := os.Executable()
	if err != nil {
		t.Fatal(err)
	}
	root := t.TempDir()
	t.Chdir(root)
	t.Setenv("PATH", root+":"+os.Getenv("PATH"))
	if err := os.Symlink(bin, "llama-server"); err != nil {
		t.Fatal(err)
	}
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	s := Server{"working", "working.gguf", ln.Addr().(*net.TCPAddr).Port, 8192}
	ln.Close()
	if err := os.MkdirAll(dir, 0700); err != nil {
		t.Fatal(err)
	}
	broken := Server{"broken", "broken.gguf", s.Port, 4096}
	for _, model := range []Server{s, broken} {
		if err := os.WriteFile(model.path(), []byte("GGUF"), 0600); err != nil {
			t.Fatal(err)
		}
	}
	defer s.Apply(t.Context(), "stop")
	if err := s.Apply(t.Context(), "reload"); err != nil {
		t.Fatal(err)
	}
	chat, err := HoldModel()
	if err != nil {
		t.Fatal(err)
	}
	before := current()
	err = broken.Apply(t.Context(), "reload")
	chat.Close()
	if err == nil || current() != before {
		t.Fatal("switch interrupted a chat")
	}
	if err := broken.Apply(t.Context(), "reload"); err == nil || !strings.Contains(err.Error(), "Restored working") {
		t.Fatalf("expected rollback: %v", err)
	}
	if got, ready := Status(t.Context()); !ready || got != s {
		t.Fatalf("lost working server: %+v", got)
	}
}

func TestRetryKeepsDownloadedBytes(t *testing.T) {
	root := t.TempDir()
	t.Chdir(root)
	t.Setenv("PATH", root+":"+os.Getenv("PATH"))
	if err := os.MkdirAll(dir, 0700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile("curl", []byte(`#!/bin/sh
while [ "$1" != "--output" ]; do shift; done
if [ -s "$2" ]; then
  echo resumed > result
  exit 0
fi
printf GGUF > "$2"
exit 18
`), 0700); err != nil {
		t.Fatal(err)
	}
	s := Server{Filename: config.DefaultLocalModel().Filename}
	if err := s.setup(t.Context()); err == nil || !strings.Contains(err.Error(), "SHA-256") {
		t.Fatalf("expected checksum failure after resume, got %v", err)
	}
	if _, err := os.Stat("result"); err != nil {
		t.Fatal("partial download not resumed")
	}
}
