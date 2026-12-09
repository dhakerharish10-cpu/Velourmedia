import { useEffect, useState } from 'react';
import { verifyAccessToken, type VerifyTokenResponse } from '../lib/access-links';
import { Navbar } from '../components/Navbar';
import { AuthModal } from '../components/AuthModal';
import { VerifiedBadge } from '../components/verifiedbadge/VerifiedBadge';
import {
  ArrowLeft, Lock, AlertCircle, Loader2, Clock,
  ChevronLeft, ChevronRight, Receipt,
} from 'lucide-react';

interface AccessPageProps {
  token?: string;
  code?: string;
  id?: string;
  onNavigate: (path: string) => void;
}

export function AccessPage({ token, code, id, onNavigate }: AccessPageProps) {
  const accessToken = token || code || id || window.location.pathname.split('/').pop() || '';
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [data, setData] = useState<VerifyTokenResponse | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [errorMsg, setErrorMsg] = useState('Invalid or expired access link.');
  const [expiredContentId, setExpiredContentId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      if (!accessToken) {
        setStatus('error');
        return;
      }
      setStatus('loading');
      try {
        const res = await verifyAccessToken(accessToken);
        if (!active) return;
        setData(res);
        setActiveIndex(0);
        setStatus('ready');
      } catch (err) {
        if (!active) return;
        const e = err as Error & { expired?: boolean; contentId?: string | null };
        setErrorMsg(e.message || 'This access link is invalid or has expired.');
        setExpiredContentId(e.contentId ?? null);
        setStatus('error');
      }
    })();
    return () => {
      active = false;
    };
  }, [accessToken]);

  const mediaList = data
    ? data.media_items.length > 0
      ? data.media_items.map((m) => ({ url: m.media_url, type: m.media_type }))
      : [{ url: data.content.media_url, type: data.content.media_type }]
    : [];

  const goPrev = () => setActiveIndex((i) => (i === 0 ? mediaList.length - 1 : i - 1));
  const goNext = () => setActiveIndex((i) => (i === mediaList.length - 1 ? 0 : i + 1));

  return (
    <div className="min-h-screen bg-white dark:bg-zinc-950">
      <Navbar onNavigate={onNavigate} />
      <AuthModal onNavigate={onNavigate} />

      <div className="max-w-2xl mx-auto px-4 sm:px-6 py-6">
        <button
          onClick={() => onNavigate('')}
          className="inline-flex items-center gap-1.5 text-sm text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white mb-6"
        >
          <ArrowLeft size={16} /> Back to Discover
        </button>

        {status === 'loading' ? (
          <div className="py-20 text-center text-slate-500 dark:text-zinc-400">
            <Loader2 size={30} className="mx-auto mb-3 animate-spin text-indigo-500" />
            <p className="text-sm">Verifying your access link...</p>
          </div>
        ) : status === 'ready' && data ? (
          <div className="space-y-4">
            <div className="rounded-xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/25 px-4 py-3 flex items-center justify-between gap-2 text-xs text-emerald-700 dark:text-emerald-300">
              <span className="inline-flex items-center gap-1.5 font-medium">
                <Lock size={13} /> Private Access Unlocked
              </span>
              <span className="inline-flex items-center gap-1 font-mono">
                <Clock size={12} />
                {data.remaining.days}d {data.remaining.hours}h {data.remaining.minutes}m left
              </span>
            </div>

            <div
              className="relative rounded-2xl overflow-hidden bg-slate-900 border border-slate-200 dark:border-zinc-800 shadow-lg select-none"
              onContextMenu={(e) => e.preventDefault()}
              onDragStart={(e) => e.preventDefault()}
            >
              {mediaList[activeIndex]?.type === 'image' ? (
                <img
                  src={mediaList[activeIndex].url}
                  alt={data.content.title}
                  className="w-full max-h-[600px] object-contain pointer-events-none"
                  draggable={false}
                />
              ) : (
                <video
                  src={mediaList[activeIndex]?.url}
                  controls
                  controlsList="nodownload noremoteplayback noplaybackrate"
                  className="w-full max-h-[600px]"
                />
              )}

              {mediaList.length > 1 && (
                <>
                  <button
                    onClick={goPrev}
                    className="absolute left-2 top-1/2 -translate-y-1/2 p-2 rounded-full bg-black/60 text-white hover:bg-black/80"
                  >
                    <ChevronLeft size={20} />
                  </button>
                  <button
                    onClick={goNext}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-2 rounded-full bg-black/60 text-white hover:bg-black/80"
                  >
                    <ChevronRight size={20} />
                  </button>
                  <div className="absolute top-3 right-3 px-2.5 py-1 rounded-lg bg-black/60 text-xs text-white">
                    {activeIndex + 1} / {mediaList.length}
                  </div>
                </>
              )}
            </div>

            <div className="rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 p-5 shadow-sm">
              <h1 className="text-xl font-bold text-slate-900 dark:text-white">{data.content.title}</h1>
              {data.content.creator && (
                <button
                  onClick={() => onNavigate(`c/${data.content.creator!.username}`)}
                  className="inline-flex items-center gap-1 text-sm text-indigo-600 dark:text-indigo-400 hover:underline mt-1"
                >
                  <span>by {data.content.creator.display_name || data.content.creator.username}</span>
                  <VerifiedBadge size={14} />
                </button>
              )}
              {data.content.description && (
                <p className="text-sm text-slate-600 dark:text-zinc-300 mt-3 leading-relaxed">
                  {data.content.description}
                </p>
              )}
            </div>

            {data.receipt && (
              <div className="rounded-2xl bg-slate-50 dark:bg-zinc-900/60 border border-slate-200 dark:border-zinc-800 p-4 text-xs text-slate-500 dark:text-zinc-400 space-y-1">
                <div className="flex items-center gap-1.5 font-semibold text-slate-700 dark:text-zinc-200 mb-1">
                  <Receipt size={13} /> Purchase Receipt
                </div>
                <p>Paid: <span className="font-semibold text-slate-900 dark:text-white">${Number(data.receipt.amount_paid || 0).toFixed(2)}</span></p>
                {data.receipt.buyer_email && <p>Email: {data.receipt.buyer_email}</p>}
                {data.receipt.order_id && <p className="font-mono">Order: {data.receipt.order_id}</p>}
              </div>
            )}
          </div>
        ) : (
          <div className="rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 p-6 text-center shadow-sm">
            <AlertCircle size={36} className="mx-auto text-rose-500 mb-3" />
            <h1 className="text-xl font-bold text-slate-900 dark:text-white mb-2">Access Unavailable</h1>
            <p className="text-sm text-slate-500 dark:text-zinc-400 mb-6">{errorMsg}</p>
            <div className="flex items-center justify-center gap-3">
              {expiredContentId && (
                <button
                  onClick={() => onNavigate(`u/${expiredContentId}`)}
                  className="px-5 py-2.5 rounded-xl bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-500"
                >
                  View Post
                </button>
              )}
              <button
                onClick={() => onNavigate('')}
                className="px-5 py-2.5 rounded-xl bg-slate-100 dark:bg-zinc-800 text-slate-700 dark:text-zinc-200 text-sm font-semibold hover:bg-slate-200 dark:hover:bg-zinc-700"
              >
                Go to Home
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default AccessPage;
