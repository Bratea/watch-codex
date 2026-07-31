import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { requireBearer } from "./auth.js";
import { type QuotaSettings, SQLiteStore } from "./db.js";
import { currentLondonWeekWindow } from "./time.js";

const isoDateString = z.string().datetime({ offset: true });

const usageEventSchema = z.object({
  event_id: z.string().trim().min(8).max(200),
  timestamp: isoDateString.optional(),
  amount: z.number().int().min(1).max(100000).default(1),
  model: z.string().trim().max(100).optional(),
  metadata: z.record(z.unknown()).optional()
});

const usagePushSchema = z.object({
  events: z.array(usageEventSchema).min(1).max(100)
});

const percentageWindowSchema = z.object({
  used_percentage: z.number().int().min(0).max(100),
  reset_at: isoDateString.nullable().optional()
});

const quotaSnapshotSchema = z.object({
  source: z.string().trim().min(1).max(100),
  observed_at: isoDateString,
  plan_type: z.string().trim().max(50).nullable().optional(),
  balance_usd: z.string().trim().max(50).nullable().optional(),
  subscription_ends_at: isoDateString.nullable().optional(),
  reset_credits_available: z.number().int().min(0).max(1000000).nullable().optional(),
  five_hour: percentageWindowSchema.nullable().optional(),
  weekly: percentageWindowSchema.nullable().optional()
}).strict();

const settingsSchema = z.object({
  five_hour_limit: z.number().int().min(0).max(100000000).optional(),
  weekly_limit: z.number().int().min(0).max(100000000).optional(),
  subscription_ends_at: isoDateString.nullable().optional(),
  low_quota_threshold: z.number().min(0).max(1).optional(),
  expiry_reminder_days: z.number().int().min(0).max(365).optional()
}).strict();

function remaining(limit: number, used: number): number {
  return Math.max(limit - used, 0);
}

function clampPercentage(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

function lowQuota(limit: number, remainingValue: number, threshold: number): boolean {
  if (limit <= 0) {
    return false;
  }
  return remainingValue / limit <= threshold;
}

function subscriptionDaysLeft(settings: QuotaSettings, now: Date): number | null {
  return daysLeftUntil(settings.subscription_ends_at, now);
}

function daysLeftUntil(value: string | null | undefined, now: Date): number | null {
  if (!value) {
    return null;
  }
  const expiresAt = new Date(value);
  const msLeft = expiresAt.getTime() - now.getTime();
  return Math.max(Math.ceil(msLeft / (24 * 60 * 60 * 1000)), 0);
}

function buildAlerts(args: {
  settings: QuotaSettings;
  fiveHourRemaining: number;
  weeklyRemaining: number;
  daysLeft: number | null;
}): Array<{ type: string; message: string }> {
  const alerts: Array<{ type: string; message: string }> = [];
  if (lowQuota(args.settings.five_hour_limit, args.fiveHourRemaining, args.settings.low_quota_threshold)) {
    alerts.push({ type: "five_hour_low", message: "Five-hour quota is low." });
  }
  if (lowQuota(args.settings.weekly_limit, args.weeklyRemaining, args.settings.low_quota_threshold)) {
    alerts.push({ type: "weekly_low", message: "Weekly quota is low." });
  }
  if (args.daysLeft !== null && args.daysLeft <= args.settings.expiry_reminder_days) {
    alerts.push({ type: "subscription_expiring", message: "Subscription expiry reminder is active." });
  }
  return alerts;
}

export function registerRoutes(
  app: FastifyInstance,
  store: SQLiteStore,
  tokens: { serverUploadToken: string; watchReadToken: string }
): void {
  app.get("/api/health", async () => ({
    ok: true,
    service: "codex-quota-monitor",
    time: new Date().toISOString()
  }));

  app.post(
    "/api/usage/push",
    { preHandler: requireBearer(tokens.serverUploadToken) },
    async (request, reply) => {
      const parsed = usagePushSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: "invalid_payload", details: parsed.error.flatten() });
      }

      const inserted = store.insertUsageEvents(parsed.data.events);
      return {
        accepted: parsed.data.events.length,
        inserted,
        duplicates: parsed.data.events.length - inserted
      };
    }
  );

  app.post(
    "/api/quota/snapshot",
    { preHandler: requireBearer(tokens.serverUploadToken) },
    async (request, reply) => {
      const parsed = quotaSnapshotSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: "invalid_payload", details: parsed.error.flatten() });
      }

      const snapshot = store.upsertQuotaSnapshot(parsed.data);
      return {
        ok: true,
        source: snapshot.source,
        observed_at: snapshot.observed_at
      };
    }
  );

  app.get(
    "/api/quota",
    { preHandler: requireBearer(tokens.watchReadToken) },
    async () => {
      const now = new Date();
      const nowIso = now.toISOString();
      const settings = store.getSettings();
      const snapshot = store.getQuotaSnapshot();
      if (snapshot && (snapshot.five_hour_used_percentage !== null || snapshot.weekly_used_percentage !== null)) {
        const fiveHourUsed = clampPercentage(snapshot.five_hour_used_percentage ?? 0);
        const weeklyUsed = clampPercentage(snapshot.weekly_used_percentage ?? 0);
        const fiveHourRemaining = remaining(100, fiveHourUsed);
        const weeklyRemaining = remaining(100, weeklyUsed);
        const subscriptionEndsAt = snapshot.subscription_ends_at || settings.subscription_ends_at;
        const daysLeft = daysLeftUntil(subscriptionEndsAt, now);
        const fiveHourResetAt = snapshot.five_hour_reset_at || nowIso;
        const weeklyResetAt = snapshot.weekly_reset_at || nowIso;
        const warnings = {
          five_hour_low: lowQuota(100, fiveHourRemaining, settings.low_quota_threshold),
          weekly_low: lowQuota(100, weeklyRemaining, settings.low_quota_threshold),
          subscription_expiring: daysLeft !== null && daysLeft <= settings.expiry_reminder_days
        };

        return {
          now: nowIso,
          source: snapshot.source,
          observed_at: snapshot.observed_at,
          plan_type: snapshot.plan_type,
          balance_usd: snapshot.balance_usd,
          reset_credits_available: snapshot.reset_credits_available,
          five_hour: {
            limit: 100,
            used: fiveHourUsed,
            remaining: fiveHourRemaining,
            reset_at: fiveHourResetAt
          },
          weekly: {
            limit: 100,
            used: weeklyUsed,
            remaining: weeklyRemaining,
            reset_at: weeklyResetAt,
            timezone: "Codex"
          },
          subscription: {
            ends_at: subscriptionEndsAt,
            days_left: daysLeft
          },
          warnings,
          alerts: buildAlerts({
            settings: {
              ...settings,
              five_hour_limit: 100,
              weekly_limit: 100
            },
            fiveHourRemaining,
            weeklyRemaining,
            daysLeft
          })
        };
      }

      const fiveHourStart = new Date(now.getTime() - 5 * 60 * 60 * 1000);
      const weeklyWindow = currentLondonWeekWindow(now);

      const fiveHourUsed = store.sumUsageBetween(fiveHourStart.toISOString(), nowIso);
      const earliestFiveHour = store.earliestUsageBetween(fiveHourStart.toISOString(), nowIso);
      const weeklyUsed = store.sumUsageBetween(weeklyWindow.start.toISOString(), nowIso);

      const fiveHourRemaining = remaining(settings.five_hour_limit, fiveHourUsed);
      const weeklyRemaining = remaining(settings.weekly_limit, weeklyUsed);
      const daysLeft = subscriptionDaysLeft(settings, now);
      const fiveHourResetAt = earliestFiveHour
        ? new Date(new Date(earliestFiveHour).getTime() + 5 * 60 * 60 * 1000)
        : now;

      const warnings = {
        five_hour_low: lowQuota(settings.five_hour_limit, fiveHourRemaining, settings.low_quota_threshold),
        weekly_low: lowQuota(settings.weekly_limit, weeklyRemaining, settings.low_quota_threshold),
        subscription_expiring: daysLeft !== null && daysLeft <= settings.expiry_reminder_days
      };

      return {
        now: nowIso,
        five_hour: {
          limit: settings.five_hour_limit,
          used: fiveHourUsed,
          remaining: fiveHourRemaining,
          reset_at: fiveHourResetAt.toISOString()
        },
        weekly: {
          limit: settings.weekly_limit,
          used: weeklyUsed,
          remaining: weeklyRemaining,
          reset_at: weeklyWindow.resetAt.toISOString(),
          timezone: "Europe/London"
        },
        subscription: {
          ends_at: settings.subscription_ends_at,
          days_left: daysLeft
        },
        warnings,
        alerts: buildAlerts({ settings, fiveHourRemaining, weeklyRemaining, daysLeft })
      };
    }
  );

  app.post(
    "/api/settings",
    { preHandler: requireBearer(tokens.serverUploadToken) },
    async (request, reply) => {
      const parsed = settingsSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: "invalid_payload", details: parsed.error.flatten() });
      }

      return {
        settings: store.updateSettings(parsed.data)
      };
    }
  );
}
