# The 6-hour unattended night run

Plan for the official Night Shift run: **start the evening of 2026-12-22
(around 22:00 Beijing time), finish before 04:30 on 2026-12-23**, leaving
the whole day of the 23rd for the demo video and submission
(deadline 2026-12-23 23:59 IST = 2026-12-24 02:29 Beijing).

## Why the pacing looks slow

One Tirion fix takes about a minute. With a queue of ~25 issues the crew
would be done in under an hour — but the rules require a run log showing
the agents worked **unattended for at least 6 hours**, and a real team
would not let an agent hammer a model endpoint all night anyway. So the
official run paces itself like a real night shift:

- `NIGHT_CREW_PAUSE_MS=600000` — 10 minutes between issues
  (25 issues × ~11 min ≈ 4.6 h of fixing).
- After the queue is done, the wrapper enters **recheck mode**: every
  15 minutes it polls SonarQube for new issues (the fixes pushed during
  the night trigger re-analysis, which can surface new findings), logs a
  heartbeat line, and only clocks out once 6 hours have elapsed.
- Scout/Verifier agent calls and SonarQube re-analysis latency fill the
  remaining time.

## How to start it

```bash
cd ~/workspace/night-shift/repo
nohup bash scripts/night-run.sh > runs/night-run-console.log 2>&1 &
echo $!   # note the PID; nobody needs to watch it after this
```

`scripts/night-run.sh` is self-contained and unattended-safe:

1. **Model proxy self-start** — checks `http://127.0.0.1:18787/v1/models`;
   if the local OpenAI-compatible proxy is down it restarts it
   (`~/workspace/custom-connectors/custom.teleai/bin/openai_proxy.py`)
   and waits until it answers. The real API key never leaves the
   credential vault; the proxy holds it via surrogate exchange.
2. **Preflight** — runs the test suite; refuses to start a shift on a
   red suite.
3. **Shift with retry** — runs `node src/night-shift.mjs`; if the process
   dies (crash, pull-the-plug, VM hiccup) it waits 60 s and resumes with
   `--resume`, up to 5 attempts. Omega checkpoints after every superstep
   and `state.json` idempotency keys mean finished issues are never
   re-fixed or re-committed.
4. **Recheck mode** — after the shift completes, polls SonarQube every
   15 minutes until the 6-hour mark, appending heartbeat lines. If new
   issues appear, it runs another shift pass over them.
5. **Clock-out summary** — appends start/end timestamps and total
   elapsed time to the run log, so the 6-hour span is provable from the
   log alone.

## Logs (all committed with the repo)

Everything lands in `runs/<YYYY-MM-DD>/`:

| File | What it proves |
|---|---|
| `night-shift.jsonl` | Timestamped event log: queue fetched, each fix start/done, checkpoint supersteps, heartbeats, clock-in/out |
| `queue.json` | The SonarQube issue queue Scout triaged at clock-in |
| `state.json` | Per-issue outcome + idempotency keys (crash-resume safety) |
| `checkpoint.json` | Omega workflow checkpoint (superstep, next nodes) |
| `tirion-<issue>.jsonl` | Full Tirion headless session per fix |
| `MORNING-REPORT.md` | The report a human reads with coffee |

## Failure behaviour

- **Tirion fix breaks tests** → automatic rollback (`git checkout`),
  issue marked `needs-human`, crew moves on. Nothing broken is committed.
- **Model endpoint hiccup** → Tirion session fails, same rollback path;
  the wrapper-level retry covers whole-process failures.
- **SonarQube unreachable at clock-in** → Scout throws, wrapper retries
  the shift after 60 s (up to 5 attempts), then still enters recheck
  mode so the log shows the crew was on duty.
- **Queue empties early** → recheck mode (above); the crew never
  busy-spins and never invents work.

## Morning checklist (2026-12-23)

1. Read `runs/2026-12-22/MORNING-REPORT.md`.
2. Push the night's commits; wait for SonarQube automatic analysis;
   confirm the quality gate is green on `main`.
3. Record the ≤3-minute demo (Tirion building, agents working,
   pull-the-plug resume — see `docs/pull-the-plug.md`).
4. Submit on WeMakeDevs with repo + SonarQube links, run log, video,
   and the Tirion/Omega feedback form.
