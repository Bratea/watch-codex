import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

type AgentConfig = {
  server_url: string;
  upload_token: string;
  interval_seconds: number;
  codex?: {
    enabled?: boolean;
    codex_home?: string;
    prefer_remote?: boolean;
    subscription_ends_at?: string | null;
  };
  mock?: {
    enabled?: boolean;
    min_amount?: number;
    max_amount?: number;
    model?: string;
  };
};

type UsageEvent = {
  event_id: string;
  timestamp: string;
  amount: number;
  model?: string;
  metadata?: Record<string, unknown>;
};

type AgentState = {
  uploaded_event_ids: string[];
  pending_events: UsageEvent[];
  last_run_at: string | null;
};

type CodexUsageWindow = {
  used_percentage: number;
  reset_at: string | null;
};

type CodexSnapshot = {
  source: string;
  observed_at: string;
  plan_type?: string | null;
  balance_usd?: string | null;
  subscription_ends_at?: string | null;
  reset_credits_available?: number | null;
  five_hour?: CodexUsageWindow | null;
  weekly?: CodexUsageWindow | null;
};

type LocalRateLimitCandidate = {
  timestampMs: number;
  sourceFile: string;
  primary: unknown;
  secondary: unknown;
  planType: string | null;
  balanceUsd: string | null;
};

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const agentRoot = path.resolve(currentDir, "..");
const configPath = process.env.AGENT_CONFIG_PATH || path.join(agentRoot, "config.json");
const statePath = process.env.AGENT_STATE_PATH || path.join(agentRoot, "state.json");
const maxUploadedIds = 5000;
const usageEndpoint = "https://chatgpt.com/backend-api/wham/usage";

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function readJsonFile<T>(targetPath: string, fallback?: T): Promise<T> {
  try {
    return JSON.parse(await fs.readFile(targetPath, "utf8")) as T;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT" && fallback !== undefined) {
      return fallback;
    }
    throw error;
  }
}

async function writeJsonFile(targetPath: string, value: unknown): Promise<void> {
  await fs.mkdir(path.dirname(targetPath), { recursive: true });
  await fs.writeFile(targetPath, `${JSON.stringify(value, null, 2)}\n`, "utf8");
}

function validateConfig(config: AgentConfig): void {
  if (!config.server_url || !config.upload_token) {
    throw new Error("agent/config.json must include server_url and upload_token");
  }
  if (!Number.isInteger(config.interval_seconds) || config.interval_seconds < 5) {
    throw new Error("interval_seconds must be an integer of at least 5");
  }
}

function initialState(): AgentState {
  return {
    uploaded_event_ids: [],
    pending_events: [],
    last_run_at: null
  };
}

function randomInt(min: number, max: number): number {
  const low = Math.ceil(min);
  const high = Math.floor(max);
  return Math.floor(Math.random() * (high - low + 1)) + low;
}

function generateMockEvent(config: AgentConfig): UsageEvent {
  const mock = config.mock || {};
  const minAmount = mock.min_amount ?? 1;
  const maxAmount = mock.max_amount ?? 4;
  const timestamp = new Date().toISOString();
  return {
    event_id: `mock_${timestamp}_${crypto.randomUUID()}`,
    timestamp,
    amount: randomInt(minAmount, maxAmount),
    model: mock.model || "codex",
    metadata: {
      source: "mock-agent"
    }
  };
}

function getCodexHome(config: AgentConfig): string {
  return config.codex?.codex_home || process.env.CODEX_HOME || path.join(os.homedir(), ".codex");
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" ? value as Record<string, unknown> : null;
}

function asNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function asString(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function clampPercentage(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

function epochSecondsToIso(value: unknown): string | null {
  const seconds = asNumber(value);
  if (seconds === null) {
    return null;
  }
  return new Date(seconds * 1000).toISOString();
}

function normalizeWindow(value: unknown): CodexUsageWindow | null {
  const window = asRecord(value);
  const usedPercent = asNumber(window?.used_percent);
  if (usedPercent === null) {
    return null;
  }
  return {
    used_percentage: clampPercentage(usedPercent),
    reset_at: epochSecondsToIso(window?.reset_at ?? window?.resets_at)
  };
}

function normalizeBalance(value: unknown): string | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    return String(value);
  }
  return asString(value);
}

function normalizeDateLike(value: unknown): string | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    const millis = value > 10_000_000_000 ? value : value * 1000;
    const date = new Date(millis);
    return Number.isFinite(date.getTime()) ? date.toISOString() : null;
  }
  if (typeof value === "string" && value.trim().length > 0) {
    const millis = Date.parse(value);
    return Number.isFinite(millis) ? new Date(millis).toISOString() : null;
  }
  return null;
}

function extractSubscriptionEndsAt(value: unknown, depth = 0): string | null {
  if (depth > 5) {
    return null;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = extractSubscriptionEndsAt(item, depth + 1);
      if (found) {
        return found;
      }
    }
    return null;
  }

  const record = asRecord(value);
  if (!record) {
    return null;
  }

  for (const [key, child] of Object.entries(record)) {
    const normalizedKey = key.toLowerCase();
    const looksLikeSubscriptionEnd =
      normalizedKey.includes("subscription") ||
      normalizedKey.includes("expires") ||
      normalizedKey.includes("expire") ||
      normalizedKey.includes("current_period_end") ||
      normalizedKey.includes("period_end");

    if (looksLikeSubscriptionEnd) {
      const direct = normalizeDateLike(child);
      if (direct) {
        return direct;
      }
    }
  }

  for (const child of Object.values(record)) {
    const found = extractSubscriptionEndsAt(child, depth + 1);
    if (found) {
      return found;
    }
  }
  return null;
}

function configuredSubscriptionEndsAt(config: AgentConfig): string | null {
  return normalizeDateLike(config.codex?.subscription_ends_at);
}

async function readAuth(codexHome: string): Promise<Record<string, unknown> | null> {
  try {
    return await readJsonFile<Record<string, unknown>>(path.join(codexHome, "auth.json"));
  } catch {
    return null;
  }
}

function accessTokenFromAuth(auth: Record<string, unknown> | null): string | null {
  const tokens = asRecord(auth?.tokens);
  return asString(tokens?.access_token);
}

async function fetchRemoteCodexSnapshot(config: AgentConfig, codexHome: string): Promise<CodexSnapshot | null> {
  const accessToken = accessTokenFromAuth(await readAuth(codexHome));
  if (!accessToken) {
    return null;
  }

  try {
    const response = await fetch(usageEndpoint, {
      headers: {
        "Authorization": `Bearer ${accessToken}`,
        "OAI-Language": "zh-CN",
        "originator": "Codex Desktop"
      },
      signal: AbortSignal.timeout(5000)
    });
    if (!response.ok) {
      return null;
    }

    const body = asRecord(await response.json());
    const rateLimit = asRecord(body?.rate_limit);
    const credits = asRecord(body?.credits);
    const resetCredits = asRecord(body?.rate_limit_reset_credits);
    const fiveHour = normalizeWindow(rateLimit?.primary_window);
    const weekly = normalizeWindow(rateLimit?.secondary_window);
    const resetCreditCount = asNumber(resetCredits?.available_count);

    if (!fiveHour && !weekly && resetCreditCount === null) {
      return null;
    }

    return {
      source: "codex_wham_usage",
      observed_at: new Date().toISOString(),
      plan_type: asString(body?.plan_type),
      balance_usd: normalizeBalance(credits?.balance),
      subscription_ends_at: extractSubscriptionEndsAt(body) || configuredSubscriptionEndsAt(config),
      reset_credits_available: resetCreditCount === null ? null : Math.max(0, Math.round(resetCreditCount)),
      five_hour: fiveHour,
      weekly
    };
  } catch {
    return null;
  }
}

async function listJsonlFiles(rootDirs: string[]): Promise<string[]> {
  const files: string[] = [];
  const stack = [...rootDirs];
  while (stack.length > 0) {
    const current = stack.pop();
    if (!current) {
      continue;
    }

    let entries: Array<import("node:fs").Dirent>;
    try {
      entries = await fs.readdir(current, { withFileTypes: true });
    } catch {
      continue;
    }

    for (const entry of entries) {
      const fullPath = path.join(current, entry.name);
      if (entry.isDirectory()) {
        stack.push(fullPath);
      } else if (entry.isFile() && entry.name.endsWith(".jsonl")) {
        files.push(fullPath);
      }
    }
  }
  return files;
}

function eventTimestampMs(event: Record<string, unknown>): number {
  const timestamp = asString(event.timestamp);
  if (!timestamp) {
    return 0;
  }
  const millis = Date.parse(timestamp);
  return Number.isFinite(millis) ? millis : 0;
}

async function readLatestRateLimitFromFile(filePath: string): Promise<LocalRateLimitCandidate | null> {
  let raw = "";
  try {
    raw = await fs.readFile(filePath, "utf8");
  } catch {
    return null;
  }

  const lines = raw.trim().split("\n");
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    try {
      const event = asRecord(JSON.parse(lines[index]));
      const payload = asRecord(event?.payload);
      const rateLimits = asRecord(payload?.rate_limits);
      const primary = rateLimits?.primary;
      const secondary = rateLimits?.secondary;
      if (!normalizeWindow(primary) && !normalizeWindow(secondary)) {
        continue;
      }
      const credits = asRecord(rateLimits?.credits);
      return {
        timestampMs: event ? eventTimestampMs(event) : 0,
        sourceFile: filePath,
        primary,
        secondary,
        planType: asString(rateLimits?.plan_type),
        balanceUsd: normalizeBalance(credits?.balance)
      };
    } catch {
      // Ignore partial lines while Codex is writing the session file.
    }
  }
  return null;
}

async function readLocalCodexSnapshot(config: AgentConfig, codexHome: string): Promise<CodexSnapshot | null> {
  const files = await listJsonlFiles([
    path.join(codexHome, "sessions"),
    path.join(codexHome, "archived_sessions")
  ]);

  let latest: LocalRateLimitCandidate | null = null;
  for (const file of files) {
    const candidate = await readLatestRateLimitFromFile(file);
    if (!candidate) {
      continue;
    }
    if (!latest || candidate.timestampMs > latest.timestampMs) {
      latest = candidate;
    }
  }

  if (!latest) {
    return null;
  }

  return {
    source: "codex_local_sessions",
    observed_at: new Date().toISOString(),
    plan_type: latest.planType,
    balance_usd: latest.balanceUsd,
    subscription_ends_at: configuredSubscriptionEndsAt(config),
    reset_credits_available: null,
    five_hour: normalizeWindow(latest.primary),
    weekly: normalizeWindow(latest.secondary)
  };
}

async function collectCodexSnapshot(config: AgentConfig): Promise<CodexSnapshot | null> {
  const configuredEndsAt = configuredSubscriptionEndsAt(config);
  const codexHome = getCodexHome(config);
  if (config.codex?.prefer_remote !== false) {
    const remote = await fetchRemoteCodexSnapshot(config, codexHome);
    if (remote) {
      remote.subscription_ends_at = configuredEndsAt || remote.subscription_ends_at || null;
      return remote;
    }
  }
  const local = await readLocalCodexSnapshot(config, codexHome);
  if (local) {
    local.subscription_ends_at = configuredEndsAt || local.subscription_ends_at || null;
  }
  return local;
}

async function pushSnapshot(config: AgentConfig, snapshot: CodexSnapshot): Promise<void> {
  const url = new URL("/api/quota/snapshot", config.server_url);
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${config.upload_token}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(snapshot)
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`snapshot push failed with HTTP ${response.status}: ${text.slice(0, 200)}`);
  }
}

async function pushEvents(config: AgentConfig, events: UsageEvent[]): Promise<{ inserted: number; duplicates: number }> {
  const url = new URL("/api/usage/push", config.server_url);
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${config.upload_token}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ events })
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`push failed with HTTP ${response.status}: ${text.slice(0, 200)}`);
  }

  return await response.json() as { inserted: number; duplicates: number };
}

function dedupePending(state: AgentState): UsageEvent[] {
  const uploaded = new Set(state.uploaded_event_ids);
  const seen = new Set<string>();
  const deduped: UsageEvent[] = [];
  for (const event of state.pending_events) {
    if (uploaded.has(event.event_id) || seen.has(event.event_id)) {
      continue;
    }
    seen.add(event.event_id);
    deduped.push(event);
  }
  return deduped.slice(0, 100);
}

async function pushMockEvents(config: AgentConfig): Promise<void> {
  const state = await readJsonFile<AgentState>(statePath, initialState());
  state.pending_events.push(generateMockEvent(config));

  const batch = dedupePending(state);
  if (batch.length === 0) {
    state.last_run_at = new Date().toISOString();
    await writeJsonFile(statePath, state);
    console.log(`[${state.last_run_at}] no new events to upload`);
    return;
  }

  const result = await pushEvents(config, batch);
  const uploadedIds = new Set([...state.uploaded_event_ids, ...batch.map((event) => event.event_id)]);
  state.uploaded_event_ids = Array.from(uploadedIds).slice(-maxUploadedIds);
  state.pending_events = state.pending_events.filter((event) => !uploadedIds.has(event.event_id));
  state.last_run_at = new Date().toISOString();
  await writeJsonFile(statePath, state);

  console.log(
    `[${state.last_run_at}] uploaded ${batch.length} mock event(s), inserted ${result.inserted}, duplicates ${result.duplicates}`
  );
}

async function runOnce(config: AgentConfig): Promise<void> {
  if (config.codex?.enabled !== false) {
    const snapshot = await collectCodexSnapshot(config);
    if (snapshot) {
      await pushSnapshot(config, snapshot);
      const five = snapshot.five_hour ? `${snapshot.five_hour.used_percentage}% used` : "no 5h data";
      const week = snapshot.weekly ? `${snapshot.weekly.used_percentage}% used` : "no weekly data";
      console.log(`[${snapshot.observed_at}] pushed ${snapshot.source}: 5h ${five}, weekly ${week}`);
      return;
    }
    console.log(`[${new Date().toISOString()}] no Codex quota snapshot found`);
  }

  if (config.mock?.enabled !== false) {
    await pushMockEvents(config);
  }
}

async function main(): Promise<void> {
  const config = await readJsonFile<AgentConfig>(configPath);
  validateConfig(config);

  if (process.env.AGENT_RUN_ONCE === "1") {
    await runOnce(config);
    return;
  }

  console.log(`codex-quota-monitor agent started; pushing every ${config.interval_seconds}s`);
  for (;;) {
    try {
      await runOnce(config);
    } catch (error) {
      console.error(`[${new Date().toISOString()}] ${error instanceof Error ? error.message : String(error)}`);
    }
    await sleep(config.interval_seconds * 1000);
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
