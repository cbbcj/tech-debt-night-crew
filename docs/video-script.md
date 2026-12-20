# Demo video script (≤3 min, subtitles, no voiceover needed)

Record on 2026-12-23 after the night run. Terminal screen recording +
SonarQube Cloud browser shots; burn in subtitles from this script.
Fill the bracketed numbers from `runs/2026-12-22/MORNING-REPORT.md`.

| Time | Visual | Subtitle |
|---|---|---|
| 0:00–0:20 | SonarQube Cloud project page: quality gate red, 36 open issues (3 blocker, 10 critical) | "Every codebase has a SonarQube backlog nobody gets to. Ours had 36 open issues — and the quality gate was red." |
| 0:20–0:50 | README architecture diagram, then `src/night-shift.mjs` scrolling | "Tech Debt Night Crew is an agent team that works the night shift: Omega scouts and triages the issues, Tirion makes every fix headlessly, SonarQube judges the result." |
| 0:50–1:40 | Timelapse of `runs/2026-12-22/night-shift.jsonl` scrolling; git log filling with `fix(sonar):` commits; a Tirion JSONL snippet | "Unattended for [6+] hours: one Tirion session per issue, tests decide keep-or-rollback, every kept fix is its own commit naming the issue key." |
| 1:40–2:10 | `kill -9` the worker mid-run, restart with `--resume`, log shows checkpoint resume, no repeated fixes | "Pull the plug mid-shift — Omega checkpoints after every step, so the crew resumes exactly where it died. Finished fixes are never redone." |
| 2:10–2:50 | MORNING-REPORT.md, then SonarQube gate turning green / issue count dropping to [N] | "Morning report: [X] fixed, [Y] needs-human, quality gate [green]. The backlog worked itself down while we slept." |
| 2:50–3:00 | Repo URL on screen | "github.com/cbbcj/tech-debt-night-crew — clone it, point it at your SonarQube project, and clock out." |

Shot checklist:

- [ ] SonarQube "before" screenshot (already true on 2026-12-20: 36 issues, gate ERROR) — capture before the night run starts
- [ ] Night-run console log timelapse (compress 6 h into ~40 s)
- [ ] Pull-the-plug clip (can reuse the trial recording approach in `docs/pull-the-plug.md`)
- [ ] SonarQube "after" screenshot + MORNING-REPORT.md
- [ ] Export ≤3:00, upload (YouTube/Loom), link goes in the submission
