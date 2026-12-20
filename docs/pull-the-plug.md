# Pull-the-plug test (trial, 2026-12-20)

1. Started a shift with a 2-issue local queue (`--max 2`).
2. Killed the process with SIGKILL during the Scout plan step
   (checkpoint at superstep 1, next: `scout_plan`).
3. Restarted with `node src/night-shift.mjs --resume --max 2`.
4. Result: workflow resumed from the checkpoint; issue
   `local-eq-inventory` (already fixed and committed in the previous run)
   was skipped via its idempotency key in `state.json` — no duplicate fix,
   no duplicate commit. Issue `local-eq-orders` was fixed by Tirion,
   tests passed, committed. Morning report regenerated. Shift succeeded.

Evidence: `runs/2026-12-20/night-shift.jsonl` (shift.resume /
workflow.resume events), `runs/2026-12-20/checkpoint.json`,
`runs/2026-12-20/state.json`.
