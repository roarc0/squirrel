package main

import (
	"context"
	"flag"
	"fmt"
	"log/slog"
	"net"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/roarc0/squirrel/backend/internal/config"
	"github.com/roarc0/squirrel/backend/internal/localai"
	"github.com/roarc0/squirrel/backend/internal/service"
	"github.com/roarc0/squirrel/backend/internal/store"
)

var version = "dev"

func main() {
	configPath := flag.String("config", "", "path to YAML configuration")
	claim := flag.Bool("claim-local-data", false, "transfer local records to the configured admin and exit")
	showVersion := flag.Bool("version", false, "print version")
	flag.Parse()
	if *showVersion {
		fmt.Println(version)
		return
	}

	cfg, err := config.Load(*configPath)
	if err != nil {
		fmt.Fprintln(os.Stderr, "config:", err)
		os.Exit(1)
	}
	level := new(slog.LevelVar)
	if err := level.UnmarshalText([]byte(cfg.LogLevel)); err != nil {
		fmt.Fprintln(os.Stderr, "log level:", err)
		os.Exit(1)
	}
	slog.SetDefault(slog.New(slog.NewTextHandler(os.Stderr, &slog.HandlerOptions{Level: level})))

	if *claim && (*configPath == "" || cfg.Auth.AdminGoogleID == "") {
		slog.Error("claim requires an explicit config with admin_google_id")
		os.Exit(1)
	}
	listener, err := net.Listen("tcp", cfg.Listen)
	if err != nil {
		slog.Error("listen", "error", err)
		os.Exit(1)
	}
	defer listener.Close()
	stop, cancel := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer cancel()
	data, err := store.Open(cfg.Database)
	if err != nil {
		slog.Error("open database", "error", err)
		os.Exit(1)
	}
	defer data.Close()

	if *claim {
		if err := data.ClaimAdminData(stop, cfg.Auth.AdminGoogleID); err != nil {
			slog.Error("local transfer failed", "error", err)
			os.Exit(1)
		}
		slog.Info("local transfer complete")
		return
	}

	if cfg.AIEnabled && cfg.AIProvider == "local" {
		go func() {
			target, err := localai.FromConfig(cfg)
			if err == nil {
				err = target.Apply(stop, "start")
			}
			if err != nil {
				slog.Error("Local AI unavailable", "error", err)
				return
			}
			slog.Info("Local AI ready", "model", target.Model, "endpoint", target.Endpoint())
		}()
	}

	server := &http.Server{
		Addr:              cfg.Listen,
		Handler:           service.NewWithConfig(stop, data, cfg, *configPath, cfg.JustETFEnrichInterval),
		ReadHeaderTimeout: 5 * time.Second,
		IdleTimeout:       60 * time.Second,
	}
	go func() {
		slog.Info("Squirrel is ready", "url", "http://"+listener.Addr().String(), "database", cfg.Database)
		if err := server.Serve(listener); err != nil && err != http.ErrServerClosed {
			slog.Error("serve", "error", err)
			os.Exit(1)
		}
	}()

	<-stop.Done()
	ctx, cancelShutdown := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancelShutdown()
	if err := server.Shutdown(ctx); err != nil {
		slog.Error("shutdown", "error", err)
	}
}
