import { useState, type FormEvent } from 'react';
import { ArrowRight, Check, Copy, RotateCw } from 'lucide-react';
import {
  BUSINESS_CATEGORIES,
  LANGUAGES,
  PLAN_CONFIG,
  TONES,
  TOOL_CATALOG,
  type LanguageId,
  type ToneId,
} from '../shared/catalog.ts';
import { ApiError, apiFetch } from '../lib/api.ts';
import { copyTextToClipboard } from '../lib/clipboard.ts';
import { Link } from '../lib/router.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { PublicHeader } from '../components/PublicHeader.tsx';
import { PricingSection } from '../components/PricingSection.tsx';
import { EditorialImage, MEDIA } from '../lib/media.tsx';

type PreviewToolId = 'whatsapp_promo' | 'instagram_caption' | 'reel_script';

interface LivePreviewData {
  tool: PreviewToolId;
  language: LanguageId;
  businessCategory: string;
  tone: ToneId;
  topic: string;
  headline: string;
  content: string;
  generatedAt: string;
}

const PREVIEW_TOOLS: ReadonlyArray<{ id: PreviewToolId; label: string }> = [
  { id: 'instagram_caption', label: 'Instagram caption' },
  { id: 'whatsapp_promo', label: 'WhatsApp promo' },
  { id: 'reel_script', label: 'Reel script' },
];

export function LandingPage() {
  const { user, showToast } = useAuth();
  const [previewLang, setPreviewLang] = useState<LanguageId>('english');
  const [previewTool, setPreviewTool] = useState<PreviewToolId>('whatsapp_promo');
  const [previewCategory, setPreviewCategory] = useState<string>('Clothing & Handloom');
  const [previewTone, setPreviewTone] = useState<ToneId>('warm_local');
  const [previewTopic, setPreviewTopic] = useState('');
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewCache, setPreviewCache] = useState<Partial<Record<string, LivePreviewData>>>({});
  const [copiedPreview, setCopiedPreview] = useState(false);

  const previewLangMeta = LANGUAGES.find((l) => l.id === previewLang)!;
  const previewKey = `${previewTool}:${previewLang}`;
  const activePreview = previewCache[previewKey] ?? null;

  const handleRunPreview = async (event: FormEvent) => {
    event.preventDefault();
    setPreviewError(null);
    const trimmedTopic = previewTopic.trim();
    if (trimmedTopic.length < 3) {
      setPreviewError('Enter a short product or offer topic to generate a live preview.');
      return;
    }

    setPreviewLoading(true);
    try {
      const res = await apiFetch<{ preview: LivePreviewData }>('/api/preview', {
        method: 'POST',
        auth: false,
        timeoutMs: 90000,
        body: {
          tool: previewTool,
          language: previewLang,
          businessCategory: previewCategory,
          tone: previewTone,
          topic: trimmedTopic,
        },
      });
      setPreviewCache((prev) => ({
        ...prev,
        [`${res.preview.tool}:${res.preview.language}`]: res.preview,
      }));
    } catch (err) {
      setPreviewError(
        err instanceof ApiError ? err.message : 'Unable to generate a live preview right now.',
      );
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleCopyPreview = async () => {
    if (!activePreview) return;
    const ok = await copyTextToClipboard(activePreview.content);
    if (ok) {
      setCopiedPreview(true);
      window.setTimeout(() => setCopiedPreview(false), 1800);
    } else {
      showToast('Copy failed. Please select and copy the text manually.', 'error');
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF9FC] text-[#181326] flex flex-col">
      <PublicHeader />

      <main className="flex-1">
        {/* Hero */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-10 sm:pt-16 pb-12 sm:pb-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center py-2">
              <p className="text-sm font-medium text-[#5235B8]">
                Smarter Marketing. Simpler Business.
              </p>
              <h1 className="mt-4 font-display text-[clamp(2.35rem,4.3vw,3.85rem)] font-bold leading-[1.06] tracking-tight text-[#181326] text-balance">
                Write a week of local marketing in ten minutes.
              </h1>
              <p className="mt-5 text-base sm:text-lg text-[#484257] leading-relaxed max-w-xl">
                BIZMATE AI is a focused writing workspace for small businesses, neighborhood shops,
                and independent freelancers. Turn a short product note into ready-to-post captions,
                WhatsApp messages, Reel scripts, and weekly calendars in English, Hindi, and Telugu.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-5">
                <Link
                  to={user ? '/generator' : '/signup'}
                  className="inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-medium text-white bg-[#5235B8] hover:bg-[#42299A] rounded-lg transition-colors min-h-[44px] whitespace-nowrap"
                >
                  {user ? 'Open AI generator' : 'Create free account'}
                  <ArrowRight className="w-4 h-4" />
                </Link>
                <Link
                  to="/#pricing"
                  className="text-sm font-medium text-[#484257] hover:text-[#181326] hover:underline underline-offset-4 transition-colors whitespace-nowrap"
                >
                  Compare plans
                </Link>
              </div>
            </div>

            <div className="lg:col-span-6">
              <EditorialImage
                src={MEDIA.heroCafeOwner}
                alt="Independent cafe owner photographing an iced latte and croissant on a marble counter"
                caption="BIZMATE AI for local shops and founders"
                priority
                containerClassName="rounded-2xl border border-[#E6E1F0] aspect-[4/3] lg:aspect-auto lg:h-full lg:min-h-[420px]"
              />
            </div>
          </div>

          <div className="mt-12 sm:mt-16 pt-8 border-t border-[#E6E1F0] grid grid-cols-2 lg:grid-cols-4 gap-6 sm:gap-8">
            <div>
              <p className="font-display text-2xl sm:text-3xl font-semibold text-[#181326] tabular-nums">
                8 tools
              </p>
              <p className="mt-1 text-sm text-[#6C657C]">Captions, scripts, calendars, and bios</p>
            </div>
            <div>
              <p className="font-display text-2xl sm:text-3xl font-semibold text-[#181326] tabular-nums">
                3 languages
              </p>
              <p className="mt-1 text-sm text-[#6C657C]">English, Hindi, and Telugu script</p>
            </div>
            <div>
              <p className="font-display text-2xl sm:text-3xl font-semibold text-[#181326] tabular-nums">
                5 free / mo
              </p>
              <p className="mt-1 text-sm text-[#6C657C]">No payment card needed to begin</p>
            </div>
            <div>
              <p className="font-display text-2xl sm:text-3xl font-semibold text-[#181326] tabular-nums">
                From ₹199
              </p>
              <p className="mt-1 text-sm text-[#6C657C]">Monthly Starter and Pro tiers</p>
            </div>
          </div>
        </section>

        {/* Tools Index */}
        <section id="tools" className="bg-white border-y border-[#E6E1F0] py-16 sm:py-24">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 mb-12">
              <div className="lg:col-span-5">
                <h2 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-[#181326] text-balance">
                  Eight practical formats, zero blank pages.
                </h2>
              </div>
              <div className="lg:col-span-7 flex items-end">
                <p className="text-base text-[#484257] leading-relaxed max-w-2xl">
                  Enter your business name, what you sell, who buys it, and the tone you prefer.
                  Each generator returns structured, copy-ready drafts saved automatically to your
                  searchable history.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-12 border-t border-[#E6E1F0]">
              {TOOL_CATALOG.map((tool) => {
                const planNote =
                  tool.minPlan === 'free'
                    ? 'Free, Starter & Pro'
                    : tool.minPlan === 'starter'
                      ? 'Starter & Pro'
                      : 'Pro plan';
                return (
                  <Link
                    key={tool.id}
                    to={user ? `/generator?tool=${tool.id}` : `/signup?tool=${tool.id}`}
                    className="group py-6 border-b border-[#E6E1F0] flex items-start justify-between gap-4 hover:bg-[#FAF9FC] -mx-3 px-3 rounded-lg transition-colors"
                  >
                    <div className="space-y-1.5 min-w-0">
                      <h3 className="font-display text-lg font-semibold text-[#181326] group-hover:text-[#5235B8] transition-colors">
                        <span className="font-mono text-sm text-[#6C657C] mr-2.5 tabular-nums">
                          {tool.index}.
                        </span>
                        {tool.label}
                      </h3>
                      <p className="text-sm text-[#484257] leading-relaxed pl-8">{tool.summary}</p>
                      <p className="text-xs text-[#6C657C] pl-8 pt-0.5">
                        {tool.deliverable} · {planNote}
                      </p>
                    </div>
                    <ArrowRight className="w-4 h-4 text-[#6C657C] group-hover:text-[#5235B8] shrink-0 mt-1.5 transition-transform duration-150 group-hover:translate-x-0.5" />
                  </Link>
                );
              })}
            </div>
          </div>
        </section>

        {/* Multilingual Preview */}
        <section id="languages" className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-between gap-8">
              <div>
                <h2 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-[#181326] text-balance">
                  Write in the language your customers reply in.
                </h2>
                <p className="mt-4 text-base text-[#484257] leading-relaxed">
                  Local shops rarely sell in a single language. Generate natural English, Hindi,
                  and Telugu drafts across every plan — with readable Devanagari and Telugu
                  typography and zero hardcoded templates.
                </p>

                <div
                  className="mt-6 inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#F4F1FA] border border-[#E6E1F0] max-w-full"
                  role="tablist"
                  aria-label="Preview language"
                >
                  {LANGUAGES.map((lang) => (
                    <button
                      key={lang.id}
                      type="button"
                      role="tab"
                      aria-selected={previewLang === lang.id}
                      onClick={() => {
                        setPreviewLang(lang.id);
                        setPreviewError(null);
                      }}
                      className={`px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap min-h-[38px] ${
                        previewLang === lang.id
                          ? 'bg-white text-[#181326] shadow-xs'
                          : 'text-[#6C657C] hover:text-[#181326]'
                      }`}
                    >
                      {lang.label === lang.nativeLabel
                        ? lang.label
                        : `${lang.label} · ${lang.nativeLabel}`}
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounded-2xl bg-white border border-[#E6E1F0] p-5 sm:p-6 space-y-4">
                <form onSubmit={handleRunPreview} className="space-y-3" noValidate>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div>
                      <label htmlFor="pv-tool" className="block text-xs font-medium text-[#484257] mb-1">
                        Format
                      </label>
                      <select
                        id="pv-tool"
                        value={previewTool}
                        onChange={(e) => {
                          setPreviewTool(e.target.value as PreviewToolId);
                          setPreviewError(null);
                        }}
                        className="w-full px-2.5 py-2 text-xs bg-[#FAF9FC] border border-[#CFC7E2] rounded-lg text-[#181326] min-h-[40px]"
                      >
                        {PREVIEW_TOOLS.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label htmlFor="pv-cat" className="block text-xs font-medium text-[#484257] mb-1">
                        Category
                      </label>
                      <select
                        id="pv-cat"
                        value={previewCategory}
                        onChange={(e) => setPreviewCategory(e.target.value)}
                        className="w-full px-2.5 py-2 text-xs bg-[#FAF9FC] border border-[#CFC7E2] rounded-lg text-[#181326] min-h-[40px]"
                      >
                        {BUSINESS_CATEGORIES.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label htmlFor="pv-tone" className="block text-xs font-medium text-[#484257] mb-1">
                        Tone
                      </label>
                      <select
                        id="pv-tone"
                        value={previewTone}
                        onChange={(e) => setPreviewTone(e.target.value as ToneId)}
                        className="w-full px-2.5 py-2 text-xs bg-[#FAF9FC] border border-[#CFC7E2] rounded-lg text-[#181326] min-h-[40px]"
                      >
                        {TONES.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row gap-2.5">
                    <input
                      type="text"
                      maxLength={140}
                      value={previewTopic}
                      onChange={(e) => setPreviewTopic(e.target.value)}
                      aria-label="Product or offer topic"
                      placeholder="Describe a product or offer (e.g. Fresh weekend sourdough boxes)"
                      className="flex-1 min-w-0 px-3.5 py-2 text-sm bg-white border border-[#CFC7E2] rounded-lg text-[#181326] placeholder:text-[#6C657C]/70 min-h-[44px]"
                    />
                    <button
                      type="submit"
                      disabled={previewLoading}
                      className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#5235B8] hover:bg-[#42299A] disabled:opacity-60 rounded-lg transition-colors min-h-[44px] whitespace-nowrap shrink-0"
                    >
                      {previewLoading && <RotateCw className="w-4 h-4 animate-spin" />}
                      {previewLoading ? 'Generating...' : 'Try live'}
                    </button>
                  </div>
                </form>

                {previewError && (
                  <div
                    role="alert"
                    className="p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B]"
                  >
                    {previewError}
                  </div>
                )}

                <div className="pt-4 border-t border-[#E6E1F0]">
                  {previewLoading ? (
                    <div className="space-y-3" aria-live="polite">
                      <p className="text-xs text-[#6C657C]">
                        Writing live {previewLangMeta.label} draft...
                      </p>
                      <div className="h-1 w-full rounded-full bg-[#EBE5F7] overflow-hidden">
                        <div className="h-full w-1/3 bg-[#5235B8] rounded-full animate-indeterminate" />
                      </div>
                    </div>
                  ) : activePreview ? (
                    <div>
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-xs text-[#6C657C]">
                            {PREVIEW_TOOLS.find((t) => t.id === activePreview.tool)?.label} ·{' '}
                            {previewLangMeta.label}
                          </p>
                          <p
                            lang={previewLangMeta.htmlLang}
                            className={`mt-1 text-sm font-semibold text-[#181326] ${
                              previewLang === 'hindi'
                                ? 'font-script-hi'
                                : previewLang === 'telugu'
                                  ? 'font-script-te'
                                  : ''
                            }`}
                          >
                            {activePreview.headline}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={handleCopyPreview}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#181326] bg-[#F4F1FA] hover:bg-[#EBE5F7] rounded-md transition-colors whitespace-nowrap min-h-[36px] shrink-0"
                        >
                          {copiedPreview ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-[#15803D]" />
                              Copied
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5 text-[#5235B8]" />
                              Copy
                            </>
                          )}
                        </button>
                      </div>
                      <p
                        lang={previewLangMeta.htmlLang}
                        className={`mt-3 text-sm sm:text-[15px] leading-relaxed text-[#484257] whitespace-pre-wrap break-words ${
                          previewLang === 'hindi'
                            ? 'font-script-hi'
                            : previewLang === 'telugu'
                              ? 'font-script-te'
                              : ''
                        }`}
                      >
                        {activePreview.content}
                      </p>
                      <p className="mt-4 text-xs text-[#6C657C]">
                        Live server-generated preview.{' '}
                        <Link
                          to={user ? '/generator' : '/signup'}
                          className="font-medium text-[#5235B8] hover:underline underline-offset-4"
                        >
                          {user ? 'Open full generator' : 'Create a free account'}
                        </Link>{' '}
                        for full multi-variation drafts and saved history.
                      </p>
                    </div>
                  ) : (
                    <p className="text-sm text-[#6C657C] leading-relaxed">
                      Pick a language, format, category, and tone above, then enter your own
                      product or offer to generate a live draft on demand. No static sample copy is
                      stored here.
                    </p>
                  )}
                </div>
              </div>
            </div>

            <div className="lg:col-span-6">
              <EditorialImage
                src={MEDIA.handloomStudio}
                alt="Folded woven cotton sarees in ivory, oatmeal, and muted lavender on a wooden studio table"
                caption="Boutique handloom and apparel studio"
                containerClassName="rounded-2xl border border-[#E6E1F0] aspect-[4/3] lg:aspect-auto lg:h-full"
              />
            </div>
          </div>
        </section>

        {/* Everyday Workflows */}
        <section className="bg-white border-y border-[#E6E1F0] py-16 sm:py-24">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="max-w-2xl mb-12">
              <h2 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-[#181326] text-balance">
                Designed around how small teams actually run.
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-8 items-stretch">
              <article className="flex flex-col">
                <EditorialImage
                  src={MEDIA.bakeryDesk}
                  alt="Cream pastry box tied with soft lavender twine beside thank-you notes and a laptop"
                  caption="Home bakery and food kitchen"
                  containerClassName="rounded-2xl border border-[#E6E1F0] aspect-[4/3]"
                />
                <p className="mt-4 text-xs text-[#6C657C]">Bakeries & home kitchens · Local retail</p>
                <h3 className="mt-1.5 font-display text-xl font-semibold text-[#181326]">
                  Turn morning bakes into weekend pre-orders
                </h3>
                <p className="mt-2 text-sm text-[#484257] leading-relaxed">
                  Draft a crisp WhatsApp menu note, three Instagram captions, and a short weekend
                  box offer while orders are packing.
                </p>
              </article>

              <article className="flex flex-col">
                <EditorialImage
                  src={MEDIA.skincareFlatlay}
                  alt="Minimalist frosted and amber glass skincare bottles resting on a stone tray with dried lavender"
                  caption="Small-batch skincare and D2C brands"
                  containerClassName="rounded-2xl border border-[#E6E1F0] aspect-[4/3]"
                />
                <p className="mt-4 text-xs text-[#6C657C]">D2C brands & salons · Product catalogs</p>
                <h3 className="mt-1.5 font-display text-xl font-semibold text-[#181326]">
                  Keep listings, bios, and Reels consistent
                </h3>
                <p className="mt-2 text-sm text-[#484257] leading-relaxed">
                  Save your store profile once so every new launch shares the same clear product
                  voice across Instagram, WhatsApp Catalog, and Google.
                </p>
              </article>

              <article className="rounded-2xl bg-[#F4F1FA] border border-[#E6E1F0] p-7 flex flex-col justify-between">
                <div>
                  <p className="text-xs text-[#372085] font-medium">
                    Freelancers & studios · Pro workspace
                  </p>
                  <h3 className="mt-2 font-display text-2xl font-semibold text-[#181326] leading-snug text-balance">
                    Switch between up to {PLAN_CONFIG.pro.maxProfiles} client business profiles.
                  </h3>
                  <p className="mt-3 text-sm text-[#484257] leading-relaxed">
                    Load each client’s audience, category, city, and preferred tone with one click.
                    Export a 7-day calendar as Markdown or download your full workspace history as
                    CSV for client sign-off.
                  </p>
                </div>
                <div className="mt-8 pt-5 border-t border-[#D8CEF0]">
                  <Link
                    to={user ? '/profile' : '/signup?plan=pro'}
                    className="inline-flex items-center gap-1.5 text-sm font-medium text-[#5235B8] hover:text-[#42299A]"
                  >
                    {user ? 'Manage business profiles' : 'Explore Pro plan'}
                    <ArrowRight className="w-4 h-4" />
                  </Link>
                </div>
              </article>
            </div>
          </div>
        </section>

        {/* Pricing */}
        <section id="pricing" className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-24">
          <PricingSection currentPlan={user?.plan ?? null} />
        </section>
      </main>

      <footer className="bg-white border-t border-[#E6E1F0]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          <div>
            <p className="font-display text-base font-bold tracking-tight text-[#181326]">
              BIZMATE AI
            </p>
            <p className="mt-1 text-xs text-[#6C657C]">Smarter Marketing. Simpler Business.</p>
          </div>
          <nav className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs font-medium text-[#484257]">
            <Link to="/#tools" className="hover:text-[#181326]">
              Tools
            </Link>
            <Link to="/#languages" className="hover:text-[#181326]">
              Languages
            </Link>
            <Link to="/pricing" className="hover:text-[#181326]">
              Pricing
            </Link>
            <Link to={user ? '/dashboard' : '/login'} className="hover:text-[#181326]">
              {user ? 'Dashboard' : 'Sign in'}
            </Link>
            <Link to={user ? '/billing' : '/signup'} className="hover:text-[#181326]">
              {user ? 'Subscription' : 'Create account'}
            </Link>
          </nav>
          <p className="text-xs text-[#6C657C]">© 2026 BIZMATE AI</p>
        </div>
      </footer>
    </div>
  );
}
