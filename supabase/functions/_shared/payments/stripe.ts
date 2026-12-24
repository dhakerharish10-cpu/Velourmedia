import type { CheckoutInput, PaymentProvider, WebhookResult } from './types.ts';
function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
async function verifyStripeSignature(rawBody: string, sigHeader: string, secret: string): Promise<boolean> {
  const parts = Object.fromEntries(sigHeader.split(',').map((p) => p.split('=') as [string, string]));
  const timestamp = parts['t']; const v1 = parts['v1'];
  if (!timestamp || !v1) return false;
  if (Math.abs(Date.now() / 1000 - Number(timestamp)) > 300) return false;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(timestamp + '.' + rawBody));
  const expected = [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
  return timingSafeEqual(expected, v1);
}
export const stripeProvider: PaymentProvider = {
  name: 'stripe',
  async createCheckout(input: CheckoutInput): Promise<{ url: string }> {
    const secretKey = Deno.env.get('STRIPE_SECRET_KEY');
    if (!secretKey) throw new Error('STRIPE_SECRET_KEY is not configured.');
    const safePackCode = (input.shortCode || input.contentId.slice(0, 8)).toUpperCase();
    const amountCents = Math.round(input.priceUsd * 100);
    const params = new URLSearchParams({
      mode: 'payment',
      success_url: input.successUrl,
      cancel_url: input.cancelUrl,
      'line_items[0][quantity]': '1',
      'line_items[0][price_data][currency]': 'usd',
      'line_items[0][price_data][unit_amount]': String(amountCents),
      'line_items[0][price_data][product_data][name]': 'Velour Digital Pack #' + safePackCode,
      'line_items[0][price_data][product_data][description]': 'Instant online access - Licensed SFW digital media pack',
      'metadata[content_id]': input.contentId,
      'metadata[creator_id]': input.creatorId,
      'metadata[buyer_id]': input.buyerId ?? '',
      'metadata[claim_hash]': input.claimHash,
      'metadata[price]': String(input.priceUsd),
      'payment_intent_data[metadata][content_id]': input.contentId,
      'payment_intent_data[metadata][pack_code]': safePackCode,
    });
    const res = await fetch('https://api.stripe.com/v1/checkout/sessions', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + secretKey, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: params.toString(),
    });
    const data = await res.json();
    if (!res.ok || !data?.url) throw new Error(data?.error?.message || 'Stripe checkout creation failed.');
    return { url: data.url };
  },
  async verifyAndParseWebhook(req: Request): Promise<WebhookResult> {
    const secret = Deno.env.get('STRIPE_WEBHOOK_SECRET');
    if (!secret) throw new Error('STRIPE_WEBHOOK_SECRET is not configured.');
    const sigHeader = req.headers.get('stripe-signature') ?? '';
    const rawBody = await req.text();
    if (!(await verifyStripeSignature(rawBody, sigHeader, secret))) throw new Error('Invalid Stripe webhook signature.');
    const event = JSON.parse(rawBody);
    const type = String(event?.type ?? '');
    const obj = event?.data?.object ?? {};
    if (type === 'checkout.session.completed' && obj.payment_status === 'paid') {
      return { eventType: 'payment_succeeded', provider: 'stripe', paymentId: typeof obj.payment_intent === 'string' ? obj.payment_intent : obj.id, amountUsd: typeof obj.amount_total === 'number' ? obj.amount_total / 100 : undefined, buyerEmail: obj.customer_details?.email ?? obj.customer_email ?? null, metadata: obj.metadata ?? {}, rawEventType: type };
    }
    if (type === 'charge.refunded') return { eventType: 'refunded', provider: 'stripe', paymentId: obj.payment_intent ?? null, rawEventType: type };
    if (type === 'charge.dispute.created') return { eventType: 'disputed', provider: 'stripe', paymentId: obj.payment_intent ?? null, rawEventType: type };
    return { eventType: 'ignored', provider: 'stripe', paymentId: null, rawEventType: type };
  },
};