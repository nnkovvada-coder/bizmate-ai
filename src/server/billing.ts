import crypto from 'node:crypto';
import { PLAN_CONFIG, type CurrencyId, type PlanId } from '../shared/catalog.ts';
import { db } from './db.ts';
import { timingSafeStringEqual } from './security.ts';

export type PaidPlanId = Exclude<PlanId, 'free'>;
export type PaymentProviderId = 'razorpay' | 'stripe';

export interface ProviderStatus {
  razorpay: {
    checkoutEnabled: boolean;
    webhookEnabled: boolean;
    supportedCurrency: 'INR';
  };
  stripe: {
    checkoutEnabled: boolean;
    webhookEnabled: boolean;
    supportedCurrencies: readonly ['INR', 'USD'];
  };
}

export function getBillingProviderStatus(): ProviderStatus {
  const rzpKey = process.env.RAZORPAY_KEY_ID?.trim();
  const rzpSecret = process.env.RAZORPAY_KEY_SECRET?.trim();
  const rzpWebhook = process.env.RAZORPAY_WEBHOOK_SECRET?.trim();
  const stripeKey = process.env.STRIPE_SECRET_KEY?.trim();
  const stripeWebhook = process.env.STRIPE_WEBHOOK_SECRET?.trim();

  return {
    razorpay: {
      checkoutEnabled: Boolean(rzpKey && rzpSecret),
      webhookEnabled: Boolean(rzpWebhook),
      supportedCurrency: 'INR',
    },
    stripe: {
      checkoutEnabled: Boolean(stripeKey),
      webhookEnabled: Boolean(stripeWebhook),
      supportedCurrencies: ['INR', 'USD'],
    },
  };
}

interface PendingPaymentRow {
  id: number;
  user_id: number;
  provider: string;
  plan: string;
  amount: number;
  currency: string;
  status: string;
  reference_id: string;
}

const stmtInsertPayment = db.prepare(`
  INSERT INTO payments (user_id, provider, plan, amount, currency, status, reference_id, note, created_at, updated_at)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`);

const stmtFindPaymentByRef = db.prepare(
  'SELECT id, user_id, provider, plan, amount, currency, status, reference_id FROM payments WHERE provider = ? AND reference_id = ?',
);

const stmtInsertWebhookEvent = db.prepare(`
  INSERT INTO webhook_events (provider, event_id, event_type, processed_at)
  VALUES (?, ?, ?, ?)
  ON CONFLICT (provider, event_id) DO NOTHING
`);

const stmtMarkPaymentPaid = db.prepare(`
  UPDATE payments SET status = 'paid', note = COALESCE(?, note), updated_at = ?
  WHERE id = ? AND status != 'paid'
`);

const stmtUpdateUserPlan = db.prepare(`
  UPDATE users
  SET plan = ?, subscription_status = ?, billing_provider = ?, current_period_end = ?, updated_at = ?
  WHERE id = ?
`);

function addDaysIso(days: number): string {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString();
}

const activateVerifiedPaymentTx = db.transaction(
  (params: {
    provider: PaymentProviderId;
    eventId: string;
    eventType: string;
    referenceId: string;
    paidAmount: number;
    paidCurrency: string;
    note: string;
  }): { status: 'activated' | 'duplicate' | 'ignored' | 'mismatch'; reason?: string } => {
    const now = new Date().toISOString();
    const evRes = stmtInsertWebhookEvent.run(params.provider, params.eventId, params.eventType, now);
    if (evRes.changes === 0) {
      return { status: 'duplicate' };
    }

    const payment = stmtFindPaymentByRef.get(params.provider, params.referenceId) as
      | PendingPaymentRow
      | undefined;
    if (!payment) {
      return { status: 'ignored', reason: 'No matching checkout record found.' };
    }
    if (payment.status === 'paid') {
      return { status: 'duplicate' };
    }

    if (
      payment.amount !== params.paidAmount ||
      payment.currency.toUpperCase() !== params.paidCurrency.toUpperCase()
    ) {
      return { status: 'mismatch', reason: 'Verified payment amount or currency does not match order.' };
    }

    stmtMarkPaymentPaid.run(params.note, now, payment.id);
    const periodEnd = addDaysIso(30);
    stmtUpdateUserPlan.run(payment.plan, 'active', params.provider, periodEnd, now, payment.user_id);
    return { status: 'activated' };
  },
);

export async function createRazorpayOrder(
  user: { id: number; name: string; email: string },
  planId: PaidPlanId,
): Promise<{
  provider: 'razorpay';
  keyId: string;
  orderId: string;
  amount: number;
  currency: 'INR';
  planName: string;
  customerName: string;
  customerEmail: string;
}> {
  const keyId = process.env.RAZORPAY_KEY_ID?.trim();
  const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim();
  if (!keyId || !keySecret) {
    throw new Error('RAZORPAY_NOT_CONFIGURED');
  }

  const plan = PLAN_CONFIG[planId];
  const amountPaise = plan.priceInrPaise;
  const receipt = `bm_${user.id}_${Date.now()}`.slice(0, 40);
  const authHeader = `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`;

  const response = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: {
      Authorization: authHeader,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      amount: amountPaise,
      currency: 'INR',
      receipt,
      notes: {
        userId: String(user.id),
        plan: planId,
      },
    }),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    console.error('Razorpay order creation failed:', response.status, errText.slice(0, 300));
    throw new Error('Unable to create Razorpay checkout order. Please verify gateway credentials.');
  }

  const data = (await response.json()) as { id?: string; amount?: number; currency?: string };
  if (!data.id || typeof data.id !== 'string') {
    throw new Error('Unexpected response from Razorpay order API.');
  }

  const now = new Date().toISOString();
  stmtInsertPayment.run(
    user.id,
    'razorpay',
    planId,
    amountPaise,
    'INR',
    'pending',
    data.id,
    `Razorpay ${plan.name} monthly order`,
    now,
    now,
  );

  return {
    provider: 'razorpay',
    keyId,
    orderId: data.id,
    amount: amountPaise,
    currency: 'INR',
    planName: `BIZMATE AI ${plan.name}`,
    customerName: user.name,
    customerEmail: user.email,
  };
}

const RZP_ORDER_RE = /^order_[A-Za-z0-9]{10,40}$/;
const RZP_PAYMENT_RE = /^pay_[A-Za-z0-9]{10,40}$/;

export async function verifyAndCaptureRazorpayCallback(params: {
  userId: number;
  orderId: string;
  paymentId: string;
  signature: string;
}): Promise<{ ok: boolean; status: string; message: string }> {
  const keyId = process.env.RAZORPAY_KEY_ID?.trim();
  const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim();
  if (!keyId || !keySecret) {
    return { ok: false, status: 'unconfigured', message: 'Razorpay is not configured on this server.' };
  }

  if (!RZP_ORDER_RE.test(params.orderId) || !RZP_PAYMENT_RE.test(params.paymentId)) {
    return { ok: false, status: 'invalid', message: 'Invalid Razorpay reference format.' };
  }

  const expectedSig = crypto
    .createHmac('sha256', keySecret)
    .update(`${params.orderId}|${params.paymentId}`, 'utf8')
    .digest('hex');

  if (!timingSafeStringEqual(expectedSig, params.signature.trim())) {
    return { ok: false, status: 'invalid_signature', message: 'Payment signature verification failed.' };
  }

  const pending = stmtFindPaymentByRef.get('razorpay', params.orderId) as
    | PendingPaymentRow
    | undefined;
  if (!pending || pending.user_id !== params.userId) {
    return { ok: false, status: 'not_found', message: 'Matching order not found for this account.' };
  }
  if (pending.status === 'paid') {
    return { ok: true, status: 'already_paid', message: 'Subscription is already active.' };
  }

  // Server-to-server confirmation against Razorpay Payments API (never trust client status alone).
  const authHeader = `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`;
  const verifyRes = await fetch(
    `https://api.razorpay.com/v1/payments/${encodeURIComponent(params.paymentId)}`,
    {
      method: 'GET',
      headers: { Authorization: authHeader },
    },
  );

  if (!verifyRes.ok) {
    return {
      ok: false,
      status: 'pending_webhook',
      message: 'Payment is awaiting server confirmation via Razorpay webhook.',
    };
  }

  const paymentData = (await verifyRes.json()) as {
    status?: string;
    order_id?: string;
    amount?: number;
    currency?: string;
  };

  if (paymentData.status !== 'captured' || paymentData.order_id !== params.orderId) {
    return {
      ok: false,
      status: 'pending_webhook',
      message: 'Payment is authorized and awaiting final capture confirmation from Razorpay.',
    };
  }

  const activation = activateVerifiedPaymentTx.immediate({
    provider: 'razorpay',
    eventId: `verify_${params.paymentId}`,
    eventType: 'payment.verified_api',
    referenceId: params.orderId,
    paidAmount: Number(paymentData.amount ?? 0),
    paidCurrency: String(paymentData.currency ?? ''),
    note: `Verified Razorpay payment ${params.paymentId}`,
  });

  if (activation.status === 'mismatch') {
    return { ok: false, status: 'mismatch', message: activation.reason ?? 'Amount mismatch.' };
  }

  return { ok: true, status: activation.status, message: 'Payment verified and subscription activated.' };
}

export async function createStripeCheckoutSession(
  user: { id: number; email: string },
  planId: PaidPlanId,
  currency: CurrencyId,
  baseUrl: string,
): Promise<{ provider: 'stripe'; checkoutUrl: string; sessionId: string }> {
  const secretKey = process.env.STRIPE_SECRET_KEY?.trim();
  if (!secretKey) {
    throw new Error('STRIPE_NOT_CONFIGURED');
  }

  const plan = PLAN_CONFIG[planId];
  const unitAmount = currency === 'INR' ? plan.priceInrPaise : plan.priceUsdCents;
  const stripeCurrency = currency.toLowerCase();

  const body = new URLSearchParams();
  body.set('mode', 'payment');
  body.set('success_url', `${baseUrl}/billing?checkout=returned&provider=stripe`);
  body.set('cancel_url', `${baseUrl}/billing?checkout=cancelled`);
  body.set('customer_email', user.email);
  body.set('client_reference_id', String(user.id));
  body.set('metadata[userId]', String(user.id));
  body.set('metadata[plan]', planId);
  body.set('line_items[0][quantity]', '1');
  body.set('line_items[0][price_data][currency]', stripeCurrency);
  body.set('line_items[0][price_data][unit_amount]', String(unitAmount));
  body.set('line_items[0][price_data][product_data][name]', `BIZMATE AI — ${plan.name} (30 days)`);
  body.set(
    'line_items[0][price_data][product_data][description]',
    `${plan.monthlyCredits} AI marketing generations per month`,
  );

  const response = await fetch('https://api.stripe.com/v1/checkout/sessions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${secretKey}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: body.toString(),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    console.error('Stripe checkout creation failed:', response.status, errText.slice(0, 300));
    throw new Error('Unable to create Stripe checkout session. Please verify gateway credentials.');
  }

  const data = (await response.json()) as { id?: string; url?: string };
  if (!data.id || !data.url) {
    throw new Error('Unexpected response from Stripe checkout API.');
  }

  const now = new Date().toISOString();
  stmtInsertPayment.run(
    user.id,
    'stripe',
    planId,
    unitAmount,
    currency,
    'pending',
    data.id,
    `Stripe ${plan.name} checkout session`,
    now,
    now,
  );

  return {
    provider: 'stripe',
    checkoutUrl: data.url,
    sessionId: data.id,
  };
}

export function processRazorpayWebhook(
  rawBody: Buffer,
  signatureHeader: string | undefined,
  eventIdHeader: string | undefined,
): { httpStatus: number; body: Record<string, unknown> } {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET?.trim();
  if (!secret) {
    return { httpStatus: 503, body: { error: 'Razorpay webhook secret is not configured.' } };
  }
  if (!signatureHeader) {
    return { httpStatus: 400, body: { error: 'Missing webhook signature header.' } };
  }

  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  if (!timingSafeStringEqual(expected, signatureHeader.trim())) {
    return { httpStatus: 401, body: { error: 'Invalid webhook signature.' } };
  }

  let payload: {
    event?: string;
    payload?: {
      payment?: { entity?: { id?: string; order_id?: string; amount?: number; currency?: string; status?: string } };
      order?: { entity?: { id?: string; amount_paid?: number; currency?: string; status?: string } };
    };
  };
  try {
    payload = JSON.parse(rawBody.toString('utf8'));
  } catch {
    return { httpStatus: 400, body: { error: 'Malformed JSON payload.' } };
  }

  const eventType = String(payload.event ?? '');
  if (eventType !== 'payment.captured' && eventType !== 'order.paid') {
    return { httpStatus: 200, body: { received: true, ignored: true } };
  }

  const paymentEntity = payload.payload?.payment?.entity;
  const orderEntity = payload.payload?.order?.entity;
  const orderId = paymentEntity?.order_id || orderEntity?.id;
  const paymentId = paymentEntity?.id || orderEntity?.id || 'unknown';
  const amount =
    eventType === 'payment.captured'
      ? Number(paymentEntity?.amount ?? 0)
      : Number(orderEntity?.amount_paid ?? 0);
  const currency = String(paymentEntity?.currency || orderEntity?.currency || '');

  if (!orderId) {
    return { httpStatus: 200, body: { received: true, ignored: true } };
  }

  const eventId = eventIdHeader?.trim() || `rzp_${eventType}_${paymentId}`;
  const result = activateVerifiedPaymentTx.immediate({
    provider: 'razorpay',
    eventId,
    eventType,
    referenceId: orderId,
    paidAmount: amount,
    paidCurrency: currency,
    note: `Webhook verified (${eventType}: ${paymentId})`,
  });

  if (result.status === 'mismatch') {
    console.warn('Razorpay webhook amount mismatch for order:', orderId);
    return { httpStatus: 400, body: { error: result.reason } };
  }

  return { httpStatus: 200, body: { received: true, status: result.status } };
}

export function processStripeWebhook(
  rawBody: Buffer,
  signatureHeader: string | undefined,
): { httpStatus: number; body: Record<string, unknown> } {
  const secret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
  if (!secret) {
    return { httpStatus: 503, body: { error: 'Stripe webhook secret is not configured.' } };
  }
  if (!signatureHeader) {
    return { httpStatus: 400, body: { error: 'Missing Stripe-Signature header.' } };
  }

  const parts = signatureHeader.split(',').map((segment) => segment.trim());
  let timestampStr = '';
  const signatures: string[] = [];
  for (const part of parts) {
    const eqIndex = part.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = part.slice(0, eqIndex);
    const val = part.slice(eqIndex + 1);
    if (key === 't') timestampStr = val;
    if (key === 'v1') signatures.push(val);
  }

  const timestamp = Number(timestampStr);
  if (!Number.isFinite(timestamp) || signatures.length === 0) {
    return { httpStatus: 400, body: { error: 'Malformed Stripe-Signature header.' } };
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (Math.abs(nowSec - timestamp) > 300) {
    return { httpStatus: 400, body: { error: 'Webhook timestamp outside allowed tolerance.' } };
  }

  const signedPayload = `${timestampStr}.${rawBody.toString('utf8')}`;
  const expected = crypto.createHmac('sha256', secret).update(signedPayload, 'utf8').digest('hex');
  const valid = signatures.some((sig) => timingSafeStringEqual(expected, sig));
  if (!valid) {
    return { httpStatus: 401, body: { error: 'Invalid Stripe webhook signature.' } };
  }

  let event: {
    id?: string;
    type?: string;
    data?: {
      object?: {
        id?: string;
        payment_status?: string;
        amount_total?: number;
        currency?: string;
      };
    };
  };
  try {
    event = JSON.parse(rawBody.toString('utf8'));
  } catch {
    return { httpStatus: 400, body: { error: 'Malformed JSON payload.' } };
  }

  if (event.type !== 'checkout.session.completed' && event.type !== 'checkout.session.async_payment_succeeded') {
    return { httpStatus: 200, body: { received: true, ignored: true } };
  }

  const session = event.data?.object;
  if (!session?.id || session.payment_status !== 'paid') {
    return { httpStatus: 200, body: { received: true, ignored: true } };
  }

  const result = activateVerifiedPaymentTx.immediate({
    provider: 'stripe',
    eventId: String(event.id || `stripe_${session.id}`),
    eventType: event.type,
    referenceId: session.id,
    paidAmount: Number(session.amount_total ?? 0),
    paidCurrency: String(session.currency ?? '').toUpperCase(),
    note: `Webhook verified (${event.type})`,
  });

  if (result.status === 'mismatch') {
    console.warn('Stripe webhook amount mismatch for session:', session.id);
    return { httpStatus: 400, body: { error: result.reason } };
  }

  return { httpStatus: 200, body: { received: true, status: result.status } };
}

export const adminAssignPlanTx = db.transaction(
  (params: { targetUserId: number; plan: PlanId; adminEmail: string; note: string }) => {
    const now = new Date().toISOString();
    const isPaid = params.plan !== 'free';
    const periodEnd = isPaid ? addDaysIso(30) : null;
    stmtUpdateUserPlan.run(
      params.plan,
      'active',
      isPaid ? 'admin_grant' : null,
      periodEnd,
      now,
      params.targetUserId,
    );
    const refId = `admin_${params.targetUserId}_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    stmtInsertPayment.run(
      params.targetUserId,
      'admin_grant',
      params.plan,
      0,
      'INR',
      'admin_grant',
      refId,
      params.note || `Assigned ${PLAN_CONFIG[params.plan].name} by ${params.adminEmail}`,
      now,
      now,
    );
  },
);
