import fs from "node:fs";
import path from "node:path";
import initSqlJs, { type Database as SqlJsDatabase } from "sql.js";

export type QuotaSettings = {
  five_hour_limit: number;
  weekly_limit: number;
  subscription_ends_at: string | null;
  low_quota_threshold: number;
  expiry_reminder_days: number;
};

export type UsageEventInput = {
  event_id: string;
  timestamp?: string;
  amount: number;
  model?: string;
  metadata?: Record<string, unknown>;
};

export type QuotaSnapshotInput = {
  source: string;
  observed_at: string;
  plan_type?: string | null;
  balance_usd?: string | null;
  subscription_ends_at?: string | null;
  reset_credits_available?: number | null;
  five_hour?: {
    used_percentage: number;
    reset_at?: string | null;
  } | null;
  weekly?: {
    used_percentage: number;
    reset_at?: string | null;
  } | null;
};

export type QuotaSnapshot = Required<Pick<QuotaSnapshotInput, "source" | "observed_at">> & {
  plan_type: string | null;
  balance_usd: string | null;
  subscription_ends_at: string | null;
  reset_credits_available: number | null;
  five_hour_used_percentage: number | null;
  five_hour_reset_at: string | null;
  weekly_used_percentage: number | null;
  weekly_reset_at: string | null;
};

const defaultSettings: QuotaSettings = {
  five_hour_limit: 100,
  weekly_limit: 1000,
  subscription_ends_at: null,
  low_quota_threshold: 0.15,
  expiry_reminder_days: 7
};

export class SQLiteStore {
  private constructor(
    private readonly databasePath: string,
    private readonly db: SqlJsDatabase
  ) {}

  static async open(databasePath: string): Promise<SQLiteStore> {
    fs.mkdirSync(path.dirname(databasePath), { recursive: true });

    const SQL = await initSqlJs({
      locateFile: (file) => path.join(process.cwd(), "node_modules", "sql.js", "dist", file)
    });
    const db = fs.existsSync(databasePath)
      ? new SQL.Database(fs.readFileSync(databasePath))
      : new SQL.Database();

    const store = new SQLiteStore(databasePath, db);
    store.migrate();
    store.ensureDefaultSettings();
    store.save();
    return store;
  }

  close(): void {
    this.save();
    this.db.close();
  }

  getSettings(): QuotaSettings {
    const row = this.first(`
      SELECT five_hour_limit, weekly_limit, subscription_ends_at, low_quota_threshold, expiry_reminder_days
      FROM quota_settings
      WHERE id = 1
    `);
    if (!row) {
      throw new Error("quota settings row is missing");
    }

    return {
      five_hour_limit: Number(row.five_hour_limit),
      weekly_limit: Number(row.weekly_limit),
      subscription_ends_at: row.subscription_ends_at === null ? null : String(row.subscription_ends_at),
      low_quota_threshold: Number(row.low_quota_threshold),
      expiry_reminder_days: Number(row.expiry_reminder_days)
    };
  }

  updateSettings(patch: Partial<QuotaSettings>): QuotaSettings {
    const next = { ...this.getSettings(), ...patch };
    this.run(`
      UPDATE quota_settings
      SET five_hour_limit = ?,
          weekly_limit = ?,
          subscription_ends_at = ?,
          low_quota_threshold = ?,
          expiry_reminder_days = ?,
          updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
      WHERE id = 1
    `, [
      next.five_hour_limit,
      next.weekly_limit,
      next.subscription_ends_at,
      next.low_quota_threshold,
      next.expiry_reminder_days
    ]);
    this.save();
    return this.getSettings();
  }

  insertUsageEvents(events: UsageEventInput[]): number {
    let inserted = 0;
    this.db.run("BEGIN");
    try {
      for (const event of events) {
        this.run(`
          INSERT OR IGNORE INTO usage_events (event_id, created_at, amount, model, metadata_json)
          VALUES (?, ?, ?, ?, ?)
        `, [
          event.event_id,
          event.timestamp || new Date().toISOString(),
          event.amount,
          event.model || null,
          event.metadata ? JSON.stringify(event.metadata) : null
        ]);
        inserted += this.db.getRowsModified();
      }
      this.db.run("COMMIT");
      this.save();
      return inserted;
    } catch (error) {
      this.db.run("ROLLBACK");
      throw error;
    }
  }

  sumUsageBetween(start: string, end: string): number {
    const row = this.first(`
      SELECT COALESCE(SUM(amount), 0) AS used
      FROM usage_events
      WHERE created_at >= ? AND created_at <= ?
    `, [start, end]);
    return Number(row?.used || 0);
  }

  earliestUsageBetween(start: string, end: string): string | null {
    const row = this.first(`
      SELECT created_at
      FROM usage_events
      WHERE created_at >= ? AND created_at <= ?
      ORDER BY created_at ASC
      LIMIT 1
    `, [start, end]);
    return typeof row?.created_at === "string" ? row.created_at : null;
  }

  upsertQuotaSnapshot(snapshot: QuotaSnapshotInput): QuotaSnapshot {
    this.run(`
      INSERT INTO quota_snapshots (
        id, source, observed_at, plan_type, balance_usd, reset_credits_available,
        subscription_ends_at,
        five_hour_used_percentage, five_hour_reset_at,
        weekly_used_percentage, weekly_reset_at
      )
      VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        source = excluded.source,
        observed_at = excluded.observed_at,
        plan_type = excluded.plan_type,
        balance_usd = excluded.balance_usd,
        reset_credits_available = excluded.reset_credits_available,
        subscription_ends_at = excluded.subscription_ends_at,
        five_hour_used_percentage = excluded.five_hour_used_percentage,
        five_hour_reset_at = excluded.five_hour_reset_at,
        weekly_used_percentage = excluded.weekly_used_percentage,
        weekly_reset_at = excluded.weekly_reset_at,
        updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
    `, [
      snapshot.source,
      snapshot.observed_at,
      snapshot.plan_type ?? null,
      snapshot.balance_usd ?? null,
      snapshot.reset_credits_available ?? null,
      snapshot.subscription_ends_at ?? null,
      snapshot.five_hour?.used_percentage ?? null,
      snapshot.five_hour?.reset_at ?? null,
      snapshot.weekly?.used_percentage ?? null,
      snapshot.weekly?.reset_at ?? null
    ]);
    this.save();
    const saved = this.getQuotaSnapshot();
    if (!saved) {
      throw new Error("quota snapshot row is missing after upsert");
    }
    return saved;
  }

  getQuotaSnapshot(): QuotaSnapshot | null {
    const row = this.first(`
      SELECT source, observed_at, plan_type, balance_usd, subscription_ends_at, reset_credits_available,
             five_hour_used_percentage, five_hour_reset_at,
             weekly_used_percentage, weekly_reset_at
      FROM quota_snapshots
      WHERE id = 1
    `);
    if (!row) {
      return null;
    }

    const nullableNumber = (value: unknown): number | null => {
      if (value === null || value === undefined) {
        return null;
      }
      return Number(value);
    };

    return {
      source: String(row.source),
      observed_at: String(row.observed_at),
      plan_type: row.plan_type === null ? null : String(row.plan_type),
      balance_usd: row.balance_usd === null ? null : String(row.balance_usd),
      subscription_ends_at: row.subscription_ends_at === null ? null : String(row.subscription_ends_at),
      reset_credits_available: nullableNumber(row.reset_credits_available),
      five_hour_used_percentage: nullableNumber(row.five_hour_used_percentage),
      five_hour_reset_at: row.five_hour_reset_at === null ? null : String(row.five_hour_reset_at),
      weekly_used_percentage: nullableNumber(row.weekly_used_percentage),
      weekly_reset_at: row.weekly_reset_at === null ? null : String(row.weekly_reset_at)
    };
  }

  private migrate(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS usage_events (
        event_id TEXT PRIMARY KEY,
        created_at TEXT NOT NULL,
        amount INTEGER NOT NULL CHECK (amount > 0),
        model TEXT,
        metadata_json TEXT,
        inserted_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
      );

      CREATE INDEX IF NOT EXISTS idx_usage_events_created_at
        ON usage_events (created_at);

      CREATE TABLE IF NOT EXISTS quota_settings (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        five_hour_limit INTEGER NOT NULL CHECK (five_hour_limit >= 0),
        weekly_limit INTEGER NOT NULL CHECK (weekly_limit >= 0),
        subscription_ends_at TEXT,
        low_quota_threshold REAL NOT NULL CHECK (low_quota_threshold >= 0 AND low_quota_threshold <= 1),
        expiry_reminder_days INTEGER NOT NULL CHECK (expiry_reminder_days >= 0),
        updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
      );

      CREATE TABLE IF NOT EXISTS quota_snapshots (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        source TEXT NOT NULL,
        observed_at TEXT NOT NULL,
        plan_type TEXT,
        balance_usd TEXT,
        subscription_ends_at TEXT,
        reset_credits_available INTEGER,
        five_hour_used_percentage INTEGER CHECK (
          five_hour_used_percentage IS NULL OR
          (five_hour_used_percentage >= 0 AND five_hour_used_percentage <= 100)
        ),
        five_hour_reset_at TEXT,
        weekly_used_percentage INTEGER CHECK (
          weekly_used_percentage IS NULL OR
          (weekly_used_percentage >= 0 AND weekly_used_percentage <= 100)
        ),
        weekly_reset_at TEXT,
        updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
      );
    `);

    try {
      this.db.exec("ALTER TABLE quota_snapshots ADD COLUMN subscription_ends_at TEXT;");
    } catch {
      // Existing databases already have this column.
    }
  }

  private ensureDefaultSettings(): void {
    this.run(`
      INSERT OR IGNORE INTO quota_settings (
        id, five_hour_limit, weekly_limit, subscription_ends_at,
        low_quota_threshold, expiry_reminder_days
      )
      VALUES (1, ?, ?, ?, ?, ?)
    `, [
      defaultSettings.five_hour_limit,
      defaultSettings.weekly_limit,
      defaultSettings.subscription_ends_at,
      defaultSettings.low_quota_threshold,
      defaultSettings.expiry_reminder_days
    ]);
  }

  private run(sql: string, params: unknown[] = []): void {
    const statement = this.db.prepare(sql);
    try {
      statement.run(params as never[]);
    } finally {
      statement.free();
    }
  }

  private first(sql: string, params: unknown[] = []): Record<string, unknown> | undefined {
    const statement = this.db.prepare(sql);
    try {
      statement.bind(params as never[]);
      return statement.step() ? statement.getAsObject() : undefined;
    } finally {
      statement.free();
    }
  }

  private save(): void {
    fs.writeFileSync(this.databasePath, Buffer.from(this.db.export()));
  }
}
