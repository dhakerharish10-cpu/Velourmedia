import { createClient } from 'npm:@supabase/supabase-js@2';
import { getPaymentProvider } from '../_shared/payments/index.ts';
const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });
  try {
    const provider = getPaymentProvider();
    const result = await provider.verifyAndParseWebhook(req);
    if (result.eventType === 'refunded' || result.eventType === 'disputed') {
      if (result.paymentId) await admin.from('purchases').update({ status: result.eventType, status_changed_at: new Date().toISOString() }).eq('payment_id', result.paymentId);
      await admin.from('webhook_events').insert({ provider: result.provider, event_type: result.rawEventType, payment_id: result.paymentId, status: 'needs_review' });
      return new Response('ok');
    }
    if (result.eventType !== 'payment_succeeded' || !result.paymentId || !result.metadata?.content_id) return new Response('ignored');
    const contentId = result.metadata.content_id;
    const creatorId = result.metadata.creator_id || null;
    const buyerId = result.metadata.buyer_id || null;
    const claimHash = result.metadata.claim_hash || null;
    const amountPaid = result.amountUsd ?? Number(result.metadata.price ?? 0);
    const { data: settings } = await admin.from('platform_settings').select('platform_fee_percent').eq('id', 1).maybeSingle();
    const feePct = Number(settings?.platform_fee_percent ?? 30);
    const platformFee = Math.round(amountPaid * (feePct / 100) * 100) / 100;
    const netToCreator = Math.round((amountPaid - platformFee) * 100) / 100;
    await admin.from('purchases').upsert({ buyer_id: buyerId || null, content_id: contentId, payment_id: result.paymentId, payment_provider: result.provider, amount_paid: amountPaid, platform_fee: platformFee, net_to_creator: netToCreator, buyer_email: result.buyerEmail ?? null, claim_hash: claimHash || null, status: 'active' }, { onConflict: 'payment_id', ignoreDuplicates: true });
    if (creatorId) await admin.from('transactions').insert({ payment_id: result.paymentId, order_id: result.paymentId, creator_id: creatorId, content_id: contentId, buyer_id: buyerId || null, event_type: 'payment.succeeded', checkout_type: 'content', amount: amountPaid, currency: 'usd', status: 'succeeded', creator_earnings: netToCreator, platform_earnings: platformFee });
    await admin.from('webhook_events').insert({ provider: result.provider, event_type: result.rawEventType, payment_id: result.paymentId, status: 'recorded' });
    return new Response('ok');
  } catch (err) {
    console.error('[payment-webhook] error:', err);
    return new Response('webhook error', { status: 400 });
  }
});