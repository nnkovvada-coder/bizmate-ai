export const PLAN_IDS = ['free', 'starter', 'pro'] as const;
export type PlanId = (typeof PLAN_IDS)[number];

export const TOOL_IDS = [
  'instagram_caption',
  'hashtag_generator',
  'whatsapp_promo',
  'reel_script',
  'content_calendar',
  'product_description',
  'campaign_ideas',
  'business_bio',
] as const;
export type ToolId = (typeof TOOL_IDS)[number];

export const LANGUAGE_IDS = ['english', 'hindi', 'telugu'] as const;
export type LanguageId = (typeof LANGUAGE_IDS)[number];

export const TONE_IDS = [
  'friendly',
  'professional',
  'warm_local',
  'persuasive',
  'festive',
  'minimal_editorial',
] as const;
export type ToneId = (typeof TONE_IDS)[number];

export const CURRENCY_IDS = ['INR', 'USD'] as const;
export type CurrencyId = (typeof CURRENCY_IDS)[number];

export interface ToolDefinition {
  id: ToolId;
  index: string;
  label: string;
  shortLabel: string;
  summary: string;
  deliverable: string;
  minPlan: PlanId;
  structured: boolean;
}

export const TOOL_CATALOG: readonly ToolDefinition[] = [
  {
    id: 'instagram_caption',
    index: '01',
    label: 'Instagram caption generator',
    shortLabel: 'Instagram captions',
    summary: 'Three ready-to-post captions with varied hooks, clean line breaks, and natural calls to action.',
    deliverable: '3 caption variations',
    minPlan: 'free',
    structured: true,
  },
  {
    id: 'hashtag_generator',
    index: '02',
    label: 'Hashtag generator',
    shortLabel: 'Hashtags',
    summary: 'Balanced sets grouped across broad discovery, niche category, local city, and branded tags.',
    deliverable: 'Grouped hashtag sets',
    minPlan: 'free',
    structured: false,
  },
  {
    id: 'whatsapp_promo',
    index: '03',
    label: 'WhatsApp promotional message',
    shortLabel: 'WhatsApp promos',
    summary: 'Crisp, respectful broadcast messages formatted for WhatsApp Business replies and repeat orders.',
    deliverable: '3 broadcast templates',
    minPlan: 'free',
    structured: true,
  },
  {
    id: 'reel_script',
    index: '04',
    label: 'Instagram Reel script',
    shortLabel: 'Reel scripts',
    summary: 'A timed 30-to-45 second shooting script with opening hook, visual shot list, voiceover, and on-screen text.',
    deliverable: 'Scene-by-scene script',
    minPlan: 'free',
    structured: true,
  },
  {
    id: 'content_calendar',
    index: '05',
    label: 'Social media content calendar',
    shortLabel: 'Content calendar',
    summary: 'A structured 7-day posting plan covering platform, format, topic, hook, best window, and next action.',
    deliverable: '7-day structured schedule',
    minPlan: 'pro',
    structured: true,
  },
  {
    id: 'product_description',
    index: '06',
    label: 'Product description generator',
    shortLabel: 'Product descriptions',
    summary: 'Clear catalog copy with a short summary, key buyer benefits, and practical detail bullets.',
    deliverable: 'Short & full listing copy',
    minPlan: 'free',
    structured: false,
  },
  {
    id: 'campaign_ideas',
    index: '07',
    label: 'Marketing campaign ideas',
    shortLabel: 'Campaign ideas',
    summary: 'Four practical low-budget promotion concepts tailored to local footfall, festivals, or online launches.',
    deliverable: '4 campaign briefs',
    minPlan: 'free',
    structured: false,
  },
  {
    id: 'business_bio',
    index: '08',
    label: 'Business bio generator',
    shortLabel: 'Business bios',
    summary: 'Concise profile bios for Instagram, WhatsApp Business, and Google Business Profile within character limits.',
    deliverable: '3 platform-sized bios',
    minPlan: 'free',
    structured: false,
  },
] as const;

export const TOOL_MAP: Record<ToolId, ToolDefinition> = Object.fromEntries(
  TOOL_CATALOG.map((tool) => [tool.id, tool]),
) as Record<ToolId, ToolDefinition>;

export interface LanguageDefinition {
  id: LanguageId;
  label: string;
  nativeLabel: string;
  htmlLang: string;
  minPlan: PlanId;
}

export const LANGUAGES: readonly LanguageDefinition[] = [
  { id: 'english', label: 'English', nativeLabel: 'English', htmlLang: 'en', minPlan: 'free' },
  { id: 'hindi', label: 'Hindi', nativeLabel: 'हिन्दी', htmlLang: 'hi', minPlan: 'free' },
  { id: 'telugu', label: 'Telugu', nativeLabel: 'తెలుగు', htmlLang: 'te', minPlan: 'free' },
] as const;

export const LANGUAGE_MAP: Record<LanguageId, LanguageDefinition> = Object.fromEntries(
  LANGUAGES.map((lang) => [lang.id, lang]),
) as Record<LanguageId, LanguageDefinition>;

export interface ToneDefinition {
  id: ToneId;
  label: string;
  hint: string;
}

export const TONES: readonly ToneDefinition[] = [
  { id: 'friendly', label: 'Friendly', hint: 'Approachable and conversational' },
  { id: 'professional', label: 'Professional', hint: 'Clear, calm, and trustworthy' },
  { id: 'warm_local', label: 'Warm & local', hint: 'Neighborhood shop hospitality' },
  { id: 'persuasive', label: 'Persuasive', hint: 'Action-focused for offers' },
  { id: 'festive', label: 'Festive', hint: 'Celebratory for seasonal drops' },
  { id: 'minimal_editorial', label: 'Minimal', hint: 'Short, restrained, refined' },
] as const;

export const TONE_MAP: Record<ToneId, ToneDefinition> = Object.fromEntries(
  TONES.map((tone) => [tone.id, tone]),
) as Record<ToneId, ToneDefinition>;

export const BUSINESS_CATEGORIES = [
  'Cafe & Restaurant',
  'Bakery & Home Kitchen',
  'Clothing & Handloom',
  'Beauty, Salon & Skincare',
  'Grocery & Organic Store',
  'Jewellery & Accessories',
  'Fitness, Yoga & Wellness',
  'Education & Coaching',
  'Freelance & Consulting',
  'Home Decor & Crafts',
  'Electronics & Repair',
  'Retail & Local Services',
  'Other',
] as const;

export interface PlanDefinition {
  id: PlanId;
  name: string;
  audience: string;
  priceInr: number;
  priceInrPaise: number;
  priceUsd: number;
  priceUsdCents: number;
  monthlyCredits: number;
  maxProfiles: number;
  allowedTools: readonly ToolId[];
  allowedLanguages: readonly LanguageId[];
  highlights: readonly string[];
}

export const PLAN_RANK: Record<PlanId, number> = {
  free: 0,
  starter: 1,
  pro: 2,
};

export const PLAN_CONFIG: Record<PlanId, PlanDefinition> = {
  free: {
    id: 'free',
    name: 'Free',
    audience: 'For testing your first campaign',
    priceInr: 0,
    priceInrPaise: 0,
    priceUsd: 0,
    priceUsdCents: 0,
    monthlyCredits: 5,
    maxProfiles: 1,
    allowedTools: [
      'instagram_caption',
      'hashtag_generator',
      'whatsapp_promo',
      'reel_script',
      'product_description',
      'campaign_ideas',
      'business_bio',
    ],
    allowedLanguages: ['english', 'hindi', 'telugu'],
    highlights: [
      '5 generations per month',
      'Instagram captions, WhatsApp promos & Reel scripts',
      'Hashtags, product descriptions, bios & campaign ideas',
      'English, Hindi & Telugu generation',
      '1 saved business profile & full history',
    ],
  },
  starter: {
    id: 'starter',
    name: 'Starter',
    audience: 'For local shops & solo founders',
    priceInr: 199,
    priceInrPaise: 19900,
    priceUsd: 4,
    priceUsdCents: 400,
    monthlyCredits: 50,
    maxProfiles: 1,
    allowedTools: [
      'instagram_caption',
      'hashtag_generator',
      'whatsapp_promo',
      'reel_script',
      'product_description',
      'campaign_ideas',
      'business_bio',
    ],
    allowedLanguages: ['english', 'hindi', 'telugu'],
    highlights: [
      '50 generations per month (10× Free allowance)',
      'Everything in Free',
      'Daily English, Hindi & Telugu campaigns',
      'WhatsApp broadcasts & Reel scripts at scale',
      '1 saved business profile & CSV/TXT/MD exports',
    ],
  },
  pro: {
    id: 'pro',
    name: 'Pro',
    audience: 'For growing brands & freelancers',
    priceInr: 499,
    priceInrPaise: 49900,
    priceUsd: 9,
    priceUsdCents: 900,
    monthlyCredits: 200,
    maxProfiles: 10,
    allowedTools: [
      'instagram_caption',
      'hashtag_generator',
      'whatsapp_promo',
      'reel_script',
      'content_calendar',
      'product_description',
      'campaign_ideas',
      'business_bio',
    ],
    allowedLanguages: ['english', 'hindi', 'telugu'],
    highlights: [
      '200 generations per month',
      'Everything in Starter',
      '7-day structured social content calendars',
      'Scene-by-scene Instagram Reel scripts',
      'Up to 10 saved business profiles',
    ],
  },
};

export function canAccessPlan(currentPlan: PlanId, requiredPlan: PlanId): boolean {
  return PLAN_RANK[currentPlan] >= PLAN_RANK[requiredPlan];
}

export function formatPlanPrice(plan: PlanDefinition, currency: CurrencyId): string {
  if (plan.priceInr === 0) return currency === 'INR' ? '₹0' : '$0';
  return currency === 'INR' ? `₹${plan.priceInr}` : `$${plan.priceUsd}`;
}

export function getCurrentPeriodKey(date: Date = new Date()): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

export interface CalendarDayItem {
  day: string;
  platform: string;
  format: string;
  topic: string;
  captionHook: string;
  bestTime: string;
  callToAction: string;
}

export interface ContentCalendarPayload {
  kind: 'content_calendar';
  summary: string;
  days: CalendarDayItem[];
}

export interface ReelSceneItem {
  timestamp: string;
  visual: string;
  spokenAudio: string;
  onScreenText: string;
}

export interface ReelScriptPayload {
  kind: 'reel_script';
  title: string;
  duration: string;
  hook: string;
  audioSuggestion: string;
  scenes: ReelSceneItem[];
  caption: string;
}

export interface CaptionVariationItem {
  style: string;
  caption: string;
  hashtags: string;
}

export interface InstagramCaptionsPayload {
  kind: 'instagram_caption';
  variations: CaptionVariationItem[];
}

export interface WhatsappMessageItem {
  label: string;
  message: string;
}

export interface WhatsappPromoPayload {
  kind: 'whatsapp_promo';
  messages: WhatsappMessageItem[];
}

export type StructuredOutput =
  | ContentCalendarPayload
  | ReelScriptPayload
  | InstagramCaptionsPayload
  | WhatsappPromoPayload;

export interface UserSummary {
  id: number;
  name: string;
  email: string;
  plan: PlanId;
  subscriptionStatus: 'active' | 'cancelled' | 'past_due';
  currentPeriodEnd: string | null;
  billingProvider: string | null;
  defaultLanguage: LanguageId;
  preferredCurrency: CurrencyId;
  role: 'user' | 'admin';
  isAdminSession: boolean;
  createdAt: string;
}

export interface UsageSummary {
  period: string;
  used: number;
  limit: number;
  remaining: number;
  totalAllTime: number;
}

export interface BusinessProfile {
  id: number;
  name: string;
  category: string;
  productOrService: string;
  targetAudience: string;
  location: string;
  defaultTone: ToneId;
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface GenerationRecord {
  id: number;
  tool: ToolId;
  businessName: string;
  businessCategory: string;
  productOrService: string;
  targetAudience: string;
  language: LanguageId;
  tone: ToneId;
  extraContext: string;
  outputText: string;
  structuredOutput: StructuredOutput | null;
  createdAt: string;
}

export interface PaymentRecord {
  id: number;
  provider: string;
  plan: PlanId;
  amount: number;
  currency: string;
  status: string;
  referenceId: string;
  note: string | null;
  createdAt: string;
}

export function isPlanId(value: unknown): value is PlanId {
  return typeof value === 'string' && (PLAN_IDS as readonly string[]).includes(value);
}

export function isToolId(value: unknown): value is ToolId {
  return typeof value === 'string' && (TOOL_IDS as readonly string[]).includes(value);
}

export function isLanguageId(value: unknown): value is LanguageId {
  return typeof value === 'string' && (LANGUAGE_IDS as readonly string[]).includes(value);
}

export function formatRelativeDate(iso: string): string {
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return '';
  const diffMs = Date.now() - parsed;
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(parsed).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function formatShortDate(iso: string | null): string {
  if (!iso) return '—';
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return '—';
  return new Date(parsed).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}
