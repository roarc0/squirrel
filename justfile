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
	CGO_ENABLED=0 go run github.com/air-verse/air@v1.67.4 -- -config {{quote(config)}}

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

db path *args:
	sqlite3 -readonly {{quote(path)}} {{args}}

ai-setup:
	@umask 077; mkdir -p data/models; chmod 700 data/models
	@if ! command -v llama-server >/dev/null 2>&1; then \
		echo "Installing llama.cpp via Homebrew..."; \
		brew install llama.cpp; \
	fi
	@if [ ! -f data/models/Qwen_Qwen3-8B-Q4_K_M.gguf ]; then \
		echo "Downloading Qwen3-8B GGUF into data/models/ (~5GB, best tool-calling model for M5)..."; \
		curl --fail --location --proto '=https' --proto-redir '=https' --continue-at - --output data/models/Qwen_Qwen3-8B-Q4_K_M.gguf "https://huggingface.co/bartowski/Qwen_Qwen3-8B-GGUF/resolve/main/Qwen_Qwen3-8B-Q4_K_M.gguf"; \
	else \
		echo "Model data/models/Qwen_Qwen3-8B-Q4_K_M.gguf is ready."; \
	fi

ai-start: ai-setup
	#!/usr/bin/env bash
	set -u
	umask 077
	pid="$(cat data/models/llama-server.pid 2>/dev/null || true)"
	comm="$(ps -p "${pid:-0}" -o comm= 2>/dev/null || true)"
	if [[ "$pid" =~ ^[0-9]+$ ]] && [ "${comm##*/}" = "llama-server" ] && kill -0 "$pid" 2>/dev/null; then
		echo "Local AI OpenAI Server is already running on http://127.0.0.1:8080/v1 (PID $pid)"
	else
		rm -f data/models/llama-server.pid
		echo "Starting Local AI OpenAI Server on http://127.0.0.1:8080/v1 (Metal GPU + flash attention)..."
		nohup llama-server -m data/models/Qwen_Qwen3-8B-Q4_K_M.gguf --port 8080 --host 127.0.0.1 -ngl 99 -c 32768 --alias qwen3-8b --jinja --flash-attn auto > data/models/llama-server.log 2>&1 &
		echo $! > data/models/llama-server.pid
		echo "Local AI Server started (PID $(cat data/models/llama-server.pid)). Logs: data/models/llama-server.log"
	fi

ai-stop:
	#!/usr/bin/env bash
	set -u
	pid="$(cat data/models/llama-server.pid 2>/dev/null || true)"
	comm="$(ps -p "${pid:-0}" -o comm= 2>/dev/null || true)"
	if [[ "$pid" =~ ^[0-9]+$ ]] && [ "${comm##*/}" = "llama-server" ]; then
		echo "Stopping Local AI Server (PID $pid)..."
		kill "$pid" 2>/dev/null || true
	else
		echo "No managed Local AI Server process found."
	fi
	rm -f data/models/llama-server.pid

ai-status:
	#!/usr/bin/env bash
	pid="$(cat data/models/llama-server.pid 2>/dev/null || true)"
	comm="$(ps -p "${pid:-0}" -o comm= 2>/dev/null || true)"
	ollama_pid="$(cat data/models/ollama.pid 2>/dev/null || true)"
	ollama_comm="$(ps -p "${ollama_pid:-0}" -o comm= 2>/dev/null || true)"
	if [[ "$pid" =~ ^[0-9]+$ ]] && [ "${comm##*/}" = "llama-server" ] && kill -0 "$pid" 2>/dev/null; then
		echo "Local AI Server status: RUNNING (PID $pid) on http://127.0.0.1:8080/v1"
		curl -s http://127.0.0.1:8080/v1/models || true
		echo ""
	elif [[ "$ollama_pid" =~ ^[0-9]+$ ]] && [ "${ollama_comm##*/}" = "ollama" ] && kill -0 "$ollama_pid" 2>/dev/null; then
		echo "Ollama status: RUNNING (PID $ollama_pid) on http://127.0.0.1:11434/v1"
		curl -s http://127.0.0.1:11434/v1/models || true
		echo ""
	else
		echo "Local AI Server status: STOPPED"
	fi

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
