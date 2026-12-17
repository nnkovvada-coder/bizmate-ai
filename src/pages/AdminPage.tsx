import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { RefreshCw, Search, ShieldCheck } from 'lucide-react';
import {
  LANGUAGE_MAP,
  PLAN_CONFIG,
  PLAN_IDS,
  TOOL_MAP,
  formatRelativeDate,
  formatShortDate,
  type LanguageId,
  type PlanId,
  type ToolId,
  type UserSummary,
} from '../shared/catalog.ts';
import { ApiError, apiFetch } from '../lib/api.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { AppShell } from '../components/AppShell.tsx';
import { ProgressBar } from '../components/ProgressBar.tsx';

interface AdminStatusResponse {
  isAdminSession: boolean;
  mode: 'env' | 'claimed' | 'unclaimed';
  canClaim: boolean;
}

interface AdminOverviewResponse {
  period: string;
  metrics: {
    userCount: number;
    paidCount: number;
    totalGenerations: number;
    monthGenerations: number;
    verifiedRevenueInr: number;
    verifiedRevenueUsd: number;
  };
  planBreakdown: Array<{ plan: string; count: number }>;
  toolBreakdown: Array<{ tool: string; count: number }>;
  languageBreakdown: Array<{ language: string; count: number }>;
  users: Array<{
    id: number;
    name: string;
    email: string;
    plan: PlanId;
    subscriptionStatus: string;
    currentPeriodEnd: string | null;
    billingProvider: string | null;
    monthUsed: number;
    monthLimit: number;
    totalGenerations: number;
    profileCount: number;
    createdAt: string;
  }>;
  recentPayments: Array<{
    id: number;
    provider: string;
    plan: string;
    amount: number;
    currency: string;
    status: string;
    reference_id: string;
    note: string | null;
    created_at: string;
    user_email: string;
  }>;
  recentActivity: Array<{
    id: number;
    tool: string;
    language: string;
    business_name: string;
    created_at: string;
    user_email: string;
  }>;
}

export function AdminPage() {
  const { updateUser, refreshMe, showToast } = useAuth();

  const [status, setStatus] = useState<AdminStatusResponse | null>(null);
  const [overview, setOverview] = useState<AdminOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Claim / unlock form
  const [passcode, setPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [submittingGate, setSubmittingGate] = useState(false);

  // Table search & actions
  const [userSearch, setUserSearch] = useState('');
  const [busyUserId, setBusyUserId] = useState<number | null>(null);

  const loadOverview = useCallback(async () => {
    setError(null);
    const data = await apiFetch<AdminOverviewResponse>('/api/admin/overview');
    setOverview(data);
  }, []);

  const loadStatus = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const st = await apiFetch<AdminStatusResponse>('/api/admin/status');
      setStatus(st);
      if (st.isAdminSession) {
        await loadOverview();
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to check admin status.');
    } finally {
      setLoading(false);
    }
  }, [loadOverview]);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  const handleClaim = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    if (passcode.length < 10) {
      setError('Choose an admin password with at least 10 characters.');
      return;
    }
    if (passcode !== confirmPasscode) {
      setError('Passwords do not match.');
      return;
    }
    setSubmittingGate(true);
    try {
      const res = await apiFetch<{ ok: boolean; user: UserSummary }>('/api/admin/claim', {
        method: 'POST',
        body: { passcode },
      });
      updateUser(res.user);
      setPasscode('');
      setConfirmPasscode('');
      setStatus({ isAdminSession: true, mode: 'claimed', canClaim: false });
      await loadOverview();
      showToast('Admin password saved and console unlocked.', 'success');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to set admin password.');
    } finally {
      setSubmittingGate(false);
    }
  };

  const handleUnlock = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setSubmittingGate(true);
    try {
      const res = await apiFetch<{ ok: boolean; user: UserSummary }>('/api/admin/unlock', {
        method: 'POST',
        body: { passcode },
      });
      updateUser(res.user);
      setPasscode('');
      setStatus((prev) => (prev ? { ...prev, isAdminSession: true } : prev));
      await loadOverview();
      showToast('Admin console unlocked for this session.', 'success');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to verify admin passcode.');
    } finally {
      setSubmittingGate(false);
    }
  };

  const handlePlanChange = async (userId: number, nextPlan: PlanId) => {
    setBusyUserId(userId);
    try {
      await apiFetch(`/api/admin/users/${userId}/plan`, {
        method: 'PATCH',
        body: { plan: nextPlan, note: `Assigned ${PLAN_CONFIG[nextPlan].name} from Admin Console` },
      });
      showToast(`Updated plan to ${PLAN_CONFIG[nextPlan].name}.`, 'success');
      await Promise.all([loadOverview(), refreshMe()]);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Unable to update plan.', 'error');
    } finally {
      setBusyUserId(null);
    }
  };

  const handleResetUsage = async (userId: number) => {
    setBusyUserId(userId);
    try {
      await apiFetch(`/api/admin/users/${userId}/reset-usage`, { method: 'POST' });
      showToast('Monthly generation count reset to 0.', 'success');
      await Promise.all([loadOverview(), refreshMe()]);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Unable to reset usage.', 'error');
    } finally {
      setBusyUserId(null);
    }
  };

  const filteredUsers = (overview?.users ?? []).filter((u) => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return true;
    return u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q);
  });

  const maxToolCount = Math.max(1, ...(overview?.toolBreakdown.map((t) => t.count) ?? [1]));

  return (
    <AppShell title="Admin Console">
      {loading ? (
        <div className="bg-white border border-[#E6E1F0] rounded-2xl p-8 text-sm text-[#6C657C]">
          Loading admin console...
        </div>
      ) : !status?.isAdminSession ? (
        <div className="max-w-md mx-auto py-8">
          <div className="bg-white border border-[#E6E1F0] rounded-2xl p-6 sm:p-8">
            <ShieldCheck className="w-6 h-6 text-[#5235B8]" strokeWidth={1.8} />
            <h2 className="mt-3 font-display text-2xl font-semibold text-[#181326]">
              {status?.canClaim ? 'Set up admin password' : 'Verify admin access'}
            </h2>
            <p className="mt-2 text-sm text-[#484257] leading-relaxed">
              {status?.canClaim
                ? 'No admin password has been configured yet. Create a one-time owner password (at least 10 characters) to claim the console. This form locks once saved, and setting ADMIN_PASSCODE in server secrets always takes precedence.'
                : status?.mode === 'env'
                  ? 'Enter the ADMIN_PASSCODE configured in your server environment secrets to unlock platform metrics and user management.'
                  : 'Enter your saved admin password to unlock platform metrics and user management for this session.'}
            </p>

            {error && (
              <div
                role="alert"
                className="mt-4 p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B]"
              >
                {error}
              </div>
            )}

            <form
              onSubmit={status?.canClaim ? handleClaim : handleUnlock}
              className="mt-5 space-y-4"
            >
              <div>
                <label htmlFor="adm-pw" className="block text-sm font-medium text-[#181326] mb-1">
                  {status?.canClaim ? 'New admin password' : 'Admin passcode'}
                </label>
                <input
                  id="adm-pw"
                  type="password"
                  required
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                  placeholder={status?.canClaim ? 'At least 10 characters' : 'Enter passcode'}
                  className="w-full px-3.5 py-2.5 text-sm border border-[#CFC7E2] rounded-lg min-h-[44px]"
                />
              </div>

              {status?.canClaim && (
                <div>
                  <label
                    htmlFor="adm-pw-conf"
                    className="block text-sm font-medium text-[#181326] mb-1"
                  >
                    Confirm admin password
                  </label>
                  <input
                    id="adm-pw-conf"
                    type="password"
                    required
                    value={confirmPasscode}
                    onChange={(e) => setConfirmPasscode(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm border border-[#CFC7E2] rounded-lg min-h-[44px]"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={submittingGate}
                className="w-full px-4 py-2.5 text-sm font-medium text-white bg-[#5235B8] hover:bg-[#42299A] disabled:opacity-50 rounded-lg min-h-[44px]"
              >
                {submittingGate
                  ? 'Verifying...'
                  : status?.canClaim
                    ? 'Save password & unlock'
                    : 'Unlock admin console'}
              </button>
            </form>
          </div>
        </div>
      ) : (
        <div className="space-y-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="font-display text-2xl font-semibold tracking-tight text-[#181326]">
                Platform overview
              </h2>
              <p className="mt-1 text-sm text-[#484257]">
                Live workspace metrics for {overview?.period}. Manually assigned plans are logged as
                ₹0 admin grants so verified revenue stays accurate.
              </p>
            </div>
            <button
              type="button"
              onClick={() => loadOverview()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#181326] bg-white border border-[#CFC7E2] hover:bg-[#F4F1FA] rounded-lg min-h-[38px]"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Refresh
            </button>
          </div>

          {error && (
            <div className="p-4 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-sm text-[#991B1B]">
              {error}
            </div>
          )}

          {/* KPI Strip */}
          <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-[#E6E1F0] rounded-2xl p-5">
              <p className="text-xs text-[#6C657C]">Registered users</p>
              <p className="mt-2 font-display text-3xl font-semibold text-[#181326] tabular-nums">
                {overview?.metrics.userCount ?? 0}
              </p>
            </div>
            <div className="bg-white border border-[#E6E1F0] rounded-2xl p-5">
              <p className="text-xs text-[#6C657C]">Active paid plans</p>
              <p className="mt-2 font-display text-3xl font-semibold text-[#181326] tabular-nums">
                {overview?.metrics.paidCount ?? 0}
              </p>
            </div>
            <div className="bg-white border border-[#E6E1F0] rounded-2xl p-5">
              <p className="text-xs text-[#6C657C]">Total generations</p>
              <p className="mt-2 font-display text-3xl font-semibold text-[#181326] tabular-nums">
                {overview?.metrics.totalGenerations ?? 0}
              </p>
              <p className="mt-1 text-xs text-[#6C657C] font-mono tabular-nums">
                {overview?.metrics.monthGenerations ?? 0} this month
              </p>
            </div>
            <div className="bg-white border border-[#E6E1F0] rounded-2xl p-5">
              <p className="text-xs text-[#6C657C]">Verified revenue</p>
              <p className="mt-2 font-display text-3xl font-semibold text-[#181326] tabular-nums">
                ₹{overview?.metrics.verifiedRevenueInr ?? 0}
              </p>
              {(overview?.metrics.verifiedRevenueUsd ?? 0) > 0 && (
                <p className="mt-1 text-xs text-[#6C657C] font-mono tabular-nums">
                  + ${overview?.metrics.verifiedRevenueUsd.toFixed(2)} USD
                </p>
              )}
            </div>
          </section>

          {/* Breakdowns */}
          <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white border border-[#E6E1F0] rounded-2xl p-6 space-y-4">
              <h3 className="font-display text-base font-semibold text-[#181326]">
                Generations by tool
              </h3>
              {!overview || overview.toolBreakdown.length === 0 ? (
                <p className="text-sm text-[#6C657C]">No generations recorded yet.</p>
              ) : (
                <div className="space-y-3">
                  {overview.toolBreakdown.map((row) => {
                    const label = TOOL_MAP[row.tool as ToolId]?.shortLabel ?? row.tool;
                    return (
                      <div key={row.tool} className="space-y-1">
                        <div className="flex justify-between text-xs">
                          <span className="text-[#181326] font-medium">{label}</span>
                          <span className="font-mono text-[#6C657C] tabular-nums">{row.count}</span>
                        </div>
                        <ProgressBar value={row.count} max={maxToolCount} label={label} />
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="bg-white border border-[#E6E1F0] rounded-2xl p-6 space-y-5">
              <div>
                <h3 className="font-display text-base font-semibold text-[#181326] mb-3">
                  Users by plan
                </h3>
                <div className="grid grid-cols-3 gap-4 border-t border-[#E6E1F0] pt-3">
                  {PLAN_IDS.map((pid) => {
                    const found = overview?.planBreakdown.find((p) => p.plan === pid);
                    return (
                      <div key={pid}>
                        <p className="text-xs text-[#6C657C]">{PLAN_CONFIG[pid].name}</p>
                        <p className="mt-1 font-display text-2xl font-semibold text-[#181326] tabular-nums">
                          {found?.count ?? 0}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div>
                <h3 className="font-display text-base font-semibold text-[#181326] mb-3">
                  Generations by language
                </h3>
                {!overview || overview.languageBreakdown.length === 0 ? (
                  <p className="text-sm text-[#6C657C]">No generations recorded yet.</p>
                ) : (
                  <div className="divide-y divide-[#E6E1F0] border-t border-[#E6E1F0] text-sm">
                    {overview.languageBreakdown.map((row) => (
                      <div key={row.language} className="py-2 flex justify-between">
                        <span className="text-[#484257]">
                          {LANGUAGE_MAP[row.language as LanguageId]?.label ?? row.language}
                        </span>
                        <span className="font-mono text-xs text-[#181326] tabular-nums">
                          {row.count}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* Users Table */}
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="font-display text-xl font-semibold text-[#181326]">
                Accounts & plans
              </h3>
              <div className="relative w-full sm:w-72">
                <Search className="w-4 h-4 text-[#6C657C] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Filter users..."
                  className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-[#CFC7E2] rounded-lg min-h-[40px]"
                />
              </div>
            </div>

            <div className="bg-white border border-[#E6E1F0] rounded-2xl overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[760px] text-sm">
                <thead>
                  <tr className="border-b border-[#E6E1F0] text-xs text-[#6C657C]">
                    <th className="py-3 px-5 font-medium">User</th>
                    <th className="py-3 px-4 font-medium">Joined</th>
                    <th className="py-3 px-4 font-medium">Monthly usage</th>
                    <th className="py-3 px-4 font-medium">Total</th>
                    <th className="py-3 px-4 font-medium">Assign plan</th>
                    <th className="py-3 px-5 font-medium text-right">Credits</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E6E1F0]">
                  {filteredUsers.map((row) => (
                    <tr key={row.id} className="hover:bg-[#FAF9FC]">
                      <td className="py-3.5 px-5">
                        <p className="font-medium text-[#181326]">{row.name}</p>
                        <p className="text-xs text-[#6C657C]">{row.email}</p>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-[#6C657C] whitespace-nowrap">
                        {formatShortDate(row.createdAt)}
                      </td>
                      <td className="py-3.5 px-4 font-mono text-xs text-[#181326] tabular-nums">
                        {row.monthUsed} / {row.monthLimit}
                      </td>
                      <td className="py-3.5 px-4 font-mono text-xs text-[#484257] tabular-nums">
                        {row.totalGenerations}
                      </td>
                      <td className="py-3.5 px-4">
                        <select
                          aria-label={`Plan for ${row.email}`}
                          disabled={busyUserId === row.id}
                          value={row.plan}
                          onChange={(e) => handlePlanChange(row.id, e.target.value as PlanId)}
                          className="px-2.5 py-1.5 text-xs bg-white border border-[#CFC7E2] rounded-md min-h-[34px]"
                        >
                          {PLAN_IDS.map((pid) => (
                            <option key={pid} value={pid}>
                              {PLAN_CONFIG[pid].name} ({PLAN_CONFIG[pid].monthlyCredits}/mo)
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3.5 px-5 text-right">
                        <button
                          type="button"
                          disabled={busyUserId === row.id || row.monthUsed === 0}
                          onClick={() => handleResetUsage(row.id)}
                          className="text-xs font-medium text-[#5235B8] hover:underline underline-offset-4 disabled:text-[#6C657C] disabled:no-underline disabled:opacity-50"
                        >
                          Reset month
                        </button>
                      </td>
                    </tr>
                  ))}
                  {filteredUsers.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-sm text-[#6C657C]">
                        No matching accounts.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {/* Recent Activity & Payments */}
          <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white border border-[#E6E1F0] rounded-2xl p-6">
              <h3 className="font-display text-base font-semibold text-[#181326] mb-3">
                Recent generation activity
              </h3>
              {!overview || overview.recentActivity.length === 0 ? (
                <p className="text-sm text-[#6C657C]">No activity yet.</p>
              ) : (
                <div className="divide-y divide-[#E6E1F0] text-xs">
                  {overview.recentActivity.map((act) => (
                    <div key={act.id} className="py-2.5 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-medium text-[#181326] truncate">{act.business_name}</p>
                        <p className="text-[#6C657C] truncate">
                          {act.user_email} · {TOOL_MAP[act.tool as ToolId]?.shortLabel ?? act.tool} ·{' '}
                          {LANGUAGE_MAP[act.language as LanguageId]?.label ?? act.language}
                        </p>
                      </div>
                      <span className="text-[#6C657C] whitespace-nowrap shrink-0">
                        {formatRelativeDate(act.created_at)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white border border-[#E6E1F0] rounded-2xl p-6">
              <h3 className="font-display text-base font-semibold text-[#181326] mb-3">
                Recent billing records
              </h3>
              {!overview || overview.recentPayments.length === 0 ? (
                <p className="text-sm text-[#6C657C]">No billing records yet.</p>
              ) : (
                <div className="divide-y divide-[#E6E1F0] text-xs">
                  {overview.recentPayments.map((pay) => (
                    <div key={pay.id} className="py-2.5 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-medium text-[#181326] truncate">
                          {pay.user_email} · {PLAN_CONFIG[pay.plan as PlanId]?.name ?? pay.plan}
                        </p>
                        <p className="text-[#6C657C] truncate">
                          {pay.provider} · {pay.status} · {pay.reference_id}
                        </p>
                      </div>
                      <span className="font-mono text-[#181326] tabular-nums shrink-0">
                        {pay.currency === 'USD'
                          ? `$${(pay.amount / 100).toFixed(2)}`
                          : `₹${Math.round(pay.amount / 100)}`}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        </div>
      )}
    </AppShell>
  );
}
