import { Router, type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import {
  BUSINESS_CATEGORIES,
  CURRENCY_IDS,
  LANGUAGE_IDS,
  PLAN_CONFIG,
  PLAN_IDS,
  TONE_IDS,
  TOOL_IDS,
  TOOL_MAP,
  LANGUAGE_MAP,
  canAccessPlan,
  getCurrentPeriodKey,
  isPlanId,
  type BusinessProfile,
  type GenerationRecord,
  type PaymentRecord,
  type StructuredOutput,
  type ToneId,
  type ToolId,
  type LanguageId,
} from '../shared/catalog.ts';
import {
  db,
  getSetting,
  getUsageSummary,
  getUserById,
  pruneExpiredSessions,
  refundMonthlyCredit,
  reserveMonthlyCredit,
  resolveEffectivePlan,
  setSetting,
  toUserSummary,
  type DbUserRow,
} from './db.ts';
import {
  createRateLimiter,
  generateSessionToken,
  getEnvAdminPasscode,
  getSafeAppBaseUrl,
  hashPassword,
  sanitizeCsvCell,
  sha256Hex,
  timingSafeStringEqual,
  verifyPassword,
} from './security.ts';
import {
  GeminiServiceError,
  generateLivePreview,
  generateMarketingContent,
} from './gemini.ts';
import {
  adminAssignPlanTx,
  createRazorpayOrder,
  createStripeCheckoutSession,
  getBillingProviderStatus,
  verifyAndCaptureRazorpayCallback,
} from './billing.ts';

interface AuthContext {
  sessionId: number;
  user: DbUserRow;
  isAdminSession: boolean;
}

interface AuthedRequest extends Request {
  auth?: AuthContext;
}

const SESSION_TTL_MS = 24 * 60 * 60 * 1000;
const ADMIN_HASH_SETTING_KEY = 'admin_passcode_hash';

const authRateLimit = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 30,
  keyPrefix: 'auth',
  message: 'Too many authentication attempts. Please wait a few minutes and try again.',
});

const adminUnlockRateLimit = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
  keyPrefix: 'admin_unlock',
  message: 'Too many admin verification attempts. Please wait 15 minutes and try again.',
});

const generateRateLimit = createRateLimiter({
  windowMs: 60 * 1000,
  max: 20,
  keyPrefix: 'generate',
  message: 'Please slow down slightly before starting another generation.',
});

const previewRateLimit = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
  keyPrefix: 'preview',
  message: 'Preview limit reached for now. Create a free account to continue generating drafts.',
});

const stmtCreateSession = db.prepare(`
  INSERT INTO sessions (user_id, token_hash, is_admin, expires_at, created_at)
  VALUES (?, ?, ?, ?, ?)
`);
const stmtGetSessionByHash = db.prepare(`
  SELECT id, user_id, is_admin, expires_at FROM sessions WHERE token_hash = ?
`);
const stmtDeleteSessionById = db.prepare('DELETE FROM sessions WHERE id = ?');
const stmtDeleteUserSessions = db.prepare('DELETE FROM sessions WHERE user_id = ?');
const stmtSetSessionAdmin = db.prepare('UPDATE sessions SET is_admin = 1 WHERE id = ?');
const stmtFindUserByEmail = db.prepare('SELECT * FROM users WHERE email = ? COLLATE NOCASE');

function issueSession(userId: number, isAdmin = false): string {
  pruneExpiredSessions();
  const rawToken = generateSessionToken();
  const tokenHash = sha256Hex(rawToken);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS);
  stmtCreateSession.run(userId, tokenHash, isAdmin ? 1 : 0, expiresAt.toISOString(), now.toISOString());
  return rawToken;
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Please sign in to continue.' });
    return;
  }
  const rawToken = header.slice('Bearer '.length).trim();
  if (!rawToken || rawToken.length < 20) {
    res.status(401).json({ error: 'Invalid session token.' });
    return;
  }

  const session = stmtGetSessionByHash.get(sha256Hex(rawToken)) as
    | { id: number; user_id: number; is_admin: number; expires_at: string }
    | undefined;

  if (!session) {
    res.status(401).json({ error: 'Session expired. Please sign in again.' });
    return;
  }

  if (Date.parse(session.expires_at) <= Date.now()) {
    stmtDeleteSessionById.run(session.id);
    res.status(401).json({ error: 'Session expired. Please sign in again.' });
    return;
  }

  const user = getUserById(session.user_id);
  if (!user) {
    stmtDeleteSessionById.run(session.id);
    res.status(401).json({ error: 'Account not found.' });
    return;
  }

  req.auth = {
    sessionId: session.id,
    user,
    isAdminSession: session.is_admin === 1,
  };
  next();
}

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (!req.auth || !req.auth.isAdminSession) {
    res.status(403).json({ error: 'Admin verification is required for this action.' });
    return;
  }
  next();
}

function parsePositiveInt(raw: string | string[] | undefined): number | null {
  const val = Array.isArray(raw) ? raw[0] : raw;
  if (!val || !/^\d+$/.test(val)) return null;
  const num = Number(val);
  return Number.isSafeInteger(num) && num > 0 ? num : null;
}

function formatZodError(err: z.ZodError): string {
  const first = err.issues[0];
  return first ? first.message : 'Please check your input and try again.';
}

interface DbProfileRow {
  id: number;
  user_id: number;
  name: string;
  category: string;
  product_or_service: string;
  target_audience: string;
  location: string;
  default_tone: string;
  is_default: number;
  created_at: string;
  updated_at: string;
}

function mapProfile(row: DbProfileRow): BusinessProfile {
  return {
    id: row.id,
    name: row.name,
    category: row.category,
    productOrService: row.product_or_service,
    targetAudience: row.target_audience,
    location: row.location,
    defaultTone: (TONE_IDS as readonly string[]).includes(row.default_tone)
      ? (row.default_tone as ToneId)
      : 'friendly',
    isDefault: row.is_default === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

interface DbGenerationRow {
  id: number;
  tool: string;
  business_name: string;
  business_category: string;
  product_or_service: string;
  target_audience: string;
  language: string;
  tone: string;
  extra_context: string;
  output_text: string;
  structured_json: string | null;
  created_at: string;
}

function mapGeneration(row: DbGenerationRow): GenerationRecord {
  let structured: StructuredOutput | null = null;
  if (row.structured_json) {
    try {
      structured = JSON.parse(row.structured_json) as StructuredOutput;
    } catch {
      structured = null;
    }
  }
  return {
    id: row.id,
    tool: (TOOL_IDS as readonly string[]).includes(row.tool)
      ? (row.tool as ToolId)
      : 'instagram_caption',
    businessName: row.business_name,
    businessCategory: row.business_category,
    productOrService: row.product_or_service,
    targetAudience: row.target_audience,
    language: (LANGUAGE_IDS as readonly string[]).includes(row.language)
      ? (row.language as LanguageId)
      : 'english',
    tone: (TONE_IDS as readonly string[]).includes(row.tone) ? (row.tone as ToneId) : 'friendly',
    extraContext: row.extra_context,
    outputText: row.output_text,
    structuredOutput: structured,
    createdAt: row.created_at,
  };
}

interface DbPaymentRow {
  id: number;
  provider: string;
  plan: string;
  amount: number;
  currency: string;
  status: string;
  reference_id: string;
  note: string | null;
  created_at: string;
}

function mapPayment(row: DbPaymentRow): PaymentRecord {
  return {
    id: row.id,
    provider: row.provider,
    plan: isPlanId(row.plan) ? row.plan : 'free',
    amount: row.amount,
    currency: row.currency,
    status: row.status,
    referenceId: row.reference_id,
    note: row.note,
    createdAt: row.created_at,
  };
}

const signupSchema = z.object({
  name: z.string().trim().min(2, 'Enter your full name (at least 2 characters).').max(80),
  email: z.string().trim().toLowerCase().email('Enter a valid email address.').max(140),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters long.')
    .max(128, 'Password is too long.'),
});

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email address.').max(140),
  password: z.string().min(1, 'Enter your password.').max(128),
});

const updateProfileSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters.').max(80),
  defaultLanguage: z.enum(LANGUAGE_IDS),
  preferredCurrency: z.enum(CURRENCY_IDS),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Enter your current password.').max(128),
  newPassword: z.string().min(8, 'New password must be at least 8 characters.').max(128),
});

const businessProfileSchema = z.object({
  name: z.string().trim().min(2, 'Business name is required.').max(100),
  category: z
    .string()
    .trim()
    .min(2, 'Business category is required.')
    .max(80)
    .refine((val) => val.length <= 80, { message: 'Category is too long.' }),
  productOrService: z.string().trim().min(3, 'Describe your product or service.').max(400),
  targetAudience: z.string().trim().min(3, 'Describe your target audience.').max(240),
  location: z.string().trim().max(100).optional().default(''),
  defaultTone: z.enum(TONE_IDS).optional().default('friendly'),
  isDefault: z.boolean().optional().default(false),
});

const generateSchema = z.object({
  tool: z.enum(TOOL_IDS),
  businessName: z.string().trim().min(2, 'Enter your business name.').max(100),
  businessCategory: z.string().trim().min(2, 'Select or enter a business category.').max(80),
  productOrService: z.string().trim().min(3, 'Describe the product or service.').max(500),
  targetAudience: z.string().trim().min(3, 'Describe the target audience.').max(260),
  language: z.enum(LANGUAGE_IDS),
  tone: z.enum(TONE_IDS),
  extraContext: z.string().trim().max(500).optional().default(''),
});

const previewSchema = z.object({
  tool: z.enum(['instagram_caption', 'whatsapp_promo', 'reel_script']),
  language: z.enum(LANGUAGE_IDS),
  businessCategory: z.enum(BUSINESS_CATEGORIES),
  tone: z.enum(TONE_IDS).optional().default('friendly'),
  topic: z
    .string()
    .trim()
    .min(3, 'Enter a short product or offer topic (at least 3 characters).')
    .max(140, 'Keep the preview topic under 140 characters.'),
});

const checkoutSchema = z.object({
  plan: z.enum(['starter', 'pro']),
  provider: z.enum(['razorpay', 'stripe']),
  currency: z.enum(CURRENCY_IDS).optional().default('INR'),
});

const verifyRazorpaySchema = z.object({
  orderId: z.string().trim().min(5).max(80),
  paymentId: z.string().trim().min(5).max(80),
  signature: z.string().trim().min(10).max(200),
});

const adminPasscodeSchema = z.object({
  passcode: z
    .string()
    .min(10, 'Admin password must be at least 10 characters long.')
    .max(128),
});

const adminUnlockSchema = z.object({
  passcode: z.string().min(1, 'Enter the admin passcode.').max(128),
});

const adminPlanSchema = z.object({
  plan: z.enum(PLAN_IDS),
  note: z.string().trim().max(160).optional().default(''),
});

export function createApiRouter(): Router {
  const router = Router();

  router.get('/health', (_req, res) => {
    res.json({ ok: true, service: 'bizmate-ai' });
  });

  // ---- Public Live Preview (Strictly Rate-Limited, Zero Hardcoded Outputs) ----
  router.post('/preview', previewRateLimit, async (req, res) => {
    const parsed = previewSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: formatZodError(parsed.error) });
      return;
    }

    try {
      const preview = await generateLivePreview({
        tool: parsed.data.tool,
        language: parsed.data.language,
        businessCategory: parsed.data.businessCategory,
        tone: parsed.data.tone,
        topic: parsed.data.topic,
      });
      res.json({ preview });
    } catch (error) {
      if (error instanceof GeminiServiceError) {
        res.status(error.statusCode).json({ error: error.message });
        return;
      }
      console.error('Unexpected preview route error:', error);
      res.status(500).json({ error: 'Unable to generate a live preview right now.' });
    }
  });

  // ---- Auth ----
  router.post('/auth/signup', authRateLimit, (req, res) => {
    const parsed = signupSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: formatZodError(parsed.error) });
      return;
    }

    const { name, email, password } = parsed.data;
    const existing = stmtFindUserByEmail.get(email) as DbUserRow | undefined;
    if (existing) {
      res.status(409).json({ error: 'An account with this email already exists. Try signing in instead.' });
      return;
    }

    try {
      const now = new Date().toISOString();
      const passwordHash = hashPassword(password);
      const result = db
        .prepare(
          `INSERT INTO users (name, email, password_hash, plan, subscription_status, default_language, preferred_currency, role, created_at, updated_at)
           VALUES (?, ?, ?, 'free', 'active', 'english', 'INR', 'user', ?, ?)`,
        )
        .run(name, email, passwordHash, now, now);

      const userId = Number(result.lastInsertRowid);
      const user = getUserById(userId)!;
      const token = issueSession(userId, false);
      const summary = toUserSummary(user, false);
      const usage = getUsageSummary(userId, summary.plan);

      res.status(201).json({ token, user: summary, usage });
    } catch (error) {
      console.error('Signup error:', error);
      res.status(500).json({ error: 'Unable to create your account right now.' });
    }
  });

  router.post('/auth/login', authRateLimit, (req, res) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: formatZodError(parsed.error) });
      return;
    }

    const { email, password } = parsed.data;
    const user = stmtFindUserByEmail.get(email) as DbUserRow | undefined;
    if (!user || !verifyPassword(password, user.password_hash)) {
      res.status(401).json({ error: 'Incorrect email or password.' });
      return;
    }

    const token = issueSession(user.id, false);
    const summary = toUserSummary(user, false);
    const usage = getUsageSummary(user.id, summary.plan);
    res.json({ token, user: summary, usage });
  });

  router.post('/auth/logout', requireAuth, (req: AuthedRequest, res) => {
    stmtDeleteSessionById.run(req.auth!.sessionId);
    res.json({ ok: true });
  });

  router.get('/auth/me', requireAuth, (req: AuthedRequest, res) => {
    const { user, isAdminSession } = req.auth!;
    const summary = toUserSummary(user, isAdminSession);
    const usage = getUsageSummary(user.id, summary.plan);
    res.json({ user: summary, usage });
  });

  router.patch('/auth/profile', requireAuth, (req: AuthedRequest, res) => {
    const parsed = updateProfileSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: formatZodError(parsed.error) });
      return;
    }

    const { user, isAdminSession } = req.auth!;
    const effectivePlan = resolveEffectivePlan(user);
    if (!PLAN_CONFIG[effectivePlan].allowedLanguages.includes(parsed.data.defaultLanguage)) {
      res.status(403).json({
        error: `${LANGUAGE_MAP[parsed.data.defaultLanguage].label} defaults are available on Starter and Pro plans.`,
      });
      return;
    }

    const now = new Date().toISOString();
    db.prepare(
      `UPDATE users SET name = ?, default_language = ?, preferred_currency = ?, updated_at = ? WHERE id = ?`,
    ).run(parsed.data.name, parsed.data.defaultLanguage, parsed.data.preferredCurrency, now, user.id);

    const updated = getUserById(user.id)!;
    res.json({ user: toUserSummary(updated, isAdminSession) });
  });

  router.post('/auth/password', requireAuth, (req: AuthedRequest, res) => {
    const parsed = changePasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: formatZodError(parsed.error) });
      return;
    }

    const { user } = req.auth!;
    if (!verifyPassword(parsed.data.currentPassword, user.password_hash)) {
      res.status(401).json({ error: 'Current password is incorrect.' });
      return;
    }

    const newHash = hashPassword(parsed.data.newPassword);
    db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?').run(
      newHash,
      new Date().toISOString(),
      user.id,
    );
    // Rotate active sessions after password change.
    stmtDeleteUserSessions.run(user.id);
    const freshToken = issueSession(user.id, false);
    res.json({ ok: true, token: freshToken });
  });

  // ---- Dashboard ----
  router.get('/dashboard', requireAuth, (req: AuthedRequest, res) => {
    const { user, isAdminSession } = req.auth!;
    const summary = toUserSummary(user, isAdminSession);
    const usage = getUsageSummary(user.id, summary.plan);
    const recentRows = db
      .prepare('SELECT * FROM generations WHERE user_id = ? ORDER BY id DESC LIMIT 6')
      .all(user.id) as DbGenerationRow[];
    const profileCountRow = db
      .prepare('SELECT COUNT(*) AS count FROM business_profiles WHERE user_id = ?')
      .get(user.id) as { count: number };

    res.json({
      user: summary,
      usage,
      profileCount: profileCountRow.count,
      maxProfiles: PLAN_CONFIG[summary.plan].maxProfiles,
      recentGenerations: recentRows.map(mapGeneration),
    });
  });

  // ---- Business Profiles ----
  router.get('/profiles', requireAuth, (req: AuthedRequest, res) => {
    const rows = db
      .prepare('SELECT * FROM business_profiles WHERE user_id = ? ORDER BY is_default DESC, updated_at DESC')
      .all(req.auth!.user.id) as DbProfileRow[];
    const effectivePlan = resolveEffectivePlan(req.auth!.user);
    res.json({
      profiles: rows.map(mapProfile),
      maxProfiles: PLAN_CONFIG[effectivePlan].maxProfiles,
    });
  });

  const createProfileTx = db.transaction(
    (userId: number, maxProfiles: number, data: z.infer<typeof businessProfileSchema>) => {
      const countRow = db
        .prepare('SELECT COUNT(*) AS count FROM business_profiles WHERE user_id = ?')
        .get(userId) as { count: number };
      if (countRow.count >= maxProfiles) {
        return { error: 'LIMIT_REACHED' as const };
      }

      const now = new Date().toISOString();
      const shouldBeDefault = data.isDefault || countRow.count === 0;
      if (shouldBeDefault) {
        db.prepare('UPDATE business_profiles SET is_default = 0 WHERE user_id = ?').run(userId);
      }

      const info = db
        .prepare(
          `INSERT INTO business_profiles (user_id, name, category, product_or_service, target_audience, location, default_tone, is_default, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          userId,
          data.name,
          data.category,
          data.productOrService,
          data.targetAudience,
          data.location,
          data.defaultTone,
          shouldBeDefault ? 1 : 0,
          now,
          now,
        );

      const created = db
        .prepare('SELECT * FROM business_profiles WHERE id = ? AND user_id = ?')
        .get(Number(info.lastInsertRowid), userId) as DbProfileRow;
      return { profile: mapProfile(created) };
    },
  );

  router.post('/profiles', requireAuth, (req: AuthedRequest, res) => {
    const parsed = businessProfileSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: formatZodError(parsed.error) });
      return;
    }

    const effectivePlan = resolveEffectivePlan(req.auth!.user);
    const maxProfiles = PLAN_CONFIG[effectivePlan].maxProfiles;
    const result = createProfileTx.immediate(req.auth!.user.id, maxProfiles, parsed.data);

    if ('error' in result) {
      res.status(403).json({
        code: 'PROFILE_LIMIT_REACHED',
        error: `Your ${PLAN_CONFIG[effectivePlan].name} plan includes up to ${maxProfiles} business ${maxProfiles === 1 ? 'profile' : 'profiles'}. Upgrade to Pro to save up to 10 profiles.`,
      });
      return;
    }

    res.status(201).json({ profile: result.profile });
  });

  router.patch('/profiles/:id', requireAuth, (req: AuthedRequest, res) => {
    const profileId = parsePositiveInt(req.params.id);
    if (!profileId) {
      res.status(400).json({ error: 'Invalid profile ID.' });
      return;
    }

    const parsed = businessProfileSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: formatZodError(parsed.error) });
      return;
    }

    const userId = req.auth!.user.id;
    const existing = db
      .prepare('SELECT * FROM business_profiles WHERE id = ? AND user_id = ?')
      .get(profileId, userId) as DbProfileRow | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Business profile not found.' });
      return;
    }

    const now = new Date().toISOString();
    const updateTx = db.transaction(() => {
      if (parsed.data.isDefault) {
        db.prepare('UPDATE business_profiles SET is_default = 0 WHERE user_id = ?').run(userId);
      }
      db.prepare(
        `UPDATE business_profiles
         SET name = ?, category = ?, product_or_service = ?, target_audience = ?, location = ?, default_tone = ?, is_default = ?, updated_at = ?
         WHERE id = ? AND user_id = ?`,
      ).run(
        parsed.data.name,
        parsed.data.category,
        parsed.data.productOrService,
        parsed.data.targetAudience,
        parsed.data.location,
        parsed.data.defaultTone,
        parsed.data.isDefault ? 1 : existing.is_default,
        now,
        profileId,
        userId,
      );
    });
    updateTx();

    const updated = db
      .prepare('SELECT * FROM business_profiles WHERE id = ? AND user_id = ?')
      .get(profileId, userId) as DbProfileRow;
    res.json({ profile: mapProfile(updated) });
  });

  router.delete('/profiles/:id', requireAuth, (req: AuthedRequest, res) => {
    const profileId = parsePositiveInt(req.params.id);
    if (!profileId) {
      res.status(400).json({ error: 'Invalid profile ID.' });
      return;
    }

    const result = db
      .prepare('DELETE FROM business_profiles WHERE id = ? AND user_id = ?')
      .run(profileId, req.auth!.user.id);
    if (result.changes === 0) {
      res.status(404).json({ error: 'Business profile not found.' });
      return;
    }
    res.json({ ok: true });
  });

  // ---- AI Content Generation (Server-Side Plan & Atomic Quota Enforcement) ----
  router.post('/generate', requireAuth, generateRateLimit, async (req: AuthedRequest, res) => {
    const parsed = generateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: formatZodError(parsed.error) });
      return;
    }

    const user = req.auth!.user;
    const effectivePlan = resolveEffectivePlan(user);
    const planDef = PLAN_CONFIG[effectivePlan];
    const toolDef = TOOL_MAP[parsed.data.tool];
    const langDef = LANGUAGE_MAP[parsed.data.language];

    if (!canAccessPlan(effectivePlan, toolDef.minPlan)) {
      res.status(403).json({
        code: 'PLAN_REQUIRED',
        requiredPlan: toolDef.minPlan,
        error: `${toolDef.label} is included on the ${PLAN_CONFIG[toolDef.minPlan].name} plan and above.`,
      });
      return;
    }

    if (!canAccessPlan(effectivePlan, langDef.minPlan)) {
      res.status(403).json({
        code: 'PLAN_REQUIRED',
        requiredPlan: langDef.minPlan,
        error: `${langDef.label} generation is included on the ${PLAN_CONFIG[langDef.minPlan].name} plan and above.`,
      });
      return;
    }

    const reservation = reserveMonthlyCredit(user.id, effectivePlan);
    if (!reservation.ok) {
      const usage = getUsageSummary(user.id, effectivePlan);
      res.status(429).json({
        code: 'QUOTA_EXCEEDED',
        error: `You have used all ${planDef.monthlyCredits} monthly generations on your ${planDef.name} plan. Upgrade your plan to continue generating.`,
        usage,
      });
      return;
    }

    try {
      const generated = await generateMarketingContent({
        tool: parsed.data.tool,
        businessName: parsed.data.businessName,
        businessCategory: parsed.data.businessCategory,
        productOrService: parsed.data.productOrService,
        targetAudience: parsed.data.targetAudience,
        language: parsed.data.language,
        tone: parsed.data.tone,
        extraContext: parsed.data.extraContext,
      });

      const now = new Date().toISOString();
      const info = db
        .prepare(
          `INSERT INTO generations (user_id, tool, business_name, business_category, product_or_service, target_audience, language, tone, extra_context, output_text, structured_json, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          user.id,
          parsed.data.tool,
          parsed.data.businessName,
          parsed.data.businessCategory,
          parsed.data.productOrService,
          parsed.data.targetAudience,
          parsed.data.language,
          parsed.data.tone,
          parsed.data.extraContext,
          generated.outputText,
          generated.structuredOutput ? JSON.stringify(generated.structuredOutput) : null,
          now,
        );

      const saved = db
        .prepare('SELECT * FROM generations WHERE id = ? AND user_id = ?')
        .get(Number(info.lastInsertRowid), user.id) as DbGenerationRow;
      const usage = getUsageSummary(user.id, effectivePlan);

      res.status(201).json({
        generation: mapGeneration(saved),
        usage,
      });
    } catch (error) {
      refundMonthlyCredit(user.id, reservation.period);
      if (error instanceof GeminiServiceError) {
        res.status(error.statusCode).json({ error: error.message });
        return;
      }
      console.error('Unexpected generate route error:', error);
      res.status(500).json({ error: 'Content generation failed. Your credit was restored.' });
    }
  });

  // ---- Content History ----
  router.get('/generations', requireAuth, (req: AuthedRequest, res) => {
    const userId = req.auth!.user.id;
    const toolFilter = typeof req.query.tool === 'string' ? req.query.tool.trim() : '';
    const langFilter = typeof req.query.language === 'string' ? req.query.language.trim() : '';
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';

    const conditions = ['user_id = ?'];
    const params: unknown[] = [userId];

    if (toolFilter && (TOOL_IDS as readonly string[]).includes(toolFilter)) {
      conditions.push('tool = ?');
      params.push(toolFilter);
    }
    if (langFilter && (LANGUAGE_IDS as readonly string[]).includes(langFilter)) {
      conditions.push('language = ?');
      params.push(langFilter);
    }
    if (q) {
      const like = `%${q.slice(0, 100)}%`;
      conditions.push('(business_name LIKE ? OR product_or_service LIKE ? OR output_text LIKE ?)');
      params.push(like, like, like);
    }

    const sql = `SELECT * FROM generations WHERE ${conditions.join(' AND ')} ORDER BY id DESC LIMIT 100`;
    const rows = db.prepare(sql).all(...params) as DbGenerationRow[];
    res.json({ generations: rows.map(mapGeneration) });
  });

  router.get('/generations/export.csv', requireAuth, (req: AuthedRequest, res) => {
    const rows = db
      .prepare('SELECT * FROM generations WHERE user_id = ? ORDER BY id DESC LIMIT 500')
      .all(req.auth!.user.id) as DbGenerationRow[];

    const header = [
      'Created At',
      'Tool',
      'Business Name',
      'Category',
      'Product or Service',
      'Audience',
      'Language',
      'Tone',
      'Output',
    ]
      .map(sanitizeCsvCell)
      .join(',');

    const lines = rows.map((row) =>
      [
        row.created_at,
        row.tool,
        row.business_name,
        row.business_category,
        row.product_or_service,
        row.target_audience,
        row.language,
        row.tone,
        row.output_text,
      ]
        .map(sanitizeCsvCell)
        .join(','),
    );

    const csv = `\uFEFF${header}\r\n${lines.join('\r\n')}`;
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="bizmate-ai-history.csv"');
    res.send(csv);
  });

  router.get('/generations/:id', requireAuth, (req: AuthedRequest, res) => {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid generation ID.' });
      return;
    }
    const row = db
      .prepare('SELECT * FROM generations WHERE id = ? AND user_id = ?')
      .get(id, req.auth!.user.id) as DbGenerationRow | undefined;
    if (!row) {
      res.status(404).json({ error: 'Generation not found.' });
      return;
    }
    res.json({ generation: mapGeneration(row) });
  });

  router.delete('/generations/:id', requireAuth, (req: AuthedRequest, res) => {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid generation ID.' });
      return;
    }
    const result = db
      .prepare('DELETE FROM generations WHERE id = ? AND user_id = ?')
      .run(id, req.auth!.user.id);
    if (result.changes === 0) {
      res.status(404).json({ error: 'Generation not found.' });
      return;
    }
    res.json({ ok: true });
  });

  // ---- Billing & Subscription ----
  router.get('/billing/status', requireAuth, (req: AuthedRequest, res) => {
    const { user, isAdminSession } = req.auth!;
    const summary = toUserSummary(user, isAdminSession);
    const usage = getUsageSummary(user.id, summary.plan);
    const paymentRows = db
      .prepare('SELECT * FROM payments WHERE user_id = ? ORDER BY id DESC LIMIT 30')
      .all(user.id) as DbPaymentRow[];
    const baseUrl = getSafeAppBaseUrl(req);

    res.json({
      user: summary,
      usage,
      providers: getBillingProviderStatus(),
      webhookUrls: {
        razorpay: `${baseUrl}/api/webhooks/razorpay`,
        stripe: `${baseUrl}/api/webhooks/stripe`,
      },
      payments: paymentRows.map(mapPayment),
    });
  });

  router.post('/billing/checkout', requireAuth, async (req: AuthedRequest, res) => {
    const parsed = checkoutSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: formatZodError(parsed.error) });
      return;
    }

    const user = req.auth!.user;
    try {
      if (parsed.data.provider === 'razorpay') {
        const order = await createRazorpayOrder(user, parsed.data.plan);
        res.json(order);
        return;
      }
      const baseUrl = getSafeAppBaseUrl(req);
      const session = await createStripeCheckoutSession(
        user,
        parsed.data.plan,
        parsed.data.currency,
        baseUrl,
      );
      res.json(session);
    } catch (error) {
      const code = error instanceof Error ? error.message : '';
      if (code === 'RAZORPAY_NOT_CONFIGURED') {
        res.status(503).json({
          code: 'PROVIDER_NOT_CONFIGURED',
          error:
            'Razorpay is not configured yet. Add RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, and RAZORPAY_WEBHOOK_SECRET in server environment secrets.',
        });
        return;
      }
      if (code === 'STRIPE_NOT_CONFIGURED') {
        res.status(503).json({
          code: 'PROVIDER_NOT_CONFIGURED',
          error:
            'Stripe is not configured yet. Add STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET in server environment secrets.',
        });
        return;
      }
      res.status(502).json({
        error: error instanceof Error ? error.message : 'Unable to start checkout right now.',
      });
    }
  });

  router.post('/billing/verify-razorpay', requireAuth, async (req: AuthedRequest, res) => {
    const parsed = verifyRazorpaySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: formatZodError(parsed.error) });
      return;
    }

    const result = await verifyAndCaptureRazorpayCallback({
      userId: req.auth!.user.id,
      orderId: parsed.data.orderId,
      paymentId: parsed.data.paymentId,
      signature: parsed.data.signature,
    });

    if (!result.ok) {
      const status = result.status === 'invalid_signature' || result.status === 'mismatch' ? 400 : 202;
      res.status(status).json(result);
      return;
    }

    const refreshed = getUserById(req.auth!.user.id)!;
    const summary = toUserSummary(refreshed, req.auth!.isAdminSession);
    res.json({
      ...result,
      user: summary,
      usage: getUsageSummary(refreshed.id, summary.plan),
    });
  });

  router.post('/billing/cancel', requireAuth, (req: AuthedRequest, res) => {
    const user = req.auth!.user;
    const effective = resolveEffectivePlan(user);
    if (effective === 'free') {
      res.status(400).json({ error: 'Your account is already on the Free plan.' });
      return;
    }
    const now = new Date().toISOString();
    db.prepare(
      `UPDATE users SET subscription_status = 'cancelled', updated_at = ? WHERE id = ?`,
    ).run(now, user.id);

    const updated = getUserById(user.id)!;
    res.json({
      ok: true,
      user: toUserSummary(updated, req.auth!.isAdminSession),
      message: 'Renewal cancelled. Your current plan stays active until the end of the billing period.',
    });
  });

  // ---- Admin Status, One-Time Claim & Unlock ----
  router.get('/admin/status', requireAuth, (req: AuthedRequest, res) => {
    const envConfigured = Boolean(getEnvAdminPasscode());
    const claimedHash = getSetting(ADMIN_HASH_SETTING_KEY);
    const mode = envConfigured ? 'env' : claimedHash ? 'claimed' : 'unclaimed';

    res.json({
      isAdminSession: req.auth!.isAdminSession,
      mode,
      canClaim: mode === 'unclaimed',
    });
  });

  const claimAdminTx = db.transaction((passcodeHash: string, userId: number, sessionId: number) => {
    const existing = getSetting(ADMIN_HASH_SETTING_KEY);
    if (existing) {
      return false;
    }
    setSetting(ADMIN_HASH_SETTING_KEY, passcodeHash);
    db.prepare("UPDATE users SET role = 'admin', updated_at = ? WHERE id = ?").run(
      new Date().toISOString(),
      userId,
    );
    stmtSetSessionAdmin.run(sessionId);
    return true;
  });

  router.post('/admin/claim', requireAuth, adminUnlockRateLimit, (req: AuthedRequest, res) => {
    if (getEnvAdminPasscode()) {
      res.status(403).json({ error: 'Admin access is already configured via server environment secret.' });
      return;
    }
    const parsed = adminPasscodeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: formatZodError(parsed.error) });
      return;
    }

    const hash = hashPassword(parsed.data.passcode);
    const claimed = claimAdminTx.immediate(hash, req.auth!.user.id, req.auth!.sessionId);
    if (!claimed) {
      res.status(409).json({ error: 'Admin password has already been claimed. Enter it to unlock.' });
      return;
    }

    const updated = getUserById(req.auth!.user.id)!;
    res.status(201).json({ ok: true, user: toUserSummary(updated, true) });
  });

  router.post('/admin/unlock', requireAuth, adminUnlockRateLimit, (req: AuthedRequest, res) => {
    const parsed = adminUnlockSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: formatZodError(parsed.error) });
      return;
    }

    const envPasscode = getEnvAdminPasscode();
    let valid = false;
    if (envPasscode) {
      valid = timingSafeStringEqual(parsed.data.passcode, envPasscode);
    } else {
      const storedHash = getSetting(ADMIN_HASH_SETTING_KEY);
      if (!storedHash) {
        res.status(409).json({ error: 'No admin password has been set up yet.' });
        return;
      }
      valid = verifyPassword(parsed.data.passcode, storedHash);
    }

    if (!valid) {
      res.status(401).json({ error: 'Incorrect admin passcode.' });
      return;
    }

    stmtSetSessionAdmin.run(req.auth!.sessionId);
    const updated = getUserById(req.auth!.user.id)!;
    res.json({ ok: true, user: toUserSummary(updated, true) });
  });

  // ---- Admin Operations ----
  router.get('/admin/overview', requireAuth, requireAdmin, (_req: AuthedRequest, res) => {
    const period = getCurrentPeriodKey();
    const userCount = (db.prepare('SELECT COUNT(*) AS count FROM users').get() as { count: number }).count;
    const paidCount = (
      db
        .prepare("SELECT COUNT(*) AS count FROM users WHERE plan IN ('starter', 'pro') AND subscription_status != 'past_due'")
        .get() as { count: number }
    ).count;
    const totalGenerations = (
      db.prepare('SELECT COUNT(*) AS count FROM generations').get() as { count: number }
    ).count;
    const monthGenerations = (
      db
        .prepare('SELECT COALESCE(SUM(used_count), 0) AS total FROM monthly_usage WHERE period = ?')
        .get(period) as { total: number }
    ).total;
    const verifiedInrPaise = (
      db
        .prepare("SELECT COALESCE(SUM(amount), 0) AS total FROM payments WHERE status = 'paid' AND currency = 'INR'")
        .get() as { total: number }
    ).total;
    const verifiedUsdCents = (
      db
        .prepare("SELECT COALESCE(SUM(amount), 0) AS total FROM payments WHERE status = 'paid' AND currency = 'USD'")
        .get() as { total: number }
    ).total;

    const planBreakdown = db
      .prepare('SELECT plan, COUNT(*) AS count FROM users GROUP BY plan')
      .all() as Array<{ plan: string; count: number }>;

    const toolBreakdown = db
      .prepare('SELECT tool, COUNT(*) AS count FROM generations GROUP BY tool ORDER BY count DESC')
      .all() as Array<{ tool: string; count: number }>;

    const languageBreakdown = db
      .prepare('SELECT language, COUNT(*) AS count FROM generations GROUP BY language ORDER BY count DESC')
      .all() as Array<{ language: string; count: number }>;

    const users = db
      .prepare(
        `SELECT
           u.id, u.name, u.email, u.plan, u.subscription_status, u.current_period_end, u.billing_provider, u.created_at,
           COALESCE(mu.used_count, 0) AS month_used,
           (SELECT COUNT(*) FROM generations g WHERE g.user_id = u.id) AS total_generations,
           (SELECT COUNT(*) FROM business_profiles bp WHERE bp.user_id = u.id) AS profile_count
         FROM users u
         LEFT JOIN monthly_usage mu ON mu.user_id = u.id AND mu.period = ?
         ORDER BY u.id DESC
         LIMIT 200`,
      )
      .all(period) as Array<{
      id: number;
      name: string;
      email: string;
      plan: string;
      subscription_status: string;
      current_period_end: string | null;
      billing_provider: string | null;
      created_at: string;
      month_used: number;
      total_generations: number;
      profile_count: number;
    }>;

    const recentPayments = db
      .prepare(
        `SELECT p.id, p.provider, p.plan, p.amount, p.currency, p.status, p.reference_id, p.note, p.created_at, u.email AS user_email
         FROM payments p
         INNER JOIN users u ON u.id = p.user_id
         ORDER BY p.id DESC
         LIMIT 25`,
      )
      .all();

    const recentActivity = db
      .prepare(
        `SELECT g.id, g.tool, g.language, g.business_name, g.created_at, u.email AS user_email
         FROM generations g
         INNER JOIN users u ON u.id = g.user_id
         ORDER BY g.id DESC
         LIMIT 20`,
      )
      .all();

    res.json({
      period,
      metrics: {
        userCount,
        paidCount,
        totalGenerations,
        monthGenerations,
        verifiedRevenueInr: Math.round(verifiedInrPaise / 100),
        verifiedRevenueUsd: Number((verifiedUsdCents / 100).toFixed(2)),
      },
      planBreakdown,
      toolBreakdown,
      languageBreakdown,
      users: users.map((row) => {
        const effPlan = resolveEffectivePlan(row);
        return {
          id: row.id,
          name: row.name,
          email: row.email,
          plan: effPlan,
          subscriptionStatus: effPlan === 'free' ? 'active' : row.subscription_status,
          currentPeriodEnd: row.current_period_end,
          billingProvider: row.billing_provider,
          monthUsed: row.month_used,
          monthLimit: PLAN_CONFIG[effPlan].monthlyCredits,
          totalGenerations: row.total_generations,
          profileCount: row.profile_count,
          createdAt: row.created_at,
        };
      }),
      recentPayments,
      recentActivity,
    });
  });

  router.patch('/admin/users/:id/plan', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const targetId = parsePositiveInt(req.params.id);
    if (!targetId) {
      res.status(400).json({ error: 'Invalid user ID.' });
      return;
    }
    const parsed = adminPlanSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: formatZodError(parsed.error) });
      return;
    }

    const target = getUserById(targetId);
    if (!target) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    adminAssignPlanTx.immediate({
      targetUserId: targetId,
      plan: parsed.data.plan,
      adminEmail: req.auth!.user.email,
      note: parsed.data.note,
    });

    res.json({ ok: true });
  });

  router.post('/admin/users/:id/reset-usage', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const targetId = parsePositiveInt(req.params.id);
    if (!targetId) {
      res.status(400).json({ error: 'Invalid user ID.' });
      return;
    }
    const target = getUserById(targetId);
    if (!target) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    const period = getCurrentPeriodKey();
    db.prepare(
      `INSERT INTO monthly_usage (user_id, period, used_count, updated_at)
       VALUES (?, ?, 0, ?)
       ON CONFLICT (user_id, period) DO UPDATE SET used_count = 0, updated_at = excluded.updated_at`,
    ).run(targetId, period, new Date().toISOString());

    res.json({ ok: true });
  });

  // Expose valid categories if a client ever requests metadata
  router.get('/catalog', (_req, res) => {
    res.json({ categories: BUSINESS_CATEGORIES });
  });

  return router;
}
