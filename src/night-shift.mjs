#!/usr/bin/env node
// Tech Debt Night Crew — entry point.
//
// An Omega workflow runs the night shift:
//   Scout (tool)     -> fetch + triage SonarQube issues
//   Scout (agent)    -> reads the queue, writes tonight's plan
//   Fixer (tool x N) -> one Tirion headless session per issue, tests decide
//                       keep-or-rollback, commit carries the issue key
//   Verifier (agent) -> checks the quality gate, sanity-checks outcomes
//   Reporter (tool)  -> MORNING-REPORT.md
//
// Crash safety (Omega cookbook 39 pattern): a checkpoint is written to
// runs/<date>/checkpoint.json after every superstep. Kill the process at
// any point — `node src/night-shift.mjs --resume` continues from the last
// checkpoint, and per-issue idempotency keys in state.json stop finished
// work from being redone.
//
// Usage:
//   node src/night-shift.mjs            # start tonight's shift
//   node src/night-shift.mjs --resume   # resume after a crash / pull-the-plug
//   node src/night-shift.mjs --max 3    # attempt at most 3 issues

import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  AgentWorkflowRunner,
  OmegaRuntime,
  ProviderRegistry,
  ToolRegistry,
  agentStep,
  chatCompletionsModel,
  defineWorkflow,
  inputStep,
  outputStep,
  toolStep,
} from "@future-agi/omega-core";
import { config } from "./config.mjs";
import { crewTools, fetchIssues, log, readState, runDir, triage, writeState } from "./tools.mjs";

const args = process.argv.slice(2);
const resume = args.includes("--resume");
const maxArg = args.indexOf("--max");
const maxIssues = maxArg >= 0 ? Number(args[maxArg + 1]) : config.maxIssuesPerRun;

const dir = runDir();
mkdirSync(dir, { recursive: true });

// --- model: any OpenAI-compatible endpoint (cookbook 04 pattern) ----------
const model = chatCompletionsModel({
  id: "night-crew-model",
  baseUrl: config.modelBaseUrl,
  model: config.model,
  apiKey: config.modelApiKey,
});

const scoutSpec = {
  id: "scout",
  name: "Scout",
  instructions:
    "You are Scout, the triage agent of a night-shift tech-debt crew. " +
    "Given tonight's SonarQube issue queue, write a short plan (max 8 lines): " +
    "what will be fixed first and why, and anything that looks risky to touch unattended.",
  model: model.id,
  tools: [],
};

const verifierSpec = {
  id: "verifier",
  name: "Verifier",
  instructions:
    "You are Verifier. Given the outcomes of tonight's fixes and the SonarQube " +
    "quality gate status, write a short verdict (max 6 lines): is the codebase " +
    "better than at clock-in, and what should a human look at first in the morning?",
  model: model.id,
  tools: ["check_quality_gate"],
};

// --- checkpoint saver (cookbook 39 pattern) --------------------------------
const checkpointFile = join(dir, "checkpoint.json");
function checkpointSaver(event) {
  if (event.kind !== "workflow.checkpointed") return;
  writeFileSync(
    `${checkpointFile}.tmp`,
    JSON.stringify({ workflowRunId: event.workflowRunId, checkpoint: event.checkpoint })
  );
  renameSync(`${checkpointFile}.tmp`, checkpointFile);
  log(dir, "workflow.checkpoint", {
    phase: event.checkpoint.phase,
    superstep: event.checkpoint.superstep,
    next: event.checkpoint.nextNodeIds,
  });
}

function buildWorkflow(queue) {
  const fixSteps = queue.map((issue, i) =>
    toolStep(`fix_${i}`, "fix_issue_with_tirion", { arguments: { issueKey: issue.key } })
  );
  return defineWorkflow({
    id: "tech-debt-night-crew",
    name: "Tech Debt Night Crew",
    steps: [
      inputStep(),
      toolStep("scout_fetch", "fetch_sonar_issues", { arguments: {} }),
      agentStep("scout_plan", scoutSpec, {
        input:
          "Tonight's queue has {{nodes.scout_fetch.content.count}} open SonarQube issues. " +
          "The Fixer will attempt them in severity order, one Tirion session each, " +
          "keeping only fixes whose tests pass. Write tonight's plan.",
      }),
      ...fixSteps,
      agentStep("verifier_verdict", verifierSpec, {
        input:
          "The night shift attempted its queue. Call check_quality_gate, then give your verdict.",
      }),
      toolStep("reporter", "write_morning_report", { arguments: {} }),
      outputStep("final", { inputFrom: "nodes.reporter.content" }),
    ],
  }).workflow;
}

async function main() {
  // The queue shapes the workflow (one Fixer step per issue), so Scout's
  // fetch happens once up front and again inside the workflow for the log.
  let queue;
  if (resume && existsSync(join(dir, "queue.json"))) {
    queue = JSON.parse(readFileSync(join(dir, "queue.json"), "utf8"));
  } else {
    queue = triage(await fetchIssues()).slice(0, maxIssues);
    writeFileSync(join(dir, "queue.json"), JSON.stringify(queue, null, 2));
  }
  queue = queue.slice(0, maxIssues);

  const state = readState(dir);
  if (!state.startedAt) {
    state.startedAt = new Date().toISOString();
    writeState(dir, state);
  }
  log(dir, resume ? "shift.resume" : "shift.start", { queue: queue.length, maxIssues });

  const tools = new ToolRegistry();
  for (const t of crewTools(dir)) tools.register(t);
  const runtime = new OmegaRuntime({ tools, providers: new ProviderRegistry().register(model) });
  const runner = new AgentWorkflowRunner({
    runtime,
    agents: [scoutSpec, verifierSpec],
    onEvent: checkpointSaver,
  });

  const workflow = buildWorkflow(queue);
  let result;
  if (resume && existsSync(checkpointFile)) {
    const { checkpoint } = JSON.parse(readFileSync(checkpointFile, "utf8"));
    log(dir, "workflow.resume", { superstep: checkpoint.superstep, next: checkpoint.nextNodeIds });
    result = await runner.resume(workflow, { input: checkpoint.state.input }, { checkpoint });
  } else {
    result = await runner.run(workflow, { input: { date: dir.split("/").at(-1) } });
  }
  log(dir, "shift.done", { status: result.status });
  console.log(`Night shift ${result.status}. Morning report in ${dir}`);
}

main().catch((error) => {
  log(dir, "shift.error", { message: String(error?.message ?? error) });
  process.exitCode = 1;
});
