package main

import (
	"context"
	"fmt"
	"os"
	"os/signal"

	"github.com/roarc0/squirrel/backend/internal/config"
	"github.com/roarc0/squirrel/backend/internal/localai"
)

func main() {
	ctx, cancel := signal.NotifyContext(context.Background(), os.Interrupt)
	defer cancel()
	if err := run(ctx, os.Args[1:]); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}

func run(ctx context.Context, args []string) error {
	if len(args) == 0 {
		return fmt.Errorf("missing local AI command")
	}
	var s localai.Server
	switch args[0] {
	case "stop":
		return s.Apply(ctx, "stop")
	case "status":
		var ready bool
		s, ready = localai.Status(ctx)
		if !ready {
			return fmt.Errorf("local AI is stopped or not ready")
		}
	case "setup", "start":
		if len(args) != 2 {
			return fmt.Errorf("expected a config path")
		}
		cfg, err := config.Load(args[1])
		if err != nil {
			return err
		}
		s, err = localai.FromConfig(cfg)
		if err != nil {
			return err
		}
		if err := s.Apply(ctx, args[0]); err != nil {
			return err
		}
		if args[0] == "setup" {
			fmt.Println("Local AI model installed:", s.Model)
			return nil
		}
	default:
		return fmt.Errorf("use just ai-setup, ai-start, ai-status or ai-stop")
	}
	fmt.Printf("Local AI ready: %s at %s (%d tokens)\n", s.Model, s.Endpoint(), s.Context)
	return nil
}
