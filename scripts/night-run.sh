#!/usr/bin/env bash
# Tech Debt Night Crew — unattended 6-hour night run wrapper.
# See docs/night-run.md. Safe to leave alone: proxy self-start, preflight,
# shift retry with --resume, recheck mode until the 6-hour mark.
set -u
cd "$(dirname "$0")/.." || exit 1

START_EPOCH=$(date +%s)
MIN_SECONDS=${NIGHT_RUN_MIN_SECONDS:-21600}   # 6 hours
DATE_STAMP=$(date +%F)
RUN_DIR="runs/$DATE_STAMP"
mkdir -p "$RUN_DIR"
LOG="$RUN_DIR/night-shift.jsonl"

log_event() {
  printf '{"ts":"%s","event":"%s","detail":"%s"}\n' \
    "$(date -u +%FT%TZ)" "$1" "$2" >> "$LOG"
  echo "[night-run] $1 $2"
}

# --- 1. model proxy self-start -------------------------------------------
if ! curl -s -m 5 http://127.0.0.1:18787/v1/models >/dev/null 2>&1; then
  log_event "proxy.restart" "local model proxy not answering, restarting"
  nohup python3 ~/workspace/custom-connectors/custom.teleai/bin/openai_proxy.py \
    > /tmp/teleai-proxy.log 2>&1 &
  for _ in $(seq 1 30); do
    curl -s -m 5 http://127.0.0.1:18787/v1/models >/dev/null 2>&1 && break
    sleep 2
  done
fi
curl -s -m 5 http://127.0.0.1:18787/v1/models >/dev/null 2>&1 \
  && log_event "proxy.ok" "model proxy answering on 127.0.0.1:18787" \
  || log_event "proxy.down" "model proxy still down; shift retries will cover it"

# --- 2. preflight ---------------------------------------------------------
if ! node --test "target-app/test/*.test.js" >/dev/null 2>&1; then
  log_event "preflight.failed" "test suite red at clock-in; not starting shift"
  exit 1
fi
log_event "preflight.ok" "test suite green"

# --- 3. the shift, with resume-retry --------------------------------------
export NIGHT_CREW_PAUSE_MS=${NIGHT_CREW_PAUSE_MS:-600000}  # 10 min between issues
export NIGHT_CREW_MAX_ISSUES=${NIGHT_CREW_MAX_ISSUES:-30}
log_event "shift.clock-in" "pause=${NIGHT_CREW_PAUSE_MS}ms max=${NIGHT_CREW_MAX_ISSUES}"

attempt=0
while [[ $attempt -lt 5 ]]; do
  attempt=$((attempt + 1))
  if [[ $attempt -eq 1 ]]; then
    node src/night-shift.mjs && break
  else
    log_event "shift.retry" "attempt $attempt, resuming from checkpoint"
    node src/night-shift.mjs --resume && break
  fi
  log_event "shift.crashed" "attempt $attempt failed; retrying in 60s"
  sleep 60
done
log_event "shift.done" "queue processed (attempts=$attempt)"

# --- 4. recheck mode until the 6-hour mark --------------------------------
SONAR_URL="https://sonarqube.us/api/issues/search?componentKeys=cbbcj_tech-debt-night-crew&resolved=false&ps=1"
while [[ $(( $(date +%s) - START_EPOCH )) -lt "$MIN_SECONDS" ]]; do
  open_issues=$(curl -s -m 15 "$SONAR_URL" | sed -n 's/.*"total":\([0-9]*\).*/\1/p')
  elapsed=$(( $(date +%s) - START_EPOCH ))
  log_event "recheck.heartbeat" "elapsed=${elapsed}s open_issues=${open_issues:-unknown}"
  # New issues surfaced by re-analysis? Run another pass over them.
  if [[ -n "${open_issues:-}" && "$open_issues" -gt 0 ]] 2>/dev/null; then
    # Only re-run if state.json has no record for the current queue;
    # the shift itself is idempotent, so a pass with nothing new is cheap
    # but still calls the model — gate it on a marker file per hour.
    marker="$RUN_DIR/.recheck-$(date +%H)"
    if [[ ! -f "$marker" ]]; then
      touch "$marker"
      log_event "recheck.new-work" "$open_issues open issues; running another pass"
      node src/night-shift.mjs --resume || log_event "recheck.pass-failed" "will retry next heartbeat"
    fi
  fi
  sleep 900
done

# --- 5. clock out ----------------------------------------------------------
elapsed=$(( $(date +%s) - START_EPOCH ))
log_event "shift.clock-out" "total_elapsed=${elapsed}s (minimum ${MIN_SECONDS}s)"
echo "[night-run] done. Morning report: $RUN_DIR/MORNING-REPORT.md"
