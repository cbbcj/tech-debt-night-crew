# Feedback draft — Tirion + Omega (Night Shift)

> Draft prepared 2026-12-20 from bootstrap/trial experience.
> TODO after the 6-hour run (2026-12-22 night): add run numbers,
> any failures hit overnight, and final ratings before submitting.

## Tirion

What worked well:

- Headless mode (`tirion --prompt ... --format jsonl`) is genuinely
  scriptable: one session per SonarQube issue, JSONL logs double as
  audit evidence, and `--prompt-permission-mode fail-on-ask` means an
  unattended run never hangs waiting for a human confirmation.
- The `openai_compatible` provider preset let us point Tirion at a
  non-default OpenAI-compatible model endpoint (China Telecom
  Xing4.1-Preview via a local proxy) instead of being locked to the
  built-in providers.
- Fixes were surgical: given an issue key, rule, file and line, Tirion
  changed only the relevant code and kept the test suite green
  (see `runs/2026-12-20/` — two `javascript:S1440` fixes, both kept).

Friction / wishes:

- Custom `base_url` for `openai_compatible` was not obvious from the
  config schema; we ended up routing through a local proxy. A documented
  one-line custom-endpoint setup would help a lot.
- SonarQube Cloud's default "Sonar way" core profile only enables
  bug/security rules, so classic code smells (`var`, `==`, TODOs)
  produced zero issues on our first scan. Not a Tirion bug, but the
  onboarding could warn that the default profile is narrower than
  people expect — we had to plant core-detectable issues deliberately.
- TODO: note any overnight failures / retries here.

## Omega

What worked well:

- `@future-agi/omega-core`'s `chatCompletionsModel` accepted our custom
  OpenAI-compatible endpoint directly (cookbook 04 pattern), so Omega
  and Tirion could share one model backend.
- The workflow + checkpoint pattern (cookbook 39) gave us crash-safe
  resume almost for free: one superstep per issue, checkpoint after
  every step, idempotency keys in `state.json`. Our pull-the-plug trial
  (`docs/pull-the-plug.md`) resumed without redoing finished fixes.
- Tool registry made it easy to give agents narrow tools (fetch issues,
  run tests, commit) instead of raw shell access.

Friction / wishes:

- Streaming defaults (`stream_options`) needed checking against our
  endpoint; a compatibility note for non-OpenAI backends would save
  trial and error.
- TODO: note checkpoint size / resume behaviour over the full 6-hour
  run, and any worker/durable-task quirks.

## Overall

The division of labour felt right: Omega orchestrates and remembers,
Tirion is the only agent allowed to touch code, SonarQube Cloud is the
judge. The weakest link was not either tool but pacing — real fixes
take ~1 minute each, so a believable 6-hour shift needs deliberate
rate-limiting and a recheck mode (see `docs/night-run.md`).
