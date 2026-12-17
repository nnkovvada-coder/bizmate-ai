import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import {
  PLAN_CONFIG,
  getCurrentPeriodKey,
  isLanguageId,
  isPlanId,
  type CurrencyId,
  type LanguageId,
  type PlanId,
  type UsageSummary,
  type UserSummary,
} from '../shared/catalog.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_PATH = path.resolve(DATA_DIR, 'bizmate.db');

if (!DB_PATH.startsWith(DATA_DIR + path.sep)) {
  throw new Error('Resolved database path escapes data directory.');
}

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
}

export const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.pragma('busy_timeout = 5000');

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    plan TEXT NOT NULL DEFAULT 'free' CHECK (plan IN ('free', 'starter', 'pro')),
    subscription_status TEXT NOT NULL DEFAULT 'active' CHECK (subscription_status IN ('active', 'cancelled', 'past_due')),
    current_period_end TEXT,
    billing_provider TEXT,
    default_language TEXT NOT NULL DEFAULT 'english',
    preferred_currency TEXT NOT NULL DEFAULT 'INR' CHECK (preferred_currency IN ('INR', 'USD')),
    role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    is_admin INTEGER NOT NULL DEFAULT 0,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_sessions_token_hash ON sessions(token_hash);
  CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);

  CREATE TABLE IF NOT EXISTS business_profiles (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    category TEXT NOT NULL,
    product_or_service TEXT NOT NULL,
    target_audience TEXT NOT NULL,
    location TEXT NOT NULL DEFAULT '',
    default_tone TEXT NOT NULL DEFAULT 'friendly',
    is_default INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_profiles_user_id ON business_profiles(user_id);

  CREATE TABLE IF NOT EXISTS monthly_usage (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    period TEXT NOT NULL,
    used_count INTEGER NOT NULL DEFAULT 0 CHECK (used_count >= 0),
    updated_at TEXT NOT NULL,
    PRIMARY KEY (user_id, period)
  );

  CREATE TABLE IF NOT EXISTS generations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    tool TEXT NOT NULL,
    business_name TEXT NOT NULL,
    business_category TEXT NOT NULL,
    product_or_service TEXT NOT NULL,
    target_audience TEXT NOT NULL,
    language TEXT NOT NULL,
    tone TEXT NOT NULL,
    extra_context TEXT NOT NULL DEFAULT '',
    output_text TEXT NOT NULL,
    structured_json TEXT,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_generations_user_created ON generations(user_id, created_at DESC);

  CREATE TABLE IF NOT EXISTS payments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    provider TEXT NOT NULL,
    plan TEXT NOT NULL CHECK (plan IN ('free', 'starter', 'pro')),
    amount INTEGER NOT NULL,
    currency TEXT NOT NULL,
    status TEXT NOT NULL,
    reference_id TEXT NOT NULL UNIQUE,
    note TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_payments_user_id ON payments(user_id, created_at DESC);

  CREATE TABLE IF NOT EXISTS webhook_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    provider TEXT NOT NULL,
    event_id TEXT NOT NULL,
    event_type TEXT NOT NULL,
    processed_at TEXT NOT NULL,
    UNIQUE (provider, event_id)
  );

  CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
`);

export interface DbUserRow {
  id: number;
  name: string;
  email: string;
  password_hash: string;
  plan: string;
  subscription_status: string;
  current_period_end: string | null;
  billing_provider: string | null;
  default_language: string;
  preferred_currency: string;
  role: string;
  created_at: string;
  updated_at: string;
}

export function resolveEffectivePlan(row: Pick<DbUserRow, 'plan' | 'subscription_status' | 'current_period_end'>): PlanId {
  if (!isPlanId(row.plan) || row.plan === 'free') return 'free';
  if (row.subscription_status === 'past_due') return 'free';
  if (row.current_period_end) {
    const expiry = Date.parse(row.current_period_end);
    if (!Number.isNaN(expiry) && expiry < Date.now()) {
      return 'free';
    }
  }
  return row.plan;
}

export function toUserSummary(row: DbUserRow, isAdminSession: boolean): UserSummary {
  const effectivePlan = resolveEffectivePlan(row);
  const status =
    row.subscription_status === 'cancelled' || row.subscription_status === 'past_due'
      ? row.subscription_status
      : 'active';
  const defaultLanguage: LanguageId = isLanguageId(row.default_language)
    ? row.default_language
    : 'english';
  const preferredCurrency: CurrencyId = row.preferred_currency === 'USD' ? 'USD' : 'INR';

  return {
    id: row.id,
    name: row.name,
    email: row.email,
    plan: effectivePlan,
    subscriptionStatus: effectivePlan === 'free' ? 'active' : status,
    currentPeriodEnd: effectivePlan === 'free' ? null : row.current_period_end,
    billingProvider: effectivePlan === 'free' ? null : row.billing_provider,
    defaultLanguage,
    preferredCurrency,
    role: row.role === 'admin' ? 'admin' : 'user',
    isAdminSession,
    createdAt: row.created_at,
  };
}

const stmtGetUserById = db.prepare('SELECT * FROM users WHERE id = ?');
const stmtGetMonthlyUsage = db.prepare(
  'SELECT used_count FROM monthly_usage WHERE user_id = ? AND period = ?',
);
const stmtGetTotalGenerations = db.prepare(
  'SELECT COUNT(*) AS count FROM generations WHERE user_id = ?',
);
const stmtEnsureUsageRow = db.prepare(`
  INSERT INTO monthly_usage (user_id, period, used_count, updated_at)
  VALUES (?, ?, 0, ?)
  ON CONFLICT (user_id, period) DO NOTHING
`);
const stmtIncrementUsage = db.prepare(`
  UPDATE monthly_usage
  SET used_count = used_count + 1, updated_at = ?
  WHERE user_id = ? AND period = ? AND used_count < ?
`);
const stmtRefundUsage = db.prepare(`
  UPDATE monthly_usage
  SET used_count = CASE WHEN used_count > 0 THEN used_count - 1 ELSE 0 END, updated_at = ?
  WHERE user_id = ? AND period = ?
`);

export function getUserById(userId: number): DbUserRow | undefined {
  return stmtGetUserById.get(userId) as DbUserRow | undefined;
}

export function getUsageSummary(userId: number, plan: PlanId): UsageSummary {
  const period = getCurrentPeriodKey();
  const limit = PLAN_CONFIG[plan].monthlyCredits;
  const row = stmtGetMonthlyUsage.get(userId, period) as { used_count: number } | undefined;
  const used = row?.used_count ?? 0;
  const totalRow = stmtGetTotalGenerations.get(userId) as { count: number } | undefined;
  return {
    period,
    used,
    limit,
    remaining: Math.max(0, limit - used),
    totalAllTime: totalRow?.count ?? 0,
  };
}

const reserveCreditTx = db.transaction((userId: number, limit: number, period: string) => {
  const now = new Date().toISOString();
  stmtEnsureUsageRow.run(userId, period, now);
  const result = stmtIncrementUsage.run(now, userId, period, limit);
  return result.changes === 1;
});

export function reserveMonthlyCredit(userId: number, plan: PlanId): { ok: boolean; period: string } {
  const period = getCurrentPeriodKey();
  const limit = PLAN_CONFIG[plan].monthlyCredits;
  const ok = reserveCreditTx.immediate(userId, limit, period);
  return { ok, period };
}

export function refundMonthlyCredit(userId: number, period: string): void {
  stmtRefundUsage.run(new Date().toISOString(), userId, period);
}

const stmtGetSetting = db.prepare('SELECT value FROM app_settings WHERE key = ?');
const stmtSetSetting = db.prepare(`
  INSERT INTO app_settings (key, value, updated_at)
  VALUES (?, ?, ?)
  ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
`);

export function getSetting(key: string): string | null {
  const row = stmtGetSetting.get(key) as { value: string } | undefined;
  return row ? row.value : null;
}

export function setSetting(key: string, value: string): void {
  stmtSetSetting.run(key, value, new Date().toISOString());
}

const stmtPruneExpiredSessions = db.prepare('DELETE FROM sessions WHERE expires_at <= ?');
export function pruneExpiredSessions(): void {
  stmtPruneExpiredSessions.run(new Date().toISOString());
}
