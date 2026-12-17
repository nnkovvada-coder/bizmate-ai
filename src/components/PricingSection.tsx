import { useState } from 'react';
import {
  PLAN_CONFIG,
  PLAN_IDS,
  formatPlanPrice,
  type CurrencyId,
  type PlanId,
} from '../shared/catalog.ts';
import { Link } from '../lib/router.tsx';

interface PricingSectionProps {
  currentPlan?: PlanId | null;
  initialCurrency?: CurrencyId;
  onSelectPlan?: (plan: PlanId, currency: CurrencyId) => void;
  showMatrix?: boolean;
}

const COMPARISON_ROWS: ReadonlyArray<{
  label: string;
  free: string;
  starter: string;
  pro: string;
}> = [
  { label: 'Monthly generations', free: '5 / month', starter: '50 / month', pro: '200 / month' },
  { label: 'Instagram captions & hashtags', free: 'Included', starter: 'Included', pro: 'Included' },
  { label: 'WhatsApp promotional messages', free: 'Included', starter: 'Included', pro: 'Included' },
  { label: 'Instagram Reel scripts', free: 'Included', starter: 'Included', pro: 'Included' },
  { label: 'Product descriptions & bios', free: 'Included', starter: 'Included', pro: 'Included' },
  { label: 'Marketing campaign ideas', free: 'Included', starter: 'Included', pro: 'Included' },
  { label: 'Languages supported', free: 'English, Hindi, Telugu', starter: 'English, Hindi, Telugu', pro: 'English, Hindi, Telugu' },
  { label: '7-day social content calendar', free: 'Not included', starter: 'Not included', pro: 'Included' },
  { label: 'Saved business profiles', free: '1 profile', starter: '1 profile', pro: 'Up to 10 profiles' },
  { label: 'History, copy & TXT/MD/CSV export', free: 'Included', starter: 'Included', pro: 'Included' },
];

export function PricingSection({
  currentPlan = null,
  initialCurrency = 'INR',
  onSelectPlan,
  showMatrix = true,
}: PricingSectionProps) {
  const [currency, setCurrency] = useState<CurrencyId>(initialCurrency);

  return (
    <div className="space-y-12">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-xl">
          <h2 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-[#181326] text-balance">
            Simple monthly plans with clear limits.
          </h2>
          <p className="mt-3 text-[#484257] text-base leading-relaxed">
            Every quota and feature boundary is enforced on the server. Start free with five
            monthly drafts and upgrade only when your publishing calendar grows.
          </p>
        </div>

        <div
          className="inline-flex items-center p-1 rounded-lg bg-[#F4F1FA] border border-[#E6E1F0]"
          role="group"
          aria-label="Display currency"
        >
          <button
            type="button"
            onClick={() => setCurrency('INR')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              currency === 'INR'
                ? 'bg-white text-[#181326] shadow-xs'
                : 'text-[#6C657C] hover:text-[#181326]'
            }`}
          >
            India (INR ₹)
          </button>
          <button
            type="button"
            onClick={() => setCurrency('USD')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              currency === 'USD'
                ? 'bg-white text-[#181326] shadow-xs'
                : 'text-[#6C657C] hover:text-[#181326]'
            }`}
          >
            International (USD $)
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {PLAN_IDS.map((planId) => {
          const plan = PLAN_CONFIG[planId];
          const isFeatured = planId === 'starter';
          const isCurrent = currentPlan === planId;

          const buttonLabel = isCurrent
            ? 'Current plan'
            : planId === 'free'
              ? currentPlan
                ? 'Manage in billing'
                : 'Start free'
              : currentPlan
                ? `Switch to ${plan.name}`
                : `Choose ${plan.name}`;

          return (
            <div
              key={planId}
              className={`rounded-2xl p-6 sm:p-7 flex flex-col justify-between border ${
                isFeatured
                  ? 'bg-[#F4F1FA]/70 border-[#5235B8]'
                  : 'bg-white border-[#E6E1F0]'
              }`}
            >
              <div>
                <p className="text-xs font-medium text-[#6C657C]">{plan.audience}</p>
                <div className="mt-2 flex items-baseline justify-between gap-2">
                  <h3 className="font-display text-2xl font-semibold text-[#181326]">
                    {plan.name}
                  </h3>
                  {isFeatured && !isCurrent && (
                    <span className="text-xs font-medium text-[#5235B8]">Most common</span>
                  )}
                  {isCurrent && (
                    <span className="text-xs font-medium text-[#15803D]">Active</span>
                  )}
                </div>

                <div className="mt-5 flex items-baseline gap-1.5">
                  <span className="font-display text-4xl font-bold tracking-tight text-[#181326] tabular-nums">
                    {formatPlanPrice(plan, currency)}
                  </span>
                  <span className="text-sm text-[#6C657C]">/ month</span>
                </div>
                <p className="mt-1 text-xs text-[#6C657C] font-mono tabular-nums">
                  {plan.monthlyCredits} generations per month
                </p>

                <ul className="mt-6 pt-6 border-t border-[#E6E1F0] space-y-3 text-sm text-[#484257]">
                  {plan.highlights.map((line) => (
                    <li key={line} className="leading-snug">
                      {line}
                    </li>
                  ))}
                </ul>
              </div>

              <div className="mt-8">
                {onSelectPlan ? (
                  <button
                    type="button"
                    disabled={isCurrent}
                    onClick={() => onSelectPlan(planId, currency)}
                    className={`w-full inline-flex items-center justify-center px-4 py-2.5 text-sm font-medium rounded-lg transition-colors min-h-[44px] ${
                      isCurrent
                        ? 'bg-[#EBE5F7] text-[#6C657C] cursor-not-allowed'
                        : isFeatured
                          ? 'bg-[#5235B8] text-white hover:bg-[#42299A]'
                          : 'bg-white text-[#181326] border border-[#CFC7E2] hover:bg-[#F4F1FA]'
                    }`}
                  >
                    {buttonLabel}
                  </button>
                ) : (
                  <Link
                    to={currentPlan ? '/billing' : `/signup?plan=${planId}`}
                    className={`w-full inline-flex items-center justify-center px-4 py-2.5 text-sm font-medium rounded-lg transition-colors min-h-[44px] ${
                      isFeatured
                        ? 'bg-[#5235B8] text-white hover:bg-[#42299A]'
                        : 'bg-white text-[#181326] border border-[#CFC7E2] hover:bg-[#F4F1FA]'
                    }`}
                  >
                    {buttonLabel}
                  </Link>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {showMatrix && (
        <div className="overflow-x-auto border-t border-[#E6E1F0] pt-8">
          <table className="w-full text-left border-collapse min-w-[600px]">
            <thead>
              <tr className="border-b border-[#E6E1F0] text-xs font-medium text-[#6C657C]">
                <th className="py-3 pr-4 font-medium">Capability</th>
                <th className="py-3 px-4 font-medium">Free</th>
                <th className="py-3 px-4 font-medium text-[#372085]">Starter</th>
                <th className="py-3 pl-4 font-medium">Pro</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6E1F0] text-sm">
              {COMPARISON_ROWS.map((row) => (
                <tr key={row.label} className="hover:bg-white/70 transition-colors">
                  <td className="py-3.5 pr-4 text-[#181326] font-medium">{row.label}</td>
                  <td
                    className={`py-3.5 px-4 tabular-nums ${
                      row.free === 'Not included' ? 'text-[#6C657C]' : 'text-[#484257]'
                    }`}
                  >
                    {row.free}
                  </td>
                  <td
                    className={`py-3.5 px-4 tabular-nums ${
                      row.starter === 'Not included' ? 'text-[#6C657C]' : 'text-[#181326]'
                    }`}
                  >
                    {row.starter}
                  </td>
                  <td className="py-3.5 pl-4 text-[#181326] tabular-nums">{row.pro}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-4 text-xs text-[#6C657C]">
            Subscriptions are verified on the server via Razorpay (India) or Stripe (international)
            webhooks before activation. Payment availability depends on configured merchant accounts.
          </p>
        </div>
      )}
    </div>
  );
}
