// Package localai manages one loopback llama-server per checkout.
package localai

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"syscall"
	"time"

	"github.com/roarc0/squirrel/backend/internal/config"
)

const dir = "data/models"
const stateFile = dir + "/llama-server.json"

type Server struct {
	Model    string
	Filename string
	Port     int
	Context  int
}

func FromConfig(cfg config.Config) (Server, error) {
	if cfg.AIProvider != "local" {
		return Server{}, errors.New("set ai_provider to local to manage llama-server")
	}
	u, err := url.Parse(strings.TrimRight(cfg.AIEndpoint, "/"))
	if err != nil || u.Scheme != "http" || (u.Hostname() != "127.0.0.1" && u.Hostname() != "localhost") || u.Path != "/v1" || u.User != nil || u.RawQuery != "" || u.Fragment != "" {
		return Server{}, errors.New("managed AI requires http://127.0.0.1:<port>/v1")
	}
	port, _ := strconv.Atoi(u.Port())
	for _, m := range cfg.AIModels {
		if m.ID == cfg.AIModel {
			return Server{m.ID, m.Filename, port, cfg.AIContextSize}, nil
		}
	}
	return Server{cfg.AIModel, cfg.AIModel + ".gguf", port, cfg.AIContextSize}, nil
}

func (s Server) Endpoint() string { return fmt.Sprintf("http://127.0.0.1:%d/v1", s.Port) }

type Properties struct {
	Model    string `json:"model_alias"`
	Path     string `json:"model_path"`
	Context  int    `json:"n_ctx"`
	Defaults struct {
		Context int `json:"n_ctx"`
	} `json:"default_generation_settings"`
}

func Probe(ctx context.Context, endpoint string) Properties {
	ctx, cancel := context.WithTimeout(ctx, 2*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, strings.TrimSuffix(strings.TrimRight(endpoint, "/"), "/v1")+"/props", nil)
	if err != nil {
		return Properties{}
	}
	client := http.Client{CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	res, err := client.Do(req)
	if err != nil {
		return Properties{}
	}
	defer res.Body.Close()
	var p Properties
	if res.StatusCode != 200 || json.NewDecoder(io.LimitReader(res.Body, 1<<20)).Decode(&p) != nil {
		return Properties{}
	}
	if p.Defaults.Context > 0 {
		p.Context = p.Defaults.Context
	}
	return p
}

func (s Server) path() string {
	path, _ := filepath.Abs(filepath.Join(dir, s.Filename))
	return path
}

func (s Server) args() []string {
	return []string{"-m", s.path(), "--port", strconv.Itoa(s.Port), "--host", "127.0.0.1",
		"-c", strconv.Itoa(s.Context), "--parallel", "1", "--alias", s.Model,
		"--jinja", "--flash-attn", "auto", "--reasoning", "off", "--no-webui", "--cors-origins", "localhost", "--log-disable"}
}

type process struct {
	Server
	PID int
}

// Match the absolute model path and launch arguments before signalling a possibly recycled PID.
func (p process) alive() bool {
	if p.PID <= 1 {
		return false
	}
	out, err := exec.Command("ps", "-ww", "-p", strconv.Itoa(p.PID), "-o", "command=").Output()
	return err == nil && strings.TrimSpace(string(out)) == "llama-server "+strings.Join(p.args(), " ")
}

func current() process {
	var p process
	b, err := os.ReadFile(stateFile)
	if err != nil || json.Unmarshal(b, &p) != nil || !p.alive() {
		return process{}
	}
	return p
}

func (s Server) ready(ctx context.Context) bool {
	props := Probe(ctx, s.Endpoint())
	return props.Context == s.Context && props.Model == s.Model && props.Path == s.path()
}

// HoldModel keeps a chat on one model across all its tool calls, including CLI reloads.
func HoldModel() (*os.File, error) {
	lock, err := os.Open(dir + "/llama-server.lock")
	if err != nil {
		return nil, err
	}
	if err := syscall.Flock(int(lock.Fd()), syscall.LOCK_SH|syscall.LOCK_NB); err != nil {
		lock.Close()
		return nil, err
	}
	return lock, nil
}

// Preparing reports an active download or reload without sending a chat request.
func Preparing() bool {
	lock, err := HoldModel()
	if err == nil {
		lock.Close()
	}
	return errors.Is(err, syscall.EWOULDBLOCK)
}

func Status(ctx context.Context) (Server, bool) {
	p := current()
	return p.Server, p.PID > 0 && p.ready(ctx)
}

func (p process) stop() error {
	if p.alive() {
		if err := syscall.Kill(p.PID, syscall.SIGTERM); err != nil {
			return err
		}
		for range 100 {
			if !p.alive() {
				break
			}
			time.Sleep(100 * time.Millisecond)
		}
		if p.alive() {
			return errors.New("llama-server did not stop within 10 seconds")
		}
	}
	if err := os.Remove(stateFile); err != nil && !errors.Is(err, os.ErrNotExist) {
		return err
	}
	return nil
}

// Apply serializes Air, the CLI and the restart RPC across processes.
func (s Server) Apply(ctx context.Context, action string) error {
	if err := os.MkdirAll(dir, 0700); err != nil {
		return err
	}
	if err := os.Chmod(dir, 0700); err != nil {
		return err
	}
	lock, err := os.OpenFile(dir+"/llama-server.lock", os.O_CREATE|os.O_RDWR, 0600)
	if err != nil {
		return err
	}
	defer lock.Close()
	for {
		err := syscall.Flock(int(lock.Fd()), syscall.LOCK_EX|syscall.LOCK_NB)
		if err == nil {
			break
		}
		if !errors.Is(err, syscall.EWOULDBLOCK) {
			return err
		}
		if action != "start" {
			return errors.New("a chat or local AI operation is in progress, retry when it finishes")
		}
		select {
		case <-ctx.Done():
			return ctx.Err()
		case <-time.After(time.Second):
		}
	}
	p := current()
	if action == "stop" {
		return p.stop()
	}
	if !ValidModelFilename(s.Filename) || s.Port < 1 || s.Port > 65535 || s.Context < 1 || s.Context > 1<<20 || s.Model == "" || strings.ContainsAny(s.Model, ",\r\n") {
		return errors.New("invalid local model, port or context size")
	}
	if action != "start" && action != "reload" && action != "setup" {
		return errors.New("unknown local AI action")
	}
	if action != "setup" && p.PID > 0 && p.Server == s && s.ready(ctx) {
		return nil
	}
	if action != "setup" && p.Port != s.Port {
		ln, err := net.Listen("tcp", fmt.Sprintf("127.0.0.1:%d", s.Port))
		if err != nil {
			return fmt.Errorf("local AI port unavailable, check ai_endpoint: %w", err)
		}
		ln.Close()
	}
	if _, err := exec.LookPath("llama-server"); err != nil {
		return errors.New("llama-server missing, run just ai-setup")
	}
	if action == "setup" {
		return s.setup(ctx)
	}
	if action == "start" {
		if err := s.setup(ctx); err != nil {
			return err
		}
	}

	file, err := os.Open(s.path())
	if err != nil {
		return fmt.Errorf("missing %s, download the model first", s.Filename)
	}
	var magic [4]byte
	_, err = io.ReadFull(file, magic[:])
	file.Close()
	if err != nil || string(magic[:]) != "GGUF" {
		return fmt.Errorf("invalid GGUF file %s", s.Filename)
	}
	restore := p.PID > 0 && p.Server != s && p.ready(ctx)
	if err := ctx.Err(); err != nil {
		return err
	}
	if err := p.stop(); err != nil {
		return err
	}
	err = s.launch(ctx)
	if err == nil || !restore {
		return err
	}
	// A disconnected client must not cancel recovery of a previously healthy server.
	if recovery := p.Server.launch(context.WithoutCancel(ctx)); recovery != nil {
		return fmt.Errorf("%w. Could not restore %s: %v", err, p.Model, recovery)
	}
	return fmt.Errorf("%w. Restored %s", err, p.Model)
}

func (s Server) launch(ctx context.Context) error {
	cmd := exec.Command("llama-server", s.args()...)
	cmd.SysProcAttr = &syscall.SysProcAttr{Setsid: true}
	if err := cmd.Start(); err != nil {
		return err
	}
	done := make(chan error, 1)
	go func() { done <- cmd.Wait() }()
	p := process{s, cmd.Process.Pid}
	state, _ := json.Marshal(p)
	if err := os.WriteFile(stateFile, state, 0600); err != nil {
		cmd.Process.Kill()
		<-done
		os.Remove(stateFile)
		return err
	}
	ctx, cancel := context.WithTimeout(ctx, 2*time.Minute)
	defer cancel()
	for {
		select {
		case err := <-done:
			os.Remove(stateFile)
			return fmt.Errorf("llama-server exited before loading %s (%v), check the GGUF and llama.cpp version", s.Model, err)
		case <-ctx.Done():
			cmd.Process.Kill()
			<-done
			os.Remove(stateFile)
			return fmt.Errorf("waiting for %s: %w", s.Model, ctx.Err())
		case <-time.After(300 * time.Millisecond):
			if s.ready(ctx) && p.alive() {
				return nil
			}
		}
	}
}

func ValidModelFilename(filename string) bool {
	if len(filename) <= len(".gguf") || len(filename) > 255 || !strings.HasSuffix(strings.ToLower(filename), ".gguf") {
		return false
	}
	for _, char := range filename {
		if (char < 'a' || char > 'z') && (char < 'A' || char > 'Z') && (char < '0' || char > '9') && char != '.' && char != '-' && char != '_' {
			return false
		}
	}
	return true
}
