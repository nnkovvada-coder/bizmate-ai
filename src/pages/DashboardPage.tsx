import { useEffect, useState } from 'react';
import { ArrowRight, Check, Copy, Lock } from 'lucide-react';
import {
  LANGUAGE_MAP,
  PLAN_CONFIG,
  TOOL_CATALOG,
  TOOL_MAP,
  canAccessPlan,
  formatRelativeDate,
  type GenerationRecord,
  type UsageSummary,
  type UserSummary,
} from '../shared/catalog.ts';
import { ApiError, apiFetch } from '../lib/api.ts';
import { copyTextToClipboard } from '../lib/clipboard.ts';
import { Link } from '../lib/router.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { AppShell } from '../components/AppShell.tsx';
import { ProgressBar } from '../components/ProgressBar.tsx';

interface DashboardResponse {
  user: UserSummary;
  usage: UsageSummary;
  profileCount: number;
  maxProfiles: number;
  recentGenerations: GenerationRecord[];
}

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export function DashboardPage() {
  const { user, usage, updateUser, updateUsage, showToast } = useAuth();
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await apiFetch<DashboardResponse>('/api/dashboard');
        if (!active) return;
        setData(res);
        updateUser(res.user);
        updateUsage(res.usage);
      } catch (err) {
        if (!active) return;
        setError(err instanceof ApiError ? err.message : 'Unable to load dashboard.');
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => {
      active = false;
    };
  }, [updateUser, updateUsage]);

  if (!user) return null;

  const activeUsage = data?.usage ?? usage;
  const planDef = PLAN_CONFIG[user.plan];
  const used = activeUsage?.used ?? 0;
  const limit = activeUsage?.limit ?? planDef.monthlyCredits;
  const remaining = activeUsage?.remaining ?? Math.max(0, limit - used);
  const totalAllTime = activeUsage?.totalAllTime ?? 0;
  const firstName = user.name.split(/\s+/)[0] || user.name;
  const barTone = remaining === 0 ? 'danger' : used / Math.max(1, limit) >= 0.8 ? 'warning' : 'accent';

  const handleQuickCopy = async (item: GenerationRecord) => {
    const ok = await copyTextToClipboard(item.outputText);
    if (ok) {
      setCopiedId(item.id);
      window.setTimeout(() => setCopiedId((prev) => (prev === item.id ? null : prev)), 1800);
    } else {
      showToast('Copy failed. Open the draft to select text manually.', 'error');
    }
  };

  return (
    <AppShell title="Dashboard">
      <div className="space-y-8">
        {/* Welcome + Subscription Summary */}
        <section className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-[#E6E1F0]">
          <div>
            <p className="text-sm text-[#6C657C]">Smarter Marketing. Simpler Business.</p>
            <h2 className="mt-1 font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#181326]">
              {getGreeting()}, {firstName}.
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {user.plan !== 'pro' && (
              <Link
                to="/billing"
                className="inline-flex items-center justify-center px-4 py-2 text-sm font-medium text-[#372085] bg-[#F4F1FA] hover:bg-[#EBE5F7] rounded-lg transition-colors min-h-[40px] whitespace-nowrap"
              >
                Upgrade plan
              </Link>
            )}
            <Link
              to="/generator"
              className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#5235B8] hover:bg-[#42299A] rounded-lg transition-colors min-h-[40px] whitespace-nowrap"
            >
              Generate content
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </section>

        {error && (
          <div
            role="alert"
            className="p-4 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-sm text-[#991B1B]"
          >
            {error}
          </div>
        )}

        {/* 4 KPI Strip */}
        <section
          aria-label="Account summary"
          className="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5"
        >
          <div className="bg-white border border-[#E6E1F0] rounded-2xl p-5">
            <p className="text-xs font-medium text-[#6C657C]">Total generations</p>
            <p className="mt-2 font-display text-3xl font-semibold text-[#181326] tabular-nums">
              {loading && !data ? '—' : totalAllTime}
            </p>
            <p className="mt-1 text-xs text-[#6C657C]">All saved drafts</p>
          </div>

          <div className="bg-white border border-[#E6E1F0] rounded-2xl p-5">
            <p className="text-xs font-medium text-[#6C657C]">Remaining this month</p>
            <p
              className={`mt-2 font-display text-3xl font-semibold tabular-nums ${
                remaining === 0 ? 'text-[#B91C1C]' : 'text-[#181326]'
              }`}
            >
              {loading && !data ? '—' : remaining}
            </p>
            <p className="mt-1 text-xs text-[#6C657C] font-mono tabular-nums">
              {used} of {limit} used
            </p>
          </div>

          <div className="bg-white border border-[#E6E1F0] rounded-2xl p-5">
            <p className="text-xs font-medium text-[#6C657C]">Subscription status</p>
            <p className="mt-2 font-display text-3xl font-semibold text-[#181326]">
              {planDef.name}
            </p>
            <p
              className={`mt-1 text-xs font-medium ${
                user.subscriptionStatus === 'cancelled' ? 'text-[#B45309]' : 'text-[#15803D]'
              }`}
            >
              {user.plan === 'free'
                ? 'Active · Free tier'
                : user.subscriptionStatus === 'cancelled'
                  ? 'Ends after billing cycle'
                  : 'Active · Monthly'}
            </p>
          </div>

          <div className="bg-white border border-[#E6E1F0] rounded-2xl p-5">
            <p className="text-xs font-medium text-[#6C657C]">Business profiles</p>
            <p className="mt-2 font-display text-3xl font-semibold text-[#181326] tabular-nums">
              {loading && !data ? '—' : `${data?.profileCount ?? 0} / ${data?.maxProfiles ?? planDef.maxProfiles}`}
            </p>
            <Link
              to="/profile"
              className="mt-1 inline-block text-xs font-medium text-[#5235B8] hover:underline underline-offset-4"
            >
              Manage profiles
            </Link>
          </div>
        </section>

        {/* Monthly Allowance Bar */}
        <section className="bg-white border border-[#E6E1F0] rounded-2xl p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div className="text-sm">
              <span className="font-semibold text-[#181326]">Monthly credit allowance</span>
              <span className="text-[#6C657C] ml-2 font-mono text-xs tabular-nums">
                {activeUsage?.period ?? ''}
              </span>
            </div>
            <span className="text-xs font-mono text-[#484257] tabular-nums">
              {remaining} remaining / {limit} total
            </span>
          </div>
          <ProgressBar
            value={used}
            max={limit}
            tone={barTone}
            label="Monthly generation credits used"
            className="h-2"
          />
          {remaining === 0 && (
            <p className="mt-3 text-sm text-[#991B1B]">
              You have used every monthly generation on your {planDef.name} plan.{' '}
              <Link to="/billing" className="font-medium underline underline-offset-4">
                Upgrade your plan
              </Link>{' '}
              for additional monthly credits.
            </p>
          )}
        </section>

        {/* Quick-Access Tools */}
        <section>
          <div className="flex items-baseline justify-between gap-4 mb-4">
            <h3 className="font-display text-xl font-semibold text-[#181326]">Quick-access tools</h3>
            <Link
              to="/generator"
              className="text-xs font-medium text-[#5235B8] hover:underline underline-offset-4"
            >
              Open studio
            </Link>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {TOOL_CATALOG.map((tool) => {
              const unlocked = canAccessPlan(user.plan, tool.minPlan);
              return (
                <Link
                  key={tool.id}
                  to={unlocked ? `/generator?tool=${tool.id}` : `/billing?plan=${tool.minPlan}`}
                  className={`group rounded-xl border p-4 flex flex-col justify-between gap-3 transition-colors ${
                    unlocked
                      ? 'bg-white border-[#E6E1F0] hover:border-[#5235B8]/60 hover:bg-[#FAF9FC]'
                      : 'bg-[#FAF9FC] border-[#E6E1F0] hover:border-[#CFC7E2]'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 text-xs text-[#6C657C]">
                      <span className="font-mono tabular-nums">{tool.index}</span>
                      {!unlocked && (
                        <span className="inline-flex items-center gap-1 text-[#6C657C]">
                          <Lock className="w-3 h-3" />
                          {PLAN_CONFIG[tool.minPlan].name}
                        </span>
                      )}
                    </div>
                    <h4 className="mt-2 font-display text-base font-semibold text-[#181326] group-hover:text-[#5235B8] transition-colors">
                      {tool.shortLabel}
                    </h4>
                  </div>
                  <p className="text-xs text-[#6C657C]">{tool.deliverable}</p>
                </Link>
              );
            })}
          </div>
        </section>

        {/* Recent Content History */}
        <section>
          <div className="flex items-baseline justify-between gap-4 mb-4">
            <h3 className="font-display text-xl font-semibold text-[#181326]">
              Recent content history
            </h3>
            <Link
              to="/history"
              className="text-xs font-medium text-[#5235B8] hover:underline underline-offset-4"
            >
              View all history
            </Link>
          </div>

          <div className="bg-white border border-[#E6E1F0] rounded-2xl overflow-hidden">
            {loading && !data ? (
              <div className="divide-y divide-[#E6E1F0]">
                {[1, 2, 3].map((row) => (
                  <div key={row} className="p-5 flex items-center justify-between gap-4">
                    <div className="space-y-2 flex-1">
                      <div className="h-4 w-48 bg-[#F4F1FA] rounded" />
                      <div className="h-3 w-80 max-w-full bg-[#FAF9FC] rounded" />
                    </div>
                    <div className="h-8 w-16 bg-[#F4F1FA] rounded" />
                  </div>
                ))}
              </div>
            ) : !data || data.recentGenerations.length === 0 ? (
              <div className="p-10 text-center">
                <p className="font-display text-lg font-semibold text-[#181326]">
                  No marketing drafts yet
                </p>
                <p className="mt-1.5 text-sm text-[#484257] max-w-md mx-auto">
                  Your recent Instagram captions, product descriptions, bios, and calendars will
                  appear here after you run your first generation.
                </p>
                <Link
                  to="/generator"
                  className="mt-5 inline-flex items-center justify-center px-4 py-2.5 text-sm font-medium text-white bg-[#5235B8] hover:bg-[#42299A] rounded-lg transition-colors min-h-[42px]"
                >
                  Create your first draft
                </Link>
              </div>
            ) : (
              <div className="divide-y divide-[#E6E1F0]">
                {data.recentGenerations.map((item) => {
                  const tool = TOOL_MAP[item.tool];
                  const lang = LANGUAGE_MAP[item.language];
                  const preview = item.outputText.replace(/\s+/g, ' ').slice(0, 140);
                  return (
                    <div
                      key={item.id}
                      className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#FAF9FC] transition-colors"
                    >
                      <Link to={`/history?id=${item.id}`} className="min-w-0 flex-1 group">
                        <p className="text-sm font-semibold text-[#181326] group-hover:text-[#5235B8] truncate">
                          {item.businessName}
                        </p>
                        <p className="text-xs text-[#6C657C] mt-0.5">
                          {tool.shortLabel} · {lang.label} · {formatRelativeDate(item.createdAt)}
                        </p>
                        <p className="text-sm text-[#484257] mt-1.5 truncate">{preview}</p>
                      </Link>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleQuickCopy(item)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#484257] hover:text-[#181326] border border-[#E6E1F0] rounded-lg hover:bg-white transition-colors min-h-[34px]"
                        >
                          {copiedId === item.id ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-[#15803D]" />
                              Copied
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              Copy
                            </>
                          )}
                        </button>
                        <Link
                          to={`/history?id=${item.id}`}
                          className="inline-flex items-center px-3 py-1.5 text-xs font-medium text-[#5235B8] hover:underline underline-offset-4"
                        >
                          Open
                        </Link>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      </div>
    </AppShell>
  );
}
