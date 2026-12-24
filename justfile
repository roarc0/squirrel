version := env_var_or_default("VERSION", "dev")

default:
	@just --list

bootstrap:
	@go version && node --version && npm --version && buf --version && python3 --version
	mkdir -p tmp
	GOBIN="$PWD/tmp" go install google.golang.org/protobuf/cmd/protoc-gen-go@v1.36.12
	GOBIN="$PWD/tmp" go install connectrpc.com/connect/cmd/protoc-gen-connect-go@v1.21.1
	cd ui && npm ci
	just generate

generate:
	cd proto && just generate

assets:
	cd proto && buf build -o ../backend/internal/mcp/proto_image.binpb
	cd ui && npm run build

alias run := air

air config="squirrel.yaml":
	@test -f {{quote(config)}} || { echo "Missing config. Use just dev for a disposable database." >&2; exit 1; }
	CGO_ENABLED=0 go run github.com/air-verse/air@v1.67.4 -build.include_file {{quote(config)}} -build.include_file docs/investing-guide.md -- -config {{quote(config)}}

# Verify the running app was built from this checkout.
check-ui port="7340":
	#!/usr/bin/env bash
	set -euo pipefail
	port={{quote(port)}}
	[[ "$port" =~ ^[0-9]+$ ]]
	cd ui/dist
	for file in index.html assets/*.js assets/*.css; do
		curl -fsS --noproxy '*' --max-time 5 "http://127.0.0.1:$port/${file/index.html/investments}" | cmp -s "$file" - || {
			echo "Build mismatch for $file. Check Air's folder and last build." >&2
			exit 1
		}
	done
	echo "Served Investments page and UI assets match ui/dist."

dev: assets
	#!/usr/bin/env bash
	set -eu
	umask 077
	dir=$(mktemp -d)
	trap 'rm -f "$dir/dev.db" "$dir/dev.db-shm" "$dir/dev.db-wal" "$dir/dev.yaml"; rmdir "$dir"' EXIT
	printf 'listen: 127.0.0.1:7341\ndatabase: "%s/dev.db"\n' "$dir" > "$dir/dev.yaml"
	CGO_ENABLED=0 go run ./backend/cmd/squirrel -config "$dir/dev.yaml"

build: assets
	mkdir -p bin
	CGO_ENABLED=0 go build -trimpath -ldflags "-s -w -X main.version={{version}}" -o bin/squirrel ./backend/cmd/squirrel

test: assets
	CGO_ENABLED=0 go test ./backend/...
	cd ui && npm test

verify: test
	cd proto && buf lint
	CGO_ENABLED=0 go vet ./backend/...
	CGO_ENABLED=1 go test -race -short ./backend/...
	CGO_ENABLED=0 go build -o /dev/null ./backend/cmd/squirrel
	python3 scripts/recovery_test.py

smoke: build
	cd ui && node --test browser.test.mjs

# Use 'just visuals update' to record the local Chromium reference images.
visuals mode="check": build
	@case {{quote(mode)}} in check|update) ;; *) echo "Use check or update"; exit 1 ;; esac
	cd ui && SQUIRREL_VISUALS={{quote(mode)}} node --test --test-name-pattern='Investment and account layouts' browser.test.mjs

db path *args:
	sqlite3 -readonly {{quote(path)}} {{args}}

# Use the same local AI settings as just run, or built-in defaults in a fresh checkout.
ai_config := if path_exists("squirrel.yaml") == "true" { "squirrel.yaml" } else { "" }

[private]
llama:
	@if ! command -v llama-server >/dev/null 2>&1; then brew install llama.cpp; fi

ai-setup config=ai_config: llama
	@umask 077; go run ./backend/cmd/localai setup {{quote(config)}}

ai-start config=ai_config: llama
	@umask 077; go run ./backend/cmd/localai start {{quote(config)}}

ai-stop:
	@go run ./backend/cmd/localai stop

ai-status:
	@go run ./backend/cmd/localai status

run-ollama:
	#!/usr/bin/env bash
	umask 077
	mkdir -p data/models
	chmod 700 data/models
	if ! command -v ollama >/dev/null 2>&1; then
		echo "Installing Ollama via Homebrew..."
		brew install ollama
	fi
	pid="$(cat data/models/ollama.pid 2>/dev/null || true)"
	comm="$(ps -p "${pid:-0}" -o comm= 2>/dev/null || true)"
	if [[ "$pid" =~ ^[0-9]+$ ]] && [ "${comm##*/}" = "ollama" ] && kill -0 "$pid" 2>/dev/null; then
		echo "Ollama server is already running on http://127.0.0.1:11434/v1 (PID $pid)"
	else
		rm -f data/models/ollama.pid
		echo "Starting Ollama server in background..."
		nohup ollama serve > data/models/ollama.log 2>&1 &
		echo $! > data/models/ollama.pid
		sleep 2
	fi
	echo "Ensuring default model qwen2.5:3b is pulled into Ollama..."
	ollama pull qwen2.5:3b
	echo "Ollama is ready on http://127.0.0.1:11434/v1 with model qwen2.5:3b"

stop-ollama:
	#!/usr/bin/env bash
	pid="$(cat data/models/ollama.pid 2>/dev/null || true)"
	comm="$(ps -p "${pid:-0}" -o comm= 2>/dev/null || true)"
	if [[ "$pid" =~ ^[0-9]+$ ]] && [ "${comm##*/}" = "ollama" ]; then
		echo "Stopping Ollama server (PID $pid)..."
		kill "$pid" 2>/dev/null || true
	else
		echo "No managed Ollama process found."
	fi
	rm -f data/models/ollama.pid
