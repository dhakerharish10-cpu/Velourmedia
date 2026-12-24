import { createClient } from 'npm:@supabase/supabase-js@2';
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Client-Info, Apikey' };
const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
async function sha256Hex(s: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
async function signUrl(path: string): Promise<string> {
  if (path.startsWith('http://') || path.startsWith('https://')) return path;
  const { data } = await admin.storage.from('paid-media').createSignedUrl(path, 3600);
  return data?.signedUrl || path;
}
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 200, headers: cors });
  try {
    const body = await req.json();
    const contentId = typeof body.content_id === 'string' ? body.content_id : '';
    const claim = typeof body.claim === 'string' ? body.claim.trim() : '';
    if (!contentId) return new Response(JSON.stringify({ error: 'content_id required' }), { status: 400, headers: cors });
    let buyerId: string | null = null;
    const authHeader = req.headers.get('Authorization');
    if (authHeader?.startsWith('Bearer ')) { const { data } = await admin.auth.getUser(authHeader.slice(7)); buyerId = data?.user?.id ?? null; }
    let purchase: any = null;
    if (buyerId) {
      const { data } = await admin.from('purchases').select('id, buyer_id, buyer_email').eq('content_id', contentId).eq('buyer_id', buyerId).eq('status', 'active').limit(1).maybeSingle();
      purchase = data;
    }
    if (!purchase && claim) {
      const claimHash = await sha256Hex(claim);
      const { data } = await admin.from('purchases').select('id, buyer_id, buyer_email').eq('content_id', contentId).eq('claim_hash', claimHash).eq('status', 'active').limit(1).maybeSingle();
      purchase = data;
    }
    if (!purchase) return new Response(JSON.stringify({ error: 'Access denied' }), { status: 403, headers: cors });
    const clientIp = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || req.headers.get('x-real-ip')?.trim() || 'unknown';
    const userAgent = req.headers.get('user-agent') || 'unknown';
    try { await admin.from('delivery_logs').insert({ purchase_id: purchase.id, content_id: contentId, buyer_id: purchase.buyer_id ?? null, buyer_email: purchase.buyer_email ?? null, ip_address: clientIp, user_agent: userAgent }); } catch {}
    const { data: content } = await admin.from('content').select('media_url, media_type, media_count').eq('id', contentId).maybeSingle();
    if (!content) return new Response(JSON.stringify({ error: 'Not found' }), { status: 404, headers: cors });
    let items: { url: string; type: string }[] = [];
    if (content.media_count > 1) {
      const { data: extra } = await admin.from('content_media').select('media_url, media_type').eq('content_id', contentId).order('display_order', { ascending: true });
      if (extra?.length) items = await Promise.all(extra.map(async (m: any) => ({ url: await signUrl(m.media_url), type: m.media_type })));
    }
    if (!items.length) items = [{ url: await signUrl(content.media_url), type: content.media_type }];
    return new Response(JSON.stringify({ media: items }), { status: 200, headers: { ...cors, 'Content-Type': 'application/json' } });
  } catch (err) {
    return new Response(JSON.stringify({ error: err instanceof Error ? err.message : 'Error' }), { status: 500, headers: { ...cors, 'Content-Type': 'application/json' } });
  }
});