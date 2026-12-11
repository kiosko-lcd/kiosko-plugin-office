#!/usr/bin/env bash
# End to end, with your real agent sessions, read only: a sandboxed Kiosko
# (docs/sandbox.md of Kiosko) with a virtual 1920×462 bar showing the office,
# and the visit every 2 minutes for a minute. The agents plugin reads the
# hook's folder and Claude Code's folders by absolute path (the sandbox has a
# home of its own), with `reap` off, so nothing is written there; the calls
# and usage plugins, when given, are linked too (ccusage reads the same
# Claude Code folders, through CLAUDE_CONFIG_DIR). Two phases on the same
# config, Kiosko started afresh for each:
#
#   before   the office of [before checkout] (the published one, say)
#   after    this checkout's
#
# Each for [minutes] (default 8): frames every 20 s, the memory of Kiosko
# and of the office's own process (when it runs isolated) at each frame, and
# the sources' state at the end, in $E2E_OUT (or the sandbox's out/). They
# hold your real project names: keep them private.
#
#   scripts/e2e-sandbox.sh <kiosko checkout> <port> <before checkout> [agents] [calls] [usage] [minutes]
#
# Run it under a memory cap:
#   systemd-run --user --scope -q -p MemoryMax=6G -p MemorySwapMax=0 scripts/e2e-sandbox.sh …
set -euo pipefail
[ $# -ge 3 ] || { sed -n '2,22p' "$0" | sed 's/^# \{0,1\}//'; exit 2; }
kiosko="$(cd "$1" && pwd)"; port="$2"; before="$(cd "$3" && pwd)"
plugin="$(cd "$(dirname "$0")/.." && pwd)"
agents="$(cd "${4:-$plugin/../kiosko-plugin-agents}" && pwd)"
calls="${5:-}"; usage="${6:-}"; minutes="${7:-8}"
home="$HOME"
out="${E2E_OUT:-$(mktemp -d "${TMPDIR:-/tmp}/office-e2e-out-XXXXXX")}"; mkdir -p "$out"
cli=(node --conditions=source "$kiosko/packages/server/src/cli.ts")

config() { # $1: the sandbox folder
  cat > "$1/config.json" <<EOF
{
  "version": 1, "locale": "es", "theme": "midnight",
  "location": { "latitude": 40.4168, "longitude": -3.7038, "name": "Madrid" },
  "sources": {
    "agents/sessions": {
      "dir": "$home/.aimonitor/sessions", "reap": false, "zombieMs": 900000,
      "claudeDirs": ["$home/.claude-personal", "$home/.claude"],
      "agyDir": "$home/.gemini/antigravity-cli", "codexDir": "$home/.codex"
    }
  },
  "screens": [{
    "id": "bar", "name": "Bar", "enabled": true, "width": 1920, "height": 462, "device": { "driver": "virtual" }, "maxFps": 6,
    "pixelShift": { "enabled": false, "amplitude": 0, "periodMs": 480000 },
    "interludes": [{ "id": "visit", "type": "office/visit", "enabled": true, "everyMs": 120000, "maxSeconds": 60, "options": { "showEmpty": true } }],
    "pages": [{ "id": "office", "name": "Office", "enabled": true, "grid": { "cols": 1, "rows": 1, "gap": 0, "padding": 0 },
      "tiles": [{ "id": "t1", "x": 0, "y": 0, "w": 1, "h": 1, "chrome": "bare", "widgets": [{ "id": "office", "type": "office/office", "options": {} }] }] }]
  }]
}
EOF
}

tree() { local p; echo "$1"; for p in $(pgrep -P "$1" || true); do tree "$p"; done; }
rsskb() { local p; for p in $(tree "$1"); do printf '%s %s KB %s\n' "$p" "$(awk '/^VmRSS/ { print $2 }' "/proc/$p/status" 2>/dev/null || echo 0)" "$(tr '\0' ' ' < "/proc/$p/cmdline" 2>/dev/null | cut -c1-120)"; done; }

phase() { # $1 name, $2 the office checkout
  local dir; dir="$(mktemp -d "${TMPDIR:-/tmp}/office-e2e-XXXXXX")"
  KIOSKO_SANDBOX="$dir" "${cli[@]}" plugins link "$2" >/dev/null
  KIOSKO_SANDBOX="$dir" "${cli[@]}" plugins link "$agents" >/dev/null
  [ -n "$calls" ] && KIOSKO_SANDBOX="$dir" "${cli[@]}" plugins link "$calls" >/dev/null
  [ -n "$usage" ] && KIOSKO_SANDBOX="$dir" "${cli[@]}" plugins link "$usage" >/dev/null
  config "$dir"
  CLAUDE_CONFIG_DIR="$home/.claude-personal,$home/.claude" /datos/tmp/kiosko-sandbox.sh "$kiosko" "$port" "$dir" -- --config "$dir/config.json" > "$out/kiosko-$1.log" 2>&1 &
  local pid=$!
  for _ in $(seq 90); do curl -fsS "http://127.0.0.1:$port/api/version" >/dev/null 2>&1 && break; sleep 1; done
  echo "$1: sandbox $dir (Kiosko pid $pid)"
  sleep 30
  local n end peak=0 total=0 kb all
  end=$(( $(date +%s) + $3 * 60 ))
  n=0
  while [ "$(date +%s)" -lt "$end" ]; do
    n=$((n + 1))
    curl -fsS "http://127.0.0.1:$port/api/screens/bar/frame.png" -o "$out/$1-$n.png" || true
    rsskb "$pid" > "$out/$1-rss-$n.txt"
    kb=$( (grep -- '--permission' "$out/$1-rss-$n.txt" || true) | (grep -i office || true) | awk '{ print $2 }' | sort -n | tail -1)
    if [ -n "$kb" ] && [ "$kb" -gt "$peak" ]; then peak=$kb; fi
    all=$(awk '{ s += $2 } END { print s + 0 }' "$out/$1-rss-$n.txt")
    if [ "$all" -gt "$total" ]; then total=$all; fi
    sleep 20
  done
  rsskb "$pid" | tee "$out/$1-rss.txt"
  echo "$1: Kiosko (all its processes) peak $((total / 1024)) MB, office's own process peak $((peak / 1024)) MB (0: it ran in Kiosko's process)" | tee -a "$out/memory.txt"
  curl -fsS "http://127.0.0.1:$port/api/state" -o "$out/$1-state.json" || true
  curl -fsS "http://127.0.0.1:$port/api/plugins" -o "$out/$1-plugins.json" || true
  kill "$pid"; wait "$pid" 2>/dev/null || true
  sleep 3
  rm -rf "$dir"
}

phase before "$before" "$minutes"
phase after "$plugin" "$minutes"
echo "frames, memory and state in $out"
