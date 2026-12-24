import { createClient } from 'npm:@supabase/supabase-js@2';
import { getPaymentProvider } from '../_shared/payments/index.ts';
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Client-Info, Apikey' };
const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
async function sha256Hex(s: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 200, headers: cors });
  try {
    const body = await req.json();
    const contentId = typeof body.content_id === 'string' ? body.content_id : '';
    if (!contentId) return new Response(JSON.stringify({ error: 'content_id is required' }), { status: 400, headers: cors });
    let buyerId: string | null = null;
    const authHeader = req.headers.get('Authorization');
    if (authHeader?.startsWith('Bearer ')) { const { data } = await admin.auth.getUser(authHeader.slice(7)); buyerId = data?.user?.id ?? null; }
    const { data: content } = await admin.from('content').select('id, creator_id, price, short_code, is_published').eq('id', contentId).eq('is_published', true).maybeSingle();
    if (!content || Number(content.price) <= 0) return new Response(JSON.stringify({ error: 'Pack not available' }), { status: 404, headers: cors });
    const claim = crypto.randomUUID() + crypto.randomUUID().replaceAll('-', '');
    const claimHash = await sha256Hex(claim);
    const rawSite = Deno.env.get('SITE_URL') || 'https://velourmedia.site';
    const siteUrl = rawSite.endsWith('/') ? rawSite.slice(0, -1) : rawSite;
    const route = content.short_code ? 'l/' + content.short_code : 'u/' + content.id;
    const provider = getPaymentProvider();
    const { url } = await provider.createCheckout({ contentId: content.id, shortCode: content.short_code, creatorId: content.creator_id, priceUsd: Number(content.price), buyerId, claimHash, successUrl: siteUrl + '/' + route + '?paid=1', cancelUrl: siteUrl + '/' + route });
    return new Response(JSON.stringify({ url, claim }), { status: 200, headers: { ...cors, 'Content-Type': 'application/json' } });
  } catch (err) {
    return new Response(JSON.stringify({ error: err instanceof Error ? err.message : 'Checkout error' }), { status: 500, headers: { ...cors, 'Content-Type': 'application/json' } });
  }
});