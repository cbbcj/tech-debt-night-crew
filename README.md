# Tech Debt Night Crew 🌙

**An agent team that fixes your SonarQube issues while you sleep.**

Built for the [WeMakeDevs Night Shift hackathon](https://www.wemakedevs.org/hackathons/nightshift)
(Dec 17–23, 2026): pick a boring developer chore and let a small team of AI
agents do it overnight, unattended.

Our chore: the SonarQube issue backlog nobody gets around to.

## How it works

```
SonarQube Cloud issues
        |
   Scout --------- fetch + triage by severity, write tonight's plan
        |
   Fixer --------- one Tirion headless session per issue
        |          (Tirion is the only agent allowed to change code)
   Verifier ------ test suite decides keep-or-rollback per fix,
        |          SonarQube quality gate is the final judge
   Reporter ------ MORNING-REPORT.md: fixed / skipped / needs-human
```

The crew runs as an [Omega](https://github.com/future-agi/omega) workflow
(`@future-agi/omega-core`): one superstep per issue, a checkpoint written to
`runs/<date>/checkpoint.json` after every step. Kill the process mid-shift —
`--resume` continues from the last checkpoint, and per-issue idempotency keys
in `runs/<date>/state.json` make sure finished fixes are never redone or
re-committed (the pull-the-plug test).

Code changes are made exclusively by [Tirion](https://sonar.dev) in headless
mode (`tirion --prompt ... --format jsonl`). Every session's JSONL log is kept
in the run folder, and every kept fix lands as its own git commit naming the
SonarQube issue key. A fix is only kept when `node --test` passes; otherwise
the working tree is rolled back and the issue is marked `needs-human` in the
morning report — honest about what it could not do.

## The target

`target-app/` is a small shop inventory/order service (Node.js, zero
dependencies) with a realistic layer of accumulated tech debt — unused
variables, loose equality, empty catch blocks, duplicated validation, a
high-complexity function, magic numbers, a fake hardcoded token. SonarQube
Cloud scans it; the crew spends the night working the queue down.

## Run it

Prerequisites: Node >= 22.18, [Tirion](https://sonar.dev) CLI installed and
configured with a model, a SonarQube Cloud project (public projects need no
token to read issues), and any OpenAI-compatible model endpoint for Omega.

```bash
npm install
cp .env.example .env   # point OMEGA_MODEL_* at your endpoint
node src/night-shift.mjs            # clock in
node src/night-shift.mjs --resume   # after a crash / pull-the-plug
node src/night-shift.mjs --max 3    # attempt at most 3 issues
```

Logs, queue, checkpoints, Tirion session logs and the morning report land in
`runs/<date>/`.

## The overnight run (evidence)

On 2026-12-21 20:05 (UTC+8) the crew clocked in unattended and worked a
30-issue SonarQube queue for ~7.5 hours (the host was replaced several times
mid-shift; checkpoint + `--resume` picked the queue back up each time without
redoing finished fixes). Result: 18 fixed and committed overnight, 9 marked
`needs-human`, 3 `no-change` — see
[`runs/2026-12-21/MORNING-REPORT.md`](runs/2026-12-21/MORNING-REPORT.md),
with `night-shift.jsonl`, `queue.json`, `state.json`, `checkpoint.json` and
every Tirion session log alongside it in `runs/2026-12-21/`. The 9
`needs-human` items (plus the shell-script issues outside the queue) were
repaired the next morning in three further Tirion headless sessions
(`runs/2026-12-22/`), each batch gated on the full test suite (45/45).

## Tools used

- **Tirion** (Sonar) — main build tool: it generated `target-app/` and makes
  every overnight fix headlessly. Session logs in `runs/`.
- **Omega** (Future AGI) — agent orchestration: workflow, checkpoint/resume,
  tool registry, OpenAI-compatible model provider
  (`chatCompletionsModel`). Patterns adapted from Omega cookbook 04
  (OpenAI-compatible endpoint) and 39 (crash-safe workflow).
- **SonarQube Cloud** — issue source and quality-gate judge
  (project `cbbcj_tech-debt-night-crew`).
- Model: China Telecom **Xing4.1-Preview** via an OpenAI-compatible endpoint.
- Other AI assistance: Muse (Anthropic) helped wire the Omega
  orchestration and docs; all target-app code and all overnight fixes are
  Tirion's.
