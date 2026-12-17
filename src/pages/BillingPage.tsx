import { useCallback, useEffect, useState } from 'react';
import { Check, Copy, ExternalLink, RefreshCw } from 'lucide-react';
import {
  PLAN_CONFIG,
  formatPlanPrice,
  formatShortDate,
  type CurrencyId,
  type PaymentRecord,
  type UsageSummary,
  type UserSummary,
} from '../shared/catalog.ts';
import { ApiError, apiFetch } from '../lib/api.ts';
import { copyTextToClipboard } from '../lib/clipboard.ts';
import { Link, useRouter } from '../lib/router.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { AppShell } from '../components/AppShell.tsx';
import { ProgressBar } from '../components/ProgressBar.tsx';

interface BillingStatusResponse {
  user: UserSummary;
  usage: UsageSummary;
  providers: {
    razorpay: { checkoutEnabled: boolean; webhookEnabled: boolean; supportedCurrency: 'INR' };
    stripe: {
      checkoutEnabled: boolean;
      webhookEnabled: boolean;
      supportedCurrencies: readonly ['INR', 'USD'];
    };
  };
  webhookUrls: {
    razorpay: string;
    stripe: string;
  };
  payments: PaymentRecord[];
}

interface RazorpayOrderResponse {
  provider: 'razorpay';
  keyId: string;
  orderId: string;
  amount: number;
  currency: 'INR';
  planName: string;
  customerName: string;
  customerEmail: string;
}

interface StripeSessionResponse {
  provider: 'stripe';
  checkoutUrl: string;
  sessionId: string;
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => { open: () => void };
  }
}

function loadRazorpayScript(): Promise<boolean> {
  return new Promise((resolve) => {
    if (window.Razorpay) {
      resolve(true);
      return;
    }
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://checkout.razorpay.com/v1/checkout.js"]',
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(Boolean(window.Razorpay)));
      existing.addEventListener('error', () => resolve(false));
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(Boolean(window.Razorpay));
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

function formatMinorAmount(amountMinor: number, currency: string): string {
  if (amountMinor === 0) return currency === 'USD' ? '$0.00' : '₹0';
  const major = amountMinor / 100;
  return currency === 'USD' ? `$${major.toFixed(2)}` : `₹${major.toFixed(0)}`;
}

function formatPaymentStatus(status: string): { label: string; className: string } {
  switch (status) {
    case 'paid':
      return { label: 'Verified paid', className: 'text-[#15803D]' };
    case 'pending':
      return { label: 'Awaiting webhook', className: 'text-[#B45309]' };
    case 'admin_grant':
      return { label: 'Admin assigned', className: 'text-[#372085]' };
    case 'failed':
      return { label: 'Failed', className: 'text-[#B91C1C]' };
    default:
      return { label: status, className: 'text-[#6C657C]' };
  }
}

export function BillingPage() {
  const { user, updateUser, updateUsage, showToast } = useAuth();
  const { params } = useRouter();

  const [data, setData] = useState<BillingStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [provider, setProvider] = useState<'razorpay' | 'stripe'>('razorpay');
  const [currency, setCurrency] = useState<CurrencyId>(user?.preferredCurrency ?? 'INR');
  const [busyPlan, setBusyPlan] = useState<'starter' | 'pro' | null>(null);
  const [stripeUrl, setStripeUrl] = useState<string | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [copiedWebhook, setCopiedWebhook] = useState<string | null>(null);

  const highlightedPlan = params.get('plan');
  const checkoutState = params.get('checkout');

  const loadBilling = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<BillingStatusResponse>('/api/billing/status');
      setData(res);
      updateUser(res.user);
      updateUsage(res.usage);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load subscription details.');
    } finally {
      setLoading(false);
    }
  }, [updateUser, updateUsage]);

  useEffect(() => {
    loadBilling();
  }, [loadBilling]);

  if (!user) return null;

  const planDef = PLAN_CONFIG[user.plan];
  const usage = data?.usage;
  const used = usage?.used ?? 0;
  const limit = usage?.limit ?? planDef.monthlyCredits;
  const activeProviderReady =
    provider === 'razorpay'
      ? Boolean(data?.providers.razorpay.checkoutEnabled)
      : Boolean(data?.providers.stripe.checkoutEnabled);

  const handleCheckout = async (targetPlan: 'starter' | 'pro') => {
    setError(null);
    setStripeUrl(null);
    setBusyPlan(targetPlan);

    try {
      const effectiveCurrency: CurrencyId = provider === 'razorpay' ? 'INR' : currency;
      const res = await apiFetch<RazorpayOrderResponse | StripeSessionResponse>(
        '/api/billing/checkout',
        {
          method: 'POST',
          body: { plan: targetPlan, provider, currency: effectiveCurrency },
        },
      );

      if (res.provider === 'stripe') {
        if (!res.checkoutUrl.startsWith('https://checkout.stripe.com/')) {
          throw new Error('Unexpected checkout destination returned by server.');
        }
        setStripeUrl(res.checkoutUrl);
        showToast('Checkout session ready. Continue to Stripe to complete payment.', 'neutral');
        await loadBilling();
        return;
      }

      const loaded = await loadRazorpayScript();
      if (!loaded || !window.Razorpay) {
        setError('Unable to load Razorpay Checkout script. Please check your network connection.');
        return;
      }

      const rzp = new window.Razorpay({
        key: res.keyId,
        amount: res.amount,
        currency: res.currency,
        name: 'BIZMATE AI',
        description: res.planName,
        order_id: res.orderId,
        prefill: { name: res.customerName, email: res.customerEmail },
        theme: { color: '#5235B8' },
        handler: async (response: {
          razorpay_order_id?: string;
          razorpay_payment_id?: string;
          razorpay_signature?: string;
        }) => {
          try {
            const verifyRes = await apiFetch<{
              ok: boolean;
              message: string;
              user?: UserSummary;
              usage?: UsageSummary;
            }>('/api/billing/verify-razorpay', {
              method: 'POST',
              body: {
                orderId: response.razorpay_order_id ?? '',
                paymentId: response.razorpay_payment_id ?? '',
                signature: response.razorpay_signature ?? '',
              },
            });
            if (verifyRes.user) updateUser(verifyRes.user);
            if (verifyRes.usage) updateUsage(verifyRes.usage);
            showToast(verifyRes.message, verifyRes.ok ? 'success' : 'neutral');
            await loadBilling();
          } catch (verifyErr) {
            setError(
              verifyErr instanceof ApiError
                ? verifyErr.message
                : 'Awaiting server webhook confirmation for your payment.',
            );
          }
        },
      });
      rzp.open();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to start checkout.');
    } finally {
      setBusyPlan(null);
    }
  };

  const handleCancelRenewal = async () => {
    setCancelling(true);
    try {
      const res = await apiFetch<{ user: UserSummary; message: string }>('/api/billing/cancel', {
        method: 'POST',
      });
      updateUser(res.user);
      setConfirmCancel(false);
      showToast(res.message, 'neutral');
      await loadBilling();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Unable to cancel renewal.', 'error');
    } finally {
      setCancelling(false);
    }
  };

  const copyWebhook = async (key: string, url: string) => {
    const ok = await copyTextToClipboard(url);
    if (ok) {
      setCopiedWebhook(key);
      window.setTimeout(() => setCopiedWebhook((prev) => (prev === key ? null : prev)), 1800);
    } else {
      showToast('Copy failed. Please select the URL manually.', 'error');
    }
  };

  return (
    <AppShell title="Subscription">
      <div className="space-y-8">
        {checkoutState === 'returned' && (
          <div className="p-4 rounded-xl bg-[#F4F1FA] border border-[#D8CEF0] text-sm text-[#372085] flex flex-wrap items-center justify-between gap-3">
            <span>
              Checkout submitted. Subscriptions activate strictly after the server verifies the
              signed payment webhook from the provider.
            </span>
            <button
              type="button"
              onClick={loadBilling}
              className="inline-flex items-center gap-1.5 font-medium underline underline-offset-4 whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Refresh status
            </button>
          </div>
        )}

        {checkoutState === 'cancelled' && (
          <div className="p-4 rounded-xl bg-white border border-[#E6E1F0] text-sm text-[#484257]">
            Checkout was cancelled. Your current plan has not changed.
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="p-4 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-sm text-[#991B1B]"
          >
            {error}
          </div>
        )}

        {/* Current Plan Card */}
        <section className="bg-white border border-[#E6E1F0] rounded-2xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-3 flex-1 max-w-xl">
            <p className="text-xs text-[#6C657C]">
              Current subscription ·{' '}
              <span
                className={
                  user.subscriptionStatus === 'cancelled' ? 'text-[#B45309] font-medium' : 'text-[#15803D] font-medium'
                }
              >
                {user.plan === 'free'
                  ? 'Active'
                  : user.subscriptionStatus === 'cancelled'
                    ? 'Cancelled (active until period end)'
                    : 'Active'}
              </span>
            </p>
            <div className="flex flex-wrap items-baseline gap-3">
              <h2 className="font-display text-3xl font-semibold text-[#181326]">{planDef.name}</h2>
              <span className="font-mono text-sm text-[#484257] tabular-nums">
                {formatPlanPrice(planDef, currency)} / month
              </span>
              {user.currentPeriodEnd && (
                <span className="text-xs text-[#6C657C]">
                  · Valid through {formatShortDate(user.currentPeriodEnd)}
                </span>
              )}
            </div>
            <div>
              <div className="flex items-center justify-between text-xs text-[#6C657C] mb-1.5 font-mono tabular-nums">
                <span>Monthly generations ({usage?.period ?? 'current'})</span>
                <span>
                  {used} / {limit} used
                </span>
              </div>
              <ProgressBar value={used} max={limit} label="Monthly credit usage" className="h-2" />
            </div>
          </div>

          <div className="flex flex-col items-start md:items-end gap-2 shrink-0">
            <Link
              to="/pricing"
              className="text-xs font-medium text-[#5235B8] hover:underline underline-offset-4"
            >
              Compare full plan matrix
            </Link>
            {user.plan !== 'free' && user.subscriptionStatus === 'active' && (
              confirmCancel ? (
                <div className="flex items-center gap-2 mt-2">
                  <button
                    type="button"
                    disabled={cancelling}
                    onClick={handleCancelRenewal}
                    className="px-3 py-1.5 text-xs font-medium text-white bg-[#B91C1C] rounded-lg min-h-[36px]"
                  >
                    {cancelling ? 'Cancelling...' : 'Confirm cancel'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmCancel(false)}
                    className="px-2.5 py-1.5 text-xs text-[#6C657C] min-h-[36px]"
                  >
                    Keep plan
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmCancel(true)}
                  className="mt-1 px-3.5 py-2 text-xs font-medium text-[#484257] hover:text-[#B91C1C] border border-[#E6E1F0] rounded-lg hover:bg-[#FEF2F2] transition-colors min-h-[36px]"
                >
                  Cancel renewal
                </button>
              )
            )}
          </div>
        </section>

        {/* Upgrade Controls */}
        <section className="space-y-5">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h3 className="font-display text-xl font-semibold text-[#181326]">Upgrade plan</h3>
              <p className="mt-1 text-sm text-[#484257]">
                Choose a payment gateway based on your billing region. Paid plans activate only
                after verified server confirmation.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div
                className="inline-flex p-1 rounded-lg bg-[#F4F1FA] border border-[#E6E1F0]"
                role="group"
                aria-label="Payment gateway"
              >
                <button
                  type="button"
                  onClick={() => {
                    setProvider('razorpay');
                    setCurrency('INR');
                    setStripeUrl(null);
                  }}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    provider === 'razorpay'
                      ? 'bg-white text-[#181326] shadow-xs'
                      : 'text-[#6C657C] hover:text-[#181326]'
                  }`}
                >
                  Razorpay (India · INR)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setProvider('stripe');
                    setStripeUrl(null);
                  }}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    provider === 'stripe'
                      ? 'bg-white text-[#181326] shadow-xs'
                      : 'text-[#6C657C] hover:text-[#181326]'
                  }`}
                >
                  Stripe (International)
                </button>
              </div>

              {provider === 'stripe' && (
                <select
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value as CurrencyId)}
                  aria-label="Stripe currency"
                  className="px-3 py-2 text-xs font-medium bg-white border border-[#CFC7E2] rounded-lg min-h-[38px]"
                >
                  <option value="USD">USD ($)</option>
                  <option value="INR">INR (₹)</option>
                </select>
              )}
            </div>
          </div>

          {stripeUrl && (
            <div className="p-4 rounded-xl bg-[#F4F1FA] border border-[#5235B8] flex flex-wrap items-center justify-between gap-4">
              <p className="text-sm text-[#181326]">
                Your Stripe checkout session has been created with server-verified pricing.
              </p>
              <a
                href={stripeUrl}
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-[#5235B8] hover:bg-[#42299A] rounded-lg min-h-[40px] whitespace-nowrap"
              >
                Continue to Stripe Checkout
                <ExternalLink className="w-4 h-4" />
              </a>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {(['starter', 'pro'] as const).map((targetId) => {
              const plan = PLAN_CONFIG[targetId];
              const isCurrent = user.plan === targetId;
              const isHighlighted = highlightedPlan === targetId;
              const displayCurr: CurrencyId = provider === 'razorpay' ? 'INR' : currency;

              return (
                <div
                  key={targetId}
                  className={`rounded-2xl p-6 border flex flex-col justify-between gap-6 ${
                    isHighlighted
                      ? 'bg-[#F4F1FA]/60 border-[#5235B8]'
                      : 'bg-white border-[#E6E1F0]'
                  }`}
                >
                  <div>
                    <p className="text-xs text-[#6C657C]">{plan.audience}</p>
                    <div className="mt-1.5 flex items-baseline justify-between gap-2">
                      <h4 className="font-display text-2xl font-semibold text-[#181326]">
                        {plan.name}
                      </h4>
                      <span className="font-display text-2xl font-bold text-[#181326] tabular-nums">
                        {formatPlanPrice(plan, displayCurr)}
                        <span className="text-xs font-normal text-[#6C657C]"> / mo</span>
                      </span>
                    </div>
                    <ul className="mt-4 pt-4 border-t border-[#E6E1F0] space-y-2 text-sm text-[#484257]">
                      {plan.highlights.map((h) => (
                        <li key={h}>{h}</li>
                      ))}
                    </ul>
                  </div>

                  <button
                    type="button"
                    disabled={isCurrent || busyPlan !== null || loading || !activeProviderReady}
                    onClick={() => handleCheckout(targetId)}
                    className={`w-full inline-flex items-center justify-center px-4 py-2.5 text-sm font-medium rounded-lg transition-colors min-h-[44px] ${
                      isCurrent
                        ? 'bg-[#EBE5F7] text-[#6C657C] cursor-not-allowed'
                        : !activeProviderReady
                          ? 'bg-[#FAF9FC] text-[#6C657C] border border-[#E6E1F0] cursor-not-allowed'
                          : 'bg-[#5235B8] text-white hover:bg-[#42299A] disabled:opacity-50'
                    }`}
                  >
                    {isCurrent
                      ? 'Current active plan'
                      : busyPlan === targetId
                        ? 'Creating checkout...'
                        : !activeProviderReady
                          ? `${provider === 'razorpay' ? 'Razorpay' : 'Stripe'} not configured yet`
                          : `Pay ${formatPlanPrice(plan, displayCurr)} with ${provider === 'razorpay' ? 'Razorpay' : 'Stripe'}`}
                  </button>
                </div>
              );
            })}
          </div>
        </section>

        {/* Webhook & Provider Configuration Reference (Read-Only, No Secret Inputs) */}
        {data && (!data.providers.razorpay.checkoutEnabled || !data.providers.stripe.checkoutEnabled) && (
          <section className="bg-[#F4F1FA]/70 border border-[#E6E1F0] rounded-2xl p-6 space-y-4">
            <div>
              <h3 className="font-display text-base font-semibold text-[#181326]">
                Payment gateway readiness
              </h3>
              <p className="mt-1 text-sm text-[#484257]">
                To keep subscriptions trustworthy, plans are never marked paid from the browser.
                Configure your merchant credentials as server environment secrets (see{' '}
                <code className="font-mono text-xs">.env.example</code>) and register the signed
                webhook URL below. For internal testing or manual invoices, use the{' '}
                <Link to="/admin" className="font-medium text-[#5235B8] underline underline-offset-4">
                  Admin Console
                </Link>
                .
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
              <div className="space-y-2 text-xs">
                <p className="font-semibold text-[#181326]">
                  Razorpay (India) ·{' '}
                  <span
                    className={
                      data.providers.razorpay.checkoutEnabled ? 'text-[#15803D]' : 'text-[#6C657C]'
                    }
                  >
                    {data.providers.razorpay.checkoutEnabled ? 'Keys configured' : 'Keys pending'}
                  </span>
                </p>
                <p className="text-[#484257] font-mono">
                  RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET
                </p>
                <div className="flex items-center gap-2 pt-1">
                  <code className="flex-1 truncate px-2.5 py-1.5 bg-white border border-[#E6E1F0] rounded-md text-[#181326] font-mono">
                    {data.webhookUrls.razorpay}
                  </code>
                  <button
                    type="button"
                    onClick={() => copyWebhook('rzp', data.webhookUrls.razorpay)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-white border border-[#E6E1F0] rounded-md text-[#181326] hover:bg-[#FAF9FC]"
                  >
                    {copiedWebhook === 'rzp' ? <Check className="w-3.5 h-3.5 text-[#15803D]" /> : <Copy className="w-3.5 h-3.5" />}
                    Copy
                  </button>
                </div>
              </div>

              <div className="space-y-2 text-xs">
                <p className="font-semibold text-[#181326]">
                  Stripe (International) ·{' '}
                  <span
                    className={
                      data.providers.stripe.checkoutEnabled ? 'text-[#15803D]' : 'text-[#6C657C]'
                    }
                  >
                    {data.providers.stripe.checkoutEnabled ? 'Keys configured' : 'Keys pending'}
                  </span>
                </p>
                <p className="text-[#484257] font-mono">
                  STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET
                </p>
                <div className="flex items-center gap-2 pt-1">
                  <code className="flex-1 truncate px-2.5 py-1.5 bg-white border border-[#E6E1F0] rounded-md text-[#181326] font-mono">
                    {data.webhookUrls.stripe}
                  </code>
                  <button
                    type="button"
                    onClick={() => copyWebhook('stripe', data.webhookUrls.stripe)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-white border border-[#E6E1F0] rounded-md text-[#181326] hover:bg-[#FAF9FC]"
                  >
                    {copiedWebhook === 'stripe' ? <Check className="w-3.5 h-3.5 text-[#15803D]" /> : <Copy className="w-3.5 h-3.5" />}
                    Copy
                  </button>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* Billing Ledger */}
        <section>
          <h3 className="font-display text-xl font-semibold text-[#181326] mb-4">
            Billing history
          </h3>
          <div className="bg-white border border-[#E6E1F0] rounded-2xl overflow-x-auto">
            {loading && !data ? (
              <div className="p-6 text-sm text-[#6C657C]">Loading billing history...</div>
            ) : !data || data.payments.length === 0 ? (
              <div className="p-8 text-center text-sm text-[#6C657C]">
                No billing transactions recorded yet.
              </div>
            ) : (
              <table className="w-full text-left border-collapse min-w-[640px] text-sm">
                <thead>
                  <tr className="border-b border-[#E6E1F0] text-xs text-[#6C657C]">
                    <th className="py-3 px-5 font-medium">Date</th>
                    <th className="py-3 px-4 font-medium">Plan</th>
                    <th className="py-3 px-4 font-medium">Provider</th>
                    <th className="py-3 px-4 font-medium">Status</th>
                    <th className="py-3 px-4 font-medium">Reference</th>
                    <th className="py-3 px-5 font-medium text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E6E1F0]">
                  {data.payments.map((payment) => {
                    const st = formatPaymentStatus(payment.status);
                    return (
                      <tr key={payment.id} className="hover:bg-[#FAF9FC]">
                        <td className="py-3.5 px-5 text-[#484257] whitespace-nowrap">
                          {formatShortDate(payment.createdAt)}
                        </td>
                        <td className="py-3.5 px-4 font-medium text-[#181326]">
                          {PLAN_CONFIG[payment.plan].name}
                        </td>
                        <td className="py-3.5 px-4 text-[#484257] capitalize">
                          {payment.provider.replace('_', ' ')}
                        </td>
                        <td className={`py-3.5 px-4 text-xs font-medium ${st.className}`}>
                          {st.label}
                        </td>
                        <td className="py-3.5 px-4 font-mono text-xs text-[#6C657C] max-w-[180px] truncate">
                          {payment.referenceId}
                        </td>
                        <td className="py-3.5 px-5 text-right font-mono tabular-nums text-[#181326]">
                          {formatMinorAmount(payment.amount, payment.currency)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </section>
      </div>
    </AppShell>
  );
}
