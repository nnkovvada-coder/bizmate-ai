import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Lock, RefreshCw, RotateCw } from 'lucide-react';
import {
  BUSINESS_CATEGORIES,
  LANGUAGES,
  PLAN_CONFIG,
  TONES,
  TOOL_CATALOG,
  TOOL_MAP,
  canAccessPlan,
  isToolId,
  type BusinessProfile,
  type GenerationRecord,
  type LanguageId,
  type ToneId,
  type ToolId,
  type UsageSummary,
} from '../shared/catalog.ts';
import { ApiError, apiFetch } from '../lib/api.ts';
import { Link, useRouter } from '../lib/router.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { AppShell } from '../components/AppShell.tsx';
import { GenerationOutput } from '../components/GenerationOutput.tsx';

const KNOWN_CATEGORY_SET = new Set<string>(BUSINESS_CATEGORIES);

export function GeneratorPage() {
  const { user, usage, updateUsage, showToast } = useAuth();
  const { params } = useRouter();

  const initialToolParam = params.get('tool');
  const [tool, setTool] = useState<ToolId>(
    isToolId(initialToolParam) ? initialToolParam : 'instagram_caption',
  );
  const [profiles, setProfiles] = useState<BusinessProfile[]>([]);
  const [selectedProfileId, setSelectedProfileId] = useState<string>('');
  const [businessName, setBusinessName] = useState('');
  const [businessCategory, setBusinessCategory] = useState<string>(BUSINESS_CATEGORIES[0]);
  const [customCategory, setCustomCategory] = useState('');
  const [productOrService, setProductOrService] = useState('');
  const [targetAudience, setTargetAudience] = useState('');
  const [language, setLanguage] = useState<LanguageId>(user?.defaultLanguage ?? 'english');
  const [tone, setTone] = useState<ToneId>('friendly');
  const [extraContext, setExtraContext] = useState('');

  const [generating, setGenerating] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<GenerationRecord | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const outputRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const requested = params.get('tool');
    if (isToolId(requested)) {
      setTool(requested);
    }
  }, [params]);

  useEffect(() => {
    if (!generating) {
      setElapsedSec(0);
      return;
    }
    const start = Date.now();
    const id = window.setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - start) / 1000));
    }, 1000);
    return () => window.clearInterval(id);
  }, [generating]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const applyCategoryValue = (rawCategory: string) => {
    if (KNOWN_CATEGORY_SET.has(rawCategory) && rawCategory !== 'Other') {
      setBusinessCategory(rawCategory);
      setCustomCategory('');
    } else if (rawCategory === 'Other') {
      setBusinessCategory('Other');
    } else {
      setBusinessCategory('Other');
      setCustomCategory(rawCategory);
    }
  };

  useEffect(() => {
    let active = true;
    const loadProfiles = async () => {
      try {
        const res = await apiFetch<{ profiles: BusinessProfile[]; maxProfiles: number }>(
          '/api/profiles',
        );
        if (!active) return;
        setProfiles(res.profiles);
        const def = res.profiles.find((p) => p.isDefault) ?? res.profiles[0];
        if (def && !businessName && !productOrService) {
          setSelectedProfileId(String(def.id));
          setBusinessName(def.name);
          applyCategoryValue(def.category);
          setProductOrService(def.productOrService);
          setTargetAudience(def.targetAudience);
          setTone(def.defaultTone);
        }
      } catch {
        // Non-blocking
      }
    };
    loadProfiles();
    return () => {
      active = false;
    };
    // Run once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!user) return null;

  const activeTool = TOOL_MAP[tool];
  const toolLocked = !canAccessPlan(user.plan, activeTool.minPlan);
  const langMeta = LANGUAGES.find((l) => l.id === language)!;
  const langLocked = !canAccessPlan(user.plan, langMeta.minPlan);
  const remaining = usage?.remaining ?? PLAN_CONFIG[user.plan].monthlyCredits;
  const outOfCredits = remaining <= 0;
  const resolvedCategory =
    businessCategory === 'Other' ? customCategory.trim() || 'Other' : businessCategory.trim();

  const handleProfileChange = (value: string) => {
    setSelectedProfileId(value);
    const match = profiles.find((p) => String(p.id) === value);
    if (!match) return;
    setBusinessName(match.name);
    applyCategoryValue(match.category);
    setProductOrService(match.productOrService);
    setTargetAudience(match.targetAudience);
    setTone(match.defaultTone);
  };

  const handleSaveAsProfile = async () => {
    if (businessName.trim().length < 2 || productOrService.trim().length < 3) {
      setError('Fill in at least business name, product/service, and target audience before saving.');
      return;
    }
    setSavingProfile(true);
    setError(null);
    try {
      const res = await apiFetch<{ profile: BusinessProfile }>('/api/profiles', {
        method: 'POST',
        body: {
          name: businessName.trim(),
          category: resolvedCategory,
          productOrService: productOrService.trim(),
          targetAudience: targetAudience.trim() || 'Local shoppers and online customers',
          defaultTone: tone,
          isDefault: profiles.length === 0,
        },
      });
      setProfiles((prev) => [res.profile, ...prev]);
      setSelectedProfileId(String(res.profile.id));
      showToast('Business profile saved for quick reuse.', 'success');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to save business profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  const runGeneration = async () => {
    setError(null);

    if (toolLocked || langLocked) {
      setError('Upgrade your plan to use the selected tool or language.');
      return;
    }
    if (outOfCredits) {
      setError('You have no monthly credits remaining. Upgrade your plan to continue.');
      return;
    }
    if (businessName.trim().length < 2) {
      setError('Enter your business name.');
      return;
    }
    if (businessCategory === 'Other' && customCategory.trim().length < 2) {
      setError('Enter your custom business category.');
      return;
    }
    if (productOrService.trim().length < 3) {
      setError('Describe the product or service you are promoting.');
      return;
    }
    if (targetAudience.trim().length < 3) {
      setError('Describe who you want to reach.');
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setGenerating(true);
    if (window.innerWidth < 1024 && outputRef.current) {
      outputRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    try {
      const res = await apiFetch<{ generation: GenerationRecord; usage: UsageSummary }>(
        '/api/generate',
        {
          method: 'POST',
          signal: controller.signal,
          timeoutMs: 110000,
          body: {
            tool,
            businessName: businessName.trim(),
            businessCategory: resolvedCategory,
            productOrService: productOrService.trim(),
            targetAudience: targetAudience.trim(),
            language,
            tone,
            extraContext: extraContext.trim(),
          },
        },
      );
      setResult(res.generation);
      updateUsage(res.usage);
      showToast('Draft generated and saved to history.', 'success');
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.code === 'ABORTED') {
          setError('Generation cancelled before completion.');
        } else {
          setError(err.message);
        }
      } else {
        setError('Unable to reach the AI generator. Please try again.');
      }
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
      setGenerating(false);
    }
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    void runGeneration();
  };

  const handleCancelGeneration = () => {
    abortRef.current?.abort();
  };

  const handleCopyFeedback = (ok: boolean, label?: string) => {
    if (ok) {
      showToast(label ? `${label} copied to clipboard.` : 'Copied to clipboard.', 'success');
    } else {
      showToast('Copy failed. Please select and copy the text manually.', 'error');
    }
  };

  return (
    <AppShell title="AI Generator">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
        {/* Form Column */}
        <section className="lg:col-span-5 bg-white border border-[#E6E1F0] rounded-2xl p-5 sm:p-6">
          <div className="flex items-baseline justify-between gap-2 pb-4 border-b border-[#E6E1F0]">
            <h2 className="font-display text-lg font-semibold text-[#181326]">Campaign brief</h2>
            <span className="text-xs font-mono text-[#6C657C] tabular-nums">
              {remaining} credits left
            </span>
          </div>

          <form onSubmit={handleSubmit} className="mt-5 space-y-4" noValidate>
            {profiles.length > 0 && (
              <div>
                <label
                  htmlFor="gen-profile"
                  className="block text-xs font-medium text-[#484257] mb-1.5"
                >
                  Load saved business profile
                </label>
                <select
                  id="gen-profile"
                  value={selectedProfileId}
                  onChange={(e) => handleProfileChange(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-[#FAF9FC] border border-[#CFC7E2] rounded-lg text-[#181326] min-h-[44px]"
                >
                  <option value="">Custom entry</option>
                  {profiles.map((p) => (
                    <option key={p.id} value={String(p.id)}>
                      {p.name} — {p.category}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label htmlFor="gen-tool" className="block text-sm font-medium text-[#181326] mb-1.5">
                Content type
              </label>
              <select
                id="gen-tool"
                value={tool}
                onChange={(e) => setTool(e.target.value as ToolId)}
                className="w-full px-3 py-2 text-sm bg-white border border-[#CFC7E2] rounded-lg text-[#181326] min-h-[44px]"
              >
                {TOOL_CATALOG.map((item) => {
                  const locked = !canAccessPlan(user.plan, item.minPlan);
                  return (
                    <option key={item.id} value={item.id}>
                      {item.label}
                      {locked ? ` (${PLAN_CONFIG[item.minPlan].name} plan)` : ''}
                    </option>
                  );
                })}
              </select>
              <p className="mt-1.5 text-xs text-[#6C657C]">{activeTool.summary}</p>
            </div>

            <div>
              <label htmlFor="gen-name" className="block text-sm font-medium text-[#181326] mb-1.5">
                Business name
              </label>
              <input
                id="gen-name"
                type="text"
                maxLength={100}
                value={businessName}
                onChange={(e) => setBusinessName(e.target.value)}
                placeholder="e.g. Kora Looms"
                className="w-full px-3.5 py-2 text-sm bg-white border border-[#CFC7E2] rounded-lg text-[#181326] placeholder:text-[#6C657C]/70 min-h-[44px]"
              />
            </div>

            <div>
              <label
                htmlFor="gen-category"
                className="block text-sm font-medium text-[#181326] mb-1.5"
              >
                Business category
              </label>
              <select
                id="gen-category"
                value={businessCategory}
                onChange={(e) => setBusinessCategory(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-[#CFC7E2] rounded-lg text-[#181326] min-h-[44px]"
              >
                {BUSINESS_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
              {businessCategory === 'Other' && (
                <input
                  type="text"
                  maxLength={80}
                  value={customCategory}
                  onChange={(e) => setCustomCategory(e.target.value)}
                  aria-label="Custom business category"
                  placeholder="Enter your business category (e.g. Pet grooming)"
                  className="mt-2 w-full px-3.5 py-2 text-sm bg-white border border-[#CFC7E2] rounded-lg text-[#181326] placeholder:text-[#6C657C]/70 min-h-[44px]"
                />
              )}
            </div>

            <div>
              <label
                htmlFor="gen-product"
                className="block text-sm font-medium text-[#181326] mb-1.5"
              >
                Product or service
              </label>
              <textarea
                id="gen-product"
                rows={2}
                maxLength={500}
                value={productOrService}
                onChange={(e) => setProductOrService(e.target.value)}
                placeholder="e.g. Handwoven Mangalagiri cotton sarees in soft pastel colors with matching blouse piece"
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#CFC7E2] rounded-lg text-[#181326] placeholder:text-[#6C657C]/70 resize-y"
              />
            </div>

            <div>
              <label
                htmlFor="gen-audience"
                className="block text-sm font-medium text-[#181326] mb-1.5"
              >
                Target audience
              </label>
              <input
                id="gen-audience"
                type="text"
                maxLength={260}
                value={targetAudience}
                onChange={(e) => setTargetAudience(e.target.value)}
                placeholder="e.g. Working women in Hyderabad aged 26–48 who love breathable office wear"
                className="w-full px-3.5 py-2 text-sm bg-white border border-[#CFC7E2] rounded-lg text-[#181326] placeholder:text-[#6C657C]/70 min-h-[44px]"
              />
            </div>

            <div>
              <span className="block text-sm font-medium text-[#181326] mb-1.5">
                Preferred language
              </span>
              <div
                className="grid grid-cols-3 gap-1.5 p-1 rounded-lg bg-[#F4F1FA] border border-[#E6E1F0]"
                role="radiogroup"
                aria-label="Preferred language"
              >
                {LANGUAGES.map((lang) => {
                  const locked = !canAccessPlan(user.plan, lang.minPlan);
                  const active = language === lang.id;
                  return (
                    <button
                      key={lang.id}
                      type="button"
                      role="radio"
                      title={lang.label}
                      aria-label={lang.label}
                      aria-checked={active}
                      onClick={() => setLanguage(lang.id)}
                      className={`inline-flex items-center justify-center gap-1 px-2 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap min-h-[40px] ${
                        active
                          ? 'bg-white text-[#181326] shadow-xs'
                          : 'text-[#6C657C] hover:text-[#181326]'
                      }`}
                    >
                      {locked && <Lock className="w-3 h-3 shrink-0" />}
                      <span className="truncate">{lang.nativeLabel}</span>
                    </button>
                  );
                })}
              </div>
              {langLocked && (
                <p className="mt-1.5 text-xs text-[#372085]">
                  {langMeta.label} output is included on the Starter plan (₹199/mo).{' '}
                  <Link
                    to="/billing?plan=starter"
                    className="font-medium underline underline-offset-4"
                  >
                    Upgrade
                  </Link>
                </p>
              )}
            </div>

            <div>
              <label htmlFor="gen-tone" className="block text-sm font-medium text-[#181326] mb-1.5">
                Tone of voice
              </label>
              <select
                id="gen-tone"
                value={tone}
                onChange={(e) => setTone(e.target.value as ToneId)}
                className="w-full px-3 py-2 text-sm bg-white border border-[#CFC7E2] rounded-lg text-[#181326] min-h-[44px]"
              >
                {TONES.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label} — {t.hint}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="gen-extra" className="block text-sm font-medium text-[#181326] mb-1.5">
                Offer, price, or city{' '}
                <span className="font-normal text-[#6C657C]">(optional)</span>
              </label>
              <input
                id="gen-extra"
                type="text"
                maxLength={500}
                value={extraContext}
                onChange={(e) => setExtraContext(e.target.value)}
                placeholder="e.g. Starting at ₹1,850, free local delivery above ₹2,500"
                className="w-full px-3.5 py-2 text-sm bg-white border border-[#CFC7E2] rounded-lg text-[#181326] placeholder:text-[#6C657C]/70 min-h-[44px]"
              />
            </div>

            {(toolLocked || outOfCredits) && (
              <div className="p-3.5 rounded-xl bg-[#F4F1FA] border border-[#D8CEF0] text-xs text-[#372085]">
                {toolLocked
                  ? `${activeTool.label} requires the ${PLAN_CONFIG[activeTool.minPlan].name} plan.`
                  : `You have used all ${PLAN_CONFIG[user.plan].monthlyCredits} monthly generations on your ${PLAN_CONFIG[user.plan].name} plan.`}{' '}
                <Link
                  to={`/billing${toolLocked ? `?plan=${activeTool.minPlan}` : ''}`}
                  className="font-semibold underline underline-offset-4"
                >
                  View upgrade options
                </Link>
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="p-3.5 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B] flex flex-col gap-2"
              >
                <span>{error}</span>
                {!generating && !toolLocked && !langLocked && !outOfCredits && (
                  <button
                    type="button"
                    onClick={() => void runGeneration()}
                    className="self-start font-semibold underline underline-offset-4 hover:text-[#7F1D1D]"
                  >
                    Try again
                  </button>
                )}
              </div>
            )}

            <div className="pt-2 flex flex-col gap-2.5">
              <button
                type="submit"
                disabled={generating || toolLocked || langLocked || outOfCredits}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-[#5235B8] hover:bg-[#42299A] disabled:opacity-50 disabled:cursor-not-allowed rounded-lg transition-colors min-h-[44px]"
              >
                {generating && <RotateCw className="w-4 h-4 animate-spin" />}
                {generating
                  ? `Writing draft...${elapsedSec > 0 ? ` (${elapsedSec}s)` : ''}`
                  : `Generate ${activeTool.shortLabel.toLowerCase()}`}
              </button>

              {!selectedProfileId && businessName.trim().length >= 2 && (
                <button
                  type="button"
                  disabled={savingProfile}
                  onClick={handleSaveAsProfile}
                  className="w-full inline-flex items-center justify-center px-3 py-2 text-xs font-medium text-[#484257] hover:text-[#181326] border border-[#E6E1F0] hover:bg-[#FAF9FC] rounded-lg transition-colors min-h-[40px]"
                >
                  {savingProfile ? 'Saving profile...' : 'Save as reusable business profile'}
                </button>
              )}
            </div>
          </form>
        </section>

        {/* Output Column */}
        <section
          ref={outputRef}
          aria-live="polite"
          className="lg:col-span-7 bg-white border border-[#E6E1F0] rounded-2xl p-5 sm:p-7 min-h-[340px] lg:min-h-[520px] flex flex-col scroll-mt-20"
        >
          {generating ? (
            <div className="flex-1 flex flex-col justify-between gap-6">
              <div className="space-y-4">
                <div className="pb-4 border-b border-[#E6E1F0] flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <RotateCw className="w-4 h-4 text-[#5235B8] animate-spin shrink-0" />
                    <div className="min-w-0">
                      <p className="font-display text-base font-semibold text-[#181326] truncate">
                        Drafting your {activeTool.shortLabel.toLowerCase()}...
                      </p>
                      <p className="text-xs text-[#6C657C] mt-0.5 truncate">
                        {businessName} · {langMeta.label} · Generating live draft
                        {elapsedSec > 0 ? ` · ${elapsedSec}s` : ''}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleCancelGeneration}
                    className="px-3 py-1.5 text-xs font-medium text-[#484257] hover:text-[#181326] border border-[#E6E1F0] rounded-lg min-h-[36px] shrink-0"
                  >
                    Cancel
                  </button>
                </div>

                <div className="h-1 w-full rounded-full bg-[#EBE5F7] overflow-hidden">
                  <div className="h-full w-1/3 bg-[#5235B8] rounded-full animate-indeterminate" />
                </div>

                <div className="space-y-3 pt-2">
                  <div className="h-4 w-3/4 bg-[#F4F1FA] rounded" />
                  <div className="h-4 w-full bg-[#FAF9FC] rounded" />
                  <div className="h-4 w-5/6 bg-[#FAF9FC] rounded" />
                  <div className="h-4 w-2/3 bg-[#F4F1FA] rounded mt-6" />
                  <div className="h-4 w-11/12 bg-[#FAF9FC] rounded" />
                  <div className="h-4 w-4/5 bg-[#FAF9FC] rounded" />
                </div>
              </div>
              <p className="text-xs text-[#6C657C]">
                Your draft is saved automatically once ready. Credits are refunded if generation
                fails.
              </p>
            </div>
          ) : result ? (
            <div className="flex-1 flex flex-col">
              <GenerationOutput record={result} onCopyFeedback={handleCopyFeedback} />
              <div className="mt-6 pt-4 border-t border-[#E6E1F0] flex flex-wrap items-center justify-between gap-3 text-xs text-[#6C657C]">
                <span>Saved to your content history · 1 monthly credit used</span>
                <div className="flex items-center gap-4">
                  <button
                    type="button"
                    disabled={generating || outOfCredits || toolLocked || langLocked}
                    onClick={() => void runGeneration()}
                    className="inline-flex items-center gap-1.5 font-medium text-[#484257] hover:text-[#181326] disabled:opacity-50"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Regenerate
                  </button>
                  <Link
                    to="/history"
                    className="font-medium text-[#5235B8] hover:underline underline-offset-4"
                  >
                    View all saved drafts
                  </Link>
                </div>
              </div>
            </div>
          ) : (
            <div className="flex-1 flex flex-col justify-center max-w-md mx-auto text-center py-10">
              <p className="text-xs font-medium text-[#5235B8]">{activeTool.deliverable}</p>
              <h3 className="mt-2 font-display text-2xl font-semibold text-[#181326] text-balance">
                Ready for your brief
              </h3>
              <p className="mt-2.5 text-sm text-[#484257] leading-relaxed">
                Complete the fields on the left and click generate. Every response is written live
                for your exact business and saved to your account so you can copy or download it
                anytime.
              </p>
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}
