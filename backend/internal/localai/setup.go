package localai

import (
	"context"
	"crypto/sha256"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"time"

	"github.com/roarc0/squirrel/backend/internal/config"
)

// Only the pinned default may be downloaded unattended. Other models are selected in Agent settings.
func (s Server) setup(ctx context.Context) error {
	path := filepath.Join(dir, s.Filename)
	m := config.DefaultLocalModel()
	if s.Filename != m.Filename {
		if _, err := os.Stat(path); err != nil {
			return fmt.Errorf("download %s in Agent settings first", s.Filename)
		}
		return nil
	}
	const size = 6716356800
	if info, err := os.Stat(path); err == nil && info.Size() == size {
		return nil
	}
	part := path + ".part"
	if info, err := os.Stat(part); err != nil || info.Size() < size {
		fmt.Fprintln(os.Stderr, "Downloading", m.Name)
		// curl's built-in retries truncate back to the original resume offset.
		for attempt := 0; ; attempt++ {
			cmd := exec.CommandContext(ctx, "curl", "--http1.1", "--fail", "--location", "--proto", "=https", "--proto-redir", "=https",
				"--connect-timeout", "15", "--speed-limit", "1024", "--speed-time", "90",
				"--continue-at", "-", "--output", part, m.SourceURL)
			cmd.Stderr = os.Stderr
			err := cmd.Run()
			if err == nil {
				break
			}
			if attempt == 4 {
				return fmt.Errorf("model download interrupted, rerun just ai-setup to resume: %w", err)
			}
			select {
			case <-ctx.Done():
				return ctx.Err()
			case <-time.After(time.Second << attempt):
			}
		}
	}
	file, err := os.Open(part)
	if err != nil {
		return err
	}
	defer file.Close()
	h := sha256.New()
	if _, err := io.Copy(h, file); err != nil {
		return err
	}
	if fmt.Sprintf("%x", h.Sum(nil)) != "90fd44e29e0d7cffeb0fd00dc73cfdab9ed0b0e95306ecf7821ea634c940c370" {
		os.Remove(part)
		return errors.New("model download failed SHA-256 verification, retry just ai-setup")
	}
	return os.Rename(part, path)
}
