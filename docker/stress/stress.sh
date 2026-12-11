#!/usr/bin/env bash
# Reel stress test, all in Docker, all temporary.
#
#   ./stress.sh all          build, start, run the load, write the report, remove everything
#   ./stress.sh up           build and start the app + toxiproxy (dashboard: http://localhost:3300)
#   ./stress.sh run          run the load against a started stack, sample resources, write the report
#   ./stress.sh down         remove containers, volumes, network, images and temp files
#   ./stress.sh down --purge also prune Docker's build cache (affects every project on this machine)
#
# Knobs (environment): NETWORK=lan|broadband|mobile  STEPS=0:30,100:90,...  PROJECTS=5  REPLAY_SHARE=0.2
#                      REEL_CPUS=2  REEL_MEM=2g  MONITORING=1 (Grafana on http://localhost:3301)
#                      REEL_DATA_TMPFS=1 (diagnostic: /data in RAM, separates the app from the disk)
set -euo pipefail
cd "$(dirname "$0")"

COMPOSE=(docker compose -f compose.yml)
PROFILES=()
[[ "${REEL_DATA_TMPFS:-0}" == "1" ]] && COMPOSE+=(-f compose.tmpfs.yml)
[[ "${REEL_DATA_TMPFS:-0}" == "replay" ]] && COMPOSE+=(-f compose.tmpfs-replay.yml)
SERVICES=(replay toxiproxy)
if [[ "${MONITORING:-0}" == "1" ]]; then
  PROFILES+=(--profile monitoring)
  SERVICES+=(prometheus grafana)
fi
APP=reel-stress-replay
OUT=.out

up() {
  mkdir -p "$OUT"
  "${COMPOSE[@]}" "${PROFILES[@]}" up -d --build --wait "${SERVICES[@]}"
  echo "App: http://localhost:3300 (password: stress-test-password)"
  [[ "${MONITORING:-0}" == "1" ]] && echo "Grafana: http://localhost:3301 (admin / admin)"
  return 0
}

# CPU %, memory and the size of /data every 5 s, until the load generator exits.
sample() {
  local file="$OUT/samples.jsonl"
  : >"$file"
  while docker inspect -f '{{.State.Running}}' reel-stress-loadgen 2>/dev/null | grep -q true; do
    local stats size
    stats=$(docker stats --no-stream --format '{{.CPUPerc}}|{{.MemUsage}}' "$APP" 2>/dev/null || true)
    size=$(docker exec "$APP" du -sb /data 2>/dev/null | cut -f1 || echo 0)
    [[ -n "$stats" ]] && printf '{"t":%s,"stats":"%s","dataBytes":%s}\n' "$(date +%s%3N)" "$stats" "${size:-0}" >>"$file"
    sleep 5
  done
}

run() {
  mkdir -p "$OUT" reports
  rm -f "$OUT/loadgen.json"
  "${COMPOSE[@]}" --profile run up -d loadgen
  sleep 2
  sample &
  local sampler=$!
  docker logs -f reel-stress-loadgen &
  local logs=$!
  local code
  code=$(docker wait reel-stress-loadgen)
  kill "$logs" 2>/dev/null || true
  wait "$sampler" || true
  if [[ "$code" != "0" ]]; then
    echo "Load generator failed (exit $code). Reporting the steps that finished." >&2
  fi
  [[ -s "$OUT/loadgen.json" ]] || return 1
  local cpu
  cpu=$(grep -m1 'model name' /proc/cpuinfo 2>/dev/null | cut -d: -f2- | xargs || uname -m)
  node report.mjs "$OUT" reports "$cpu"
  [[ "$code" == "0" ]]
}

down() {
  "${COMPOSE[@]}" --profile run --profile monitoring down --volumes --remove-orphans --rmi all || true
  rm -rf "$OUT"
  if [[ "${1:-}" == "--purge" ]]; then docker builder prune -f; fi
  echo "Removed: containers, volumes, network, images and temp files of reel-stress."
}

case "${1:-}" in
  up) up ;;
  run) run ;;
  down) down "${2:-}" ;;
  all)
    trap 'down' EXIT
    up
    run
    ;;
  *)
    sed -n '2,12p' "$0"
    exit 1
    ;;
esac
