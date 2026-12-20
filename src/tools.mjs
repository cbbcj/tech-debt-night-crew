// The crew's tools. Each tool is a small, auditable wrapper around the
// outside world: SonarQube Cloud (read issues), Tirion headless (fix code),
// the test suite + quality gate (verify), and the run log on disk.
//
// Idempotency: every externally visible effect is keyed by issue key.
// `state.json` in the run directory records which issues are already done,
// so a resumed run never re-fixes or re-commits finished work.

import { execFile, spawn } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { tool } from "@future-agi/omega-core";
import { config } from "./config.mjs";

export const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");

export function runDir(date = new Date()) {
  const stamp = date.toISOString().slice(0, 10);
  return join(repoRoot, "runs", stamp);
}

export function log(runDirectory, event, data = {}) {
  mkdirSync(runDirectory, { recursive: true });
  const line = JSON.stringify({ ts: new Date().toISOString(), event, ...data });
  appendFileSync(join(runDirectory, "night-shift.jsonl"), line + "\n");
  console.log(line);
}

export function readState(runDirectory) {
  const file = join(runDirectory, "state.json");
  if (!existsSync(file)) return { done: {}, startedAt: null };
  return JSON.parse(readFileSync(file, "utf8"));
}

export function writeState(runDirectory, state) {
  mkdirSync(runDirectory, { recursive: true });
  const file = join(runDirectory, "state.json");
  writeFileSync(`${file}.tmp`, JSON.stringify(state, null, 2));
  renameSync(`${file}.tmp`, file);
}

function exec(cmd, args, options = {}) {
  return new Promise((resolve) => {
    execFile(cmd, args, { cwd: repoRoot, timeout: 120_000, ...options }, (error, stdout, stderr) => {
      resolve({ ok: !error, code: error?.code ?? 0, stdout: String(stdout), stderr: String(stderr) });
    });
  });
}

async function sonarGet(path) {
  const headers = config.sonarToken ? { Authorization: `Bearer ${config.sonarToken}` } : {};
  const res = await fetch(`${config.sonarHost}${path}`, { headers });
  if (!res.ok) throw new Error(`SonarQube API ${path} -> HTTP ${res.status}`);
  return res.json();
}

// ---------------------------------------------------------------- Scout ----
export async function fetchIssues() {
  // Local queue override for dry runs before the first SonarQube scan lands.
  if (process.env.NIGHT_CREW_LOCAL_QUEUE && existsSync(process.env.NIGHT_CREW_LOCAL_QUEUE)) {
    return JSON.parse(readFileSync(process.env.NIGHT_CREW_LOCAL_QUEUE, "utf8"));
  }
  const data = await sonarGet(
    `/api/issues/search?componentKeys=${encodeURIComponent(config.sonarProjectKey)}&resolved=false&ps=100`
  );
  return data.issues ?? [];
}

export function triage(issues) {
  const severityRank = { BLOCKER: 0, CRITICAL: 1, MAJOR: 2, MINOR: 3, INFO: 4 };
  return [...issues]
    .filter((i) => i.component?.includes("target-app/"))
    .sort((a, b) => (severityRank[a.severity] ?? 9) - (severityRank[b.severity] ?? 9))
    .map((i) => ({
      key: i.key,
      rule: i.rule,
      severity: i.severity,
      type: i.type,
      message: i.message,
      component: i.component,
      line: i.line ?? null,
      effort: i.effort ?? null,
    }));
}

// --------------------------------------------------------------- Fixer ----
export function runTirionFix(issue, runDirectory) {
  const file = issue.component.split(":").at(-1);
  const prompt = [
    `Fix exactly one SonarQube issue in this repository, nothing else.`,
    ``,
    `Issue ${issue.key} (${issue.rule}, ${issue.severity}): ${issue.message}`,
    `Location: ${file}${issue.line ? ` line ${issue.line}` : ""}`,
    ``,
    `Rules:`,
    `- Only change code needed for this issue; keep behavior identical.`,
    `- Do not touch files outside target-app/.`,
    `- After the fix, run: node --test "target-app/test/*.test.js"  and make sure it passes.`,
    `- Do not run git commands.`,
    `- Reply with a one-line summary of what you changed.`,
  ].join("\n");

  const logFile = join(runDirectory, `tirion-${issue.key.replace(/[^A-Za-z0-9_-]/g, "_")}.jsonl`);
  return new Promise((resolve) => {
    const child = spawn(config.tirionBin, ["--prompt", prompt, "--format", "jsonl"], {
      cwd: repoRoot,
      env: { ...process.env, [config.tirionEnvKey]: config.modelApiKey },
    });
    let out = "";
    child.stdout.on("data", (d) => { out += d; });
    child.stderr.on("data", (d) => { out += d; });
    const killer = setTimeout(() => child.kill("SIGKILL"), 15 * 60_000);
    child.on("close", (code) => {
      clearTimeout(killer);
      writeFileSync(logFile, out);
      const completed = out.includes('"type":"completed"') || out.includes('"status":"completed"');
      resolve({ ok: code === 0 && completed, code, logFile });
    });
  });
}

// ------------------------------------------------------------ Verifier ----
export async function runTests() {
  const r = await exec("node", ["--test", "target-app/test/app.test.js", "target-app/test/legacy.test.js"]);
  return { ok: r.ok, tail: (r.stdout + r.stderr).split("\n").slice(-15).join("\n") };
}

export async function qualityGate() {
  try {
    const data = await sonarGet(
      `/api/qualitygates/project_status?projectKey=${encodeURIComponent(config.sonarProjectKey)}`
    );
    return data.projectStatus?.status ?? "UNKNOWN";
  } catch {
    return "UNAVAILABLE";
  }
}

export async function gitCommitIssue(issue) {
  await exec("git", ["add", "target-app"]);
  const status = await exec("git", ["status", "--porcelain", "target-app"]);
  if (!status.stdout.trim()) return { committed: false, reason: "no changes" };
  const msg = `fix(sonar): ${issue.rule} ${issue.message}\n\nFixed overnight by Tech Debt Night Crew (Omega orchestration, Tirion headless).\nSonarQube issue: ${issue.key}`;
  const r = await exec("git", ["commit", "-m", msg]);
  return { committed: r.ok, reason: r.ok ? "committed" : r.stderr.slice(-300) };
}

export async function gitRollback() {
  await exec("git", ["checkout", "--", "target-app"]);
  await exec("git", ["clean", "-fd", "target-app"]);
}

// ------------------------------------------------------------ Reporter ----
export function morningReport(runDirectory, state, queue) {
  const rows = queue.map((issue) => {
    const d = state.done[issue.key];
    if (!d) return `| ${issue.severity} | ${issue.rule} | ${issue.message} | not attempted |`;
    return `| ${issue.severity} | ${issue.rule} | ${issue.message} | ${d.status}${d.note ? ` — ${d.note}` : ""} |`;
  });
  const counts = Object.values(state.done).reduce((acc, d) => {
    acc[d.status] = (acc[d.status] ?? 0) + 1;
    return acc;
  }, {});
  const md = [
    `# Morning report — ${runDirectory.split("/").at(-1)}`,
    ``,
    `Night shift started ${state.startedAt ?? "?"}, report written ${new Date().toISOString()}.`,
    ``,
    `Issues in queue: ${queue.length}. Outcomes: ${JSON.stringify(counts)}.`,
    ``,
    `| Severity | Rule | Issue | Outcome |`,
    `|---|---|---|---|`,
    ...rows,
    ``,
    `Every fix was made by Tirion headless (JSONL session logs in this folder),`,
    `orchestrated by Omega agents, and only kept when the test suite passed.`,
    ``,
  ].join("\n");
  const file = join(runDirectory, "MORNING-REPORT.md");
  writeFileSync(file, md);
  return file;
}

// Omega tool definitions (the crew members call these).
export function crewTools(runDirectory) {
  return [
    tool({
      name: "fetch_sonar_issues",
      description: "Fetch open SonarQube issues for the project and return the triaged queue.",
      inputSchema: {},
      execute: async () => {
        const queue = triage(await fetchIssues());
        writeFileSync(join(runDirectory, "queue.json"), JSON.stringify(queue, null, 2));
        log(runDirectory, "scout.queue", { count: queue.length });
        return { count: queue.length, queue: queue.slice(0, config.maxIssuesPerRun) };
      },
    }),
    tool({
      name: "fix_issue_with_tirion",
      description: "Hand one issue to Tirion headless to fix. Idempotent: already-done issues are skipped.",
      inputSchema: { issueKey: "string" },
      execute: async ({ issueKey }) => {
        const state = readState(runDirectory);
        if (state.done[issueKey]) return { skipped: true, previous: state.done[issueKey] };
        const queue = JSON.parse(readFileSync(join(runDirectory, "queue.json"), "utf8"));
        const issue = queue.find((i) => i.key === issueKey);
        if (!issue) return { error: `unknown issue ${issueKey}` };
        log(runDirectory, "fixer.start", { issue: issueKey, rule: issue.rule });
        const fix = await runTirionFix(issue, runDirectory);
        const tests = fix.ok ? await runTests() : { ok: false, tail: "tirion failed" };
        let status, note;
        if (fix.ok && tests.ok) {
          const commit = await gitCommitIssue(issue);
          status = commit.committed ? "fixed" : "no-change";
          note = commit.reason;
        } else {
          await gitRollback();
          status = "needs-human";
          note = fix.ok ? "tests failed, rolled back" : "tirion session failed, rolled back";
        }
        state.done[issueKey] = { status, note, at: new Date().toISOString() };
        writeState(runDirectory, state);
        log(runDirectory, "fixer.done", { issue: issueKey, status, note });
        if (config.pauseBetweenIssuesMs > 0) {
          await new Promise((r) => setTimeout(r, config.pauseBetweenIssuesMs));
        }
        return { issueKey, status, note };
      },
    }),
    tool({
      name: "check_quality_gate",
      description: "Read the SonarQube quality gate status for the project.",
      inputSchema: {},
      execute: async () => ({ qualityGate: await qualityGate() }),
    }),
    tool({
      name: "write_morning_report",
      description: "Write MORNING-REPORT.md summarizing the night.",
      inputSchema: {},
      execute: async () => {
        const state = readState(runDirectory);
        const queue = JSON.parse(readFileSync(join(runDirectory, "queue.json"), "utf8"));
        const file = morningReport(runDirectory, state, queue);
        log(runDirectory, "reporter.done", { file });
        return { file };
      },
    }),
  ];
}
