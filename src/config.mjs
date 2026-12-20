// Shared configuration for the Tech Debt Night Crew.
// Every value can be overridden by environment variables; see .env.example.

export const config = {
  // OpenAI-compatible model endpoint (any provider). In our run this points
  // at a local proxy in front of China Telecom's Xing4.1-Preview.
  modelBaseUrl: process.env.OMEGA_MODEL_BASE_URL ?? "http://127.0.0.1:18787/v1",
  model: process.env.OMEGA_MODEL ?? "Xing4.1-Preview",
  modelApiKey: process.env.OMEGA_MODEL_API_KEY ?? "dummy",

  // SonarQube Cloud (public project: issues are readable without a token).
  sonarHost: process.env.SONAR_HOST_URL ?? "https://sonarqube.us",
  sonarProjectKey: process.env.SONAR_PROJECT_KEY ?? "cbbcj_tech-debt-night-crew",
  sonarToken: process.env.SONAR_TOKEN ?? "",

  // Tirion headless CLI — the only agent allowed to change code.
  tirionBin: process.env.TIRION_BIN ?? `${process.env.HOME}/.local/bin/tirion`,
  tirionEnvKey: process.env.TIRION_ENV_KEY ?? "TELEAI_DUMMY_KEY",

  // How many issues one night shift attempts before writing the morning report.
  maxIssuesPerRun: Number(process.env.NIGHT_CREW_MAX_ISSUES ?? 30),
  // Pause between issues so the log reads like a real night shift and the
  // model endpoint is not hammered.
  pauseBetweenIssuesMs: Number(process.env.NIGHT_CREW_PAUSE_MS ?? 30_000),
};
