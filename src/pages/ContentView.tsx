
import { useState, useEffect, useCallback, useRef } from 'react';
import { useStore } from '../lib/store';
import { supabase } from '../lib/supabase';
import { Navbar } from '../components/Navbar';
import { AuthModal } from '../components/AuthModal';
import { BuyerChatWidget } from '../components/BuyerChatWidget';
import { VerifiedBadge } from '../components/verifiedbadge/VerifiedBadge';
import type { Content, ContentMedia, Profile } from '../lib/types';
import {
  ArrowLeft,
  Lock,
  Check,
  Loader2,
  ImageIcon,
  Video,
  ChevronLeft,
  ChevronRight,
  Shield,
  Zap,
  Info,
  Sparkles,
} from 'lucide-react';

const SWIPE_THRESHOLD = 40;

interface BundleSettings {
  bundle_discount_enabled: boolean;
  bundle_min_packs: number;
  bundle_discount_percent: number;
}

function maskEmail(email: string): string {
  const [local, domain] = email.split('@');
  if (!domain || local.length <= 2) return email;
  return `${local[0]}***${local[local.length - 1]}@${domain}`;
}

interface ContentViewProps {
  contentId: string;
  onNavigate: (path: string) => void;
}

export function ContentView({ contentId, onNavigate }: ContentViewProps) {
  const { user, isUnlocked, refreshPurchases, addToast } = useStore();
  const [content, setContent] = useState<Content | null>(null);
  const [creator, setCreator] = useState<Profile | null>(null);
  const [isTrendingCreator, setIsTrendingCreator] = useState(true);
  const [mediaItems, setMediaItems] = useState<ContentMedia[]>([]);
  const [morePacks, setMorePacks] = useState<Content[]>([]);
  const [bundleSettings, setBundleSettings] = useState<BundleSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeIndex, setActiveIndex] = useState(0);
  const [justPurchased, setJustPurchased] = useState(false);
  const [isRedirecting, setIsRedirecting] = useState(false);
  const [unlockedMedia, setUnlockedMedia] = useState<{ url: string; type: 'image' | 'video' }[] | null>(null);
  const [checkingAccess, setCheckingAccess] = useState(false);

  const currentContentIdRef = useRef(contentId);
  currentContentIdRef.current = contentId;

  useEffect(() => {
    setUnlockedMedia(null);
    setCreator(null);
    setIsTrendingCreator(true);
    setMediaItems([]);
    setMorePacks([]);
    setBundleSettings(null);
    setActiveIndex(0);
    setJustPurchased(false);
    setCheckingAccess(false);
  }, [contentId]);

  const isOwned = isUnlocked(contentId);
  const isFree = content ? Number(content.price) <= 0 : false;
  const hasAccess = isFree || !!unlockedMedia;

  const returnedFromCheckout =
    typeof window !== 'undefined' && window.location.href.includes('paid=1');

  const fetchMedia = useCallback(async (id: string) => {
    const { data } = await supabase
      .from('content_media')
      .select('*')
      .eq('content_id', id)
      .order('display_order', { ascending: true });
    return data || [];
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      setLoading(true);

      const { data: contentData, error: contentError } = await supabase
        .from('content')
        .select('*')
        .eq('id', contentId)
        .maybeSingle();

      if (!active) return;

      if (contentError || !contentData) {
        console.error('Error loading product:', contentError);
        setContent(null);
        setLoading(false);
        return;
      }

      setContent(contentData);

      supabase.rpc('increment_content_views', { p_content_id: contentId }).then(({ error }) => {
        if (error) {
          supabase
            .from('content')
            .update({ views_count: (contentData.views_count || 0) + 1 })
            .eq('id', contentId)
            .then(() => {});
        }
      });

      const tasks: Promise<void>[] = [];

      tasks.push(
        (async () => {
          const [trendingListRes, trendingCreatorRes, profileRes, bundleRes, moreRes] = await Promise.all([
            supabase.rpc('get_trending_public_content'),
            contentData.creator_id
              ? supabase.rpc('is_trending_creator', { p_creator_id: contentData.creator_id })
              : Promise.resolve({ data: true, error: null }),
            contentData.creator_id
              ? supabase
                  .from('public_profiles')
                  .select('*')
                  .eq('id', contentData.creator_id)
                  .maybeSingle()
              : Promise.resolve({ data: null, error: null }),
            contentData.creator_id
              ? supabase.rpc('get_creator_bundle_settings', { p_creator_id: contentData.creator_id })
              : Promise.resolve({ data: null, error: null }),
            contentData.creator_id
              ? supabase
                  .from('content')
                  .select('*')
                  .eq('creator_id', contentData.creator_id)
                  .eq('is_published', true)
                  .neq('id', contentData.id)
                  .gt('price', 0)
                  .order('created_at', { ascending: false })
                  .limit(4)
              : Promise.resolve({ data: [], error: null }),
          ]);

          if (!active) return;

          if (trendingCreatorRes.error) {
            console.error('is_trending_creator check failed:', trendingCreatorRes.error.message);
          }

          const inTrendingList = trendingListRes.error
            ? true
            : Array.isArray(trendingListRes.data) &&
              trendingListRes.data.some((item: { id?: string }) => item.id === contentData.id);

          const isWhitelistedCreator = trendingCreatorRes.error
            ? true
            : Boolean(trendingCreatorRes.data);

          const isBrandPost = inTrendingList || isWhitelistedCreator;
          setIsTrendingCreator(isBrandPost);
          setCreator(isBrandPost ? null : ((profileRes.data as unknown as Profile) ?? null));

          if (!isBrandPost) {
            const bRow = Array.isArray(bundleRes.data) ? bundleRes.data[0] : bundleRes.data;
            if (bRow && bRow.bundle_discount_enabled) {
              setBundleSettings({
                bundle_discount_enabled: true,
                bundle_min_packs: Number(bRow.bundle_min_packs ?? 2),
                bundle_discount_percent: Number(bRow.bundle_discount_percent ?? 20),
              });
            }
            setMorePacks(((moreRes.data as unknown as Content[]) ?? []).filter((p) => p.id !== contentData.id));
          }
        })()
      );

      if (contentData.media_count > 1) {
        tasks.push(
          (async () => {
            const extraMedia = await fetchMedia(contentId);
            if (active) setMediaItems(extraMedia);
          })()
        );
      }

      await Promise.all(tasks);

      if (active) setLoading(false);
    })();

    return () => {
      active = false;
    };
  }, [contentId, fetchMedia, user]);

  useEffect(() => {
    if (user) {
      refreshPurchases();
    }
  }, [user, refreshPurchases]);

  const loadUnlockedMedia = useCallback(async (): Promise<boolean> => {
    let claim = '';
    try {
      claim = localStorage.getItem(`claim:${contentId}`) ?? '';
    } catch {
      /* storage unavailable */
    }
    if (!user && !claim) return false;
    setCheckingAccess(true);
    try {
      const { data, error } = await supabase.functions.invoke('get-media', {
        body: { content_id: contentId, claim },
      });
      if (currentContentIdRef.current !== contentId) return false;
      if (error || !data?.media?.length) return false;
      setUnlockedMedia(data.media as { url: string; type: 'image' | 'video' }[]);
      return true;
    } finally {
      if (currentContentIdRef.current === contentId) setCheckingAccess(false);
    }
  }, [contentId, user]);

  const isPaidPost = !!content && Number(content.price) > 0;

  useEffect(() => {
    if (!content || !isPaidPost || unlockedMedia) return;
    loadUnlockedMedia();
  }, [content, isPaidPost, unlockedMedia, user, isOwned, loadUnlockedMedia]);

  useEffect(() => {
    if (!content || !returnedFromCheckout || unlockedMedia) return;
    let tries = 0;
    const timer = setInterval(async () => {
      tries += 1;
      if (user) await refreshPurchases();
      const ok = await loadUnlockedMedia();
      if (ok || tries >= 20) clearInterval(timer);
    }, 2000);
    return () => clearInterval(timer);
  }, [content, returnedFromCheckout, unlockedMedia, user, refreshPurchases, loadUnlockedMedia]);

  useEffect(() => {
    if ((isOwned || unlockedMedia) && returnedFromCheckout) setJustPurchased(true);
  }, [isOwned, unlockedMedia, returnedFromCheckout]);

  useEffect(() => {
    if (!unlockedMedia || !isPaidPost) return;
    const t = setInterval(() => {
      loadUnlockedMedia();
    }, 25 * 60 * 1000);
    return () => clearInterval(t);
  }, [unlockedMedia, isPaidPost, loadUnlockedMedia]);

  useEffect(() => {
    const onShow = (e: PageTransitionEvent) => {
      if (e.persisted) setIsRedirecting(false);
    };
    window.addEventListener('pageshow', onShow);
    return () => window.removeEventListener('pageshow', onShow);
  }, []);

  const allMedia =
    mediaItems.length > 0
      ? mediaItems.map((m) => ({ url: m.media_url, type: m.media_type }))
      : content
      ? [{ url: content.media_url, type: content.media_type }]
      : [];

  const shownMedia = unlockedMedia ?? (isPaidPost ? [] : allMedia);
  const previewMedia: { url: string; type: 'image' | 'video' }[] = isPaidPost
    ? (() => {
        const perFile = mediaItems
          .map((m) => (m as ContentMedia & { preview_url?: string | null }).preview_url)
          .filter((u): u is string => !!u)
          .map((u) => ({ url: u, type: 'image' as const }));
        if (perFile.length > 0) return perFile;
        return content?.thumbnail_url ? [{ url: content.thumbnail_url, type: 'image' as const }] : [];
      })()
    : allMedia;
  const navLength = hasAccess ? shownMedia.length : previewMedia.length;

  useEffect(() => {
    shownMedia.forEach((item) => {
      if (item.type === 'image' && item.url) {
        const img = new Image();
        img.src = item.url;
      }
    });
  }, [shownMedia]);

  const goPrev = () => {
    if (navLength <= 1) return;
    setActiveIndex((i) => (i === 0 ? navLength - 1 : i - 1));
  };
  const goNext = () => {
    if (navLength <= 1) return;
    setActiveIndex((i) => (i === navLength - 1 ? 0 : i + 1));
  };

  const touchStartX = useRef<number | null>(null);
  const touchEndX = useRef<number | null>(null);

  const onTouchStart = (e: React.TouchEvent) => {
    touchEndX.current = null;
    touchStartX.current = e.targetTouches[0].clientX;
  };
  const onTouchMove = (e: React.TouchEvent) => {
    touchEndX.current = e.targetTouches[0].clientX;
  };
  const onTouchEnd = () => {
    if (touchStartX.current === null || touchEndX.current === null || navLength <= 1) return;
    const dx = touchEndX.current - touchStartX.current;
    if (Math.abs(dx) > SWIPE_THRESHOLD) {
      if (dx < 0) goNext();
      else goPrev();
    }
    touchStartX.current = null;
    touchEndX.current = null;
  };

  const onPayToUnlock = async () => {
    if (!content || isRedirecting) return;
    setIsRedirecting(true);
    try {
      const { data, error } = await supabase.functions.invoke('create-checkout', {
        body: { content_id: content.id },
      });
      if (error || !data?.url) {
        let reason = '';
        try {
          const body = await (error as any)?.context?.json?.();
          reason = body?.detail || body?.error || '';
        } catch {
          /* ignore */
        }
        throw new Error(reason || 'Unable to start checkout. Please try again.');
      }
      if (data.claim) {
        try {
          localStorage.setItem(`claim:${content.id}`, data.claim);
        } catch {
          /* storage unavailable */
        }
      }
      window.location.href = data.url;
    } catch (err) {
      console.error(err);
      setIsRedirecting(false);
      addToast(
        err instanceof Error ? err.message : 'Unable to start checkout. Please try again.',
        'error'
      );
    }
  };

  const priceDisplay = content ? Number(content.price).toFixed(2) : '0.00';

  const blurPx = ((content?.blur_percent ?? 60) / 100) * 24;
  const blurStyle = { filter: `blur(${blurPx}px)` };
  const thumbBlurPx = blurPx * 0.4;
  const thumbBlurStyle = { filter: `blur(${thumbBlurPx}px)` };

  const showBrandAttribution = isTrendingCreator || !creator;
  const creatorDisplayName = creator?.display_name || creator?.username || '';
  const canOpenProfile = !showBrandAttribution && !!creator?.username;
  const openCreatorProfile = () => {
    if (canOpenProfile && creator?.username) {
      onNavigate(`c/${encodeURIComponent(creator.username)}`);
    }
  };

  const upsellPacks = morePacks.filter((p) => !isUnlocked(p.id));

  return (
    <div className="min-h-screen flex flex-col bg-[#0B0B0F]">
      <Navbar onNavigate={onNavigate} />
      <AuthModal onNavigate={onNavigate} />

      <main className="flex-1 w-full max-w-2xl mx-auto px-4 sm:px-6 py-6">
        <button
          onClick={() => onNavigate('')}
          className="flex items-center gap-1.5 text-sm text-zinc-400 hover:text-white transition-colors mb-6"
        >
          <ArrowLeft size={16} />
          Back to Catalog
        </button>

        {loading || (checkingAccess && isPaidPost && !unlockedMedia) ? (
          <div className="py-20 text-center">
            <Loader2 size={28} className="animate-spin text-indigo-500 mx-auto" />
            <p className="text-sm text-zinc-500 mt-3">Loading product...</p>
          </div>
        ) : !content ? (
          <div className="py-20 text-center space-y-4">
            <p className="text-zinc-400">Digital pack not found.</p>
            <button
              onClick={() => onNavigate('')}
              className="px-5 py-2.5 rounded-xl bg-indigo-600 text-white font-semibold text-sm hover:bg-indigo-500 transition-colors"
            >
              Back to Store
            </button>
          </div>
        ) : hasAccess ? (
          <div className="space-y-4">
            {justPurchased && (
              <div className="rounded-2xl bg-emerald-500/10 border border-emerald-500/30 p-4 flex items-center gap-3 animate-fade-in">
                <div className="w-10 h-10 rounded-full bg-emerald-500 flex items-center justify-center shrink-0">
                  <Check size={20} className="text-white" />
                </div>
                <div>
                  <p className="text-sm font-bold text-emerald-300">Payment Confirmed — Instant Access Granted</p>
                  <p className="text-xs text-emerald-400">Your digital pack from Velour Media LLC is ready below.</p>
                </div>
              </div>
            )}

            <div
              className="relative rounded-2xl overflow-hidden bg-slate-900 border border-zinc-800 shadow-lg select-none touch-pan-y"
              onContextMenu={(e) => e.preventDefault()}
              onDragStart={(e) => e.preventDefault()}
              onTouchStart={onTouchStart}
              onTouchMove={onTouchMove}
              onTouchEnd={onTouchEnd}
              style={{ WebkitUserSelect: 'none', WebkitTouchCallout: 'none' }}
            >
              <div className="w-full min-h-[320px] flex items-center justify-center bg-slate-950">
                {shownMedia.length === 0 ? (
                  <div className="flex items-center justify-center py-24">
                    <Loader2 size={28} className="animate-spin text-indigo-400" />
                  </div>
                ) : shownMedia[activeIndex]?.type === 'image' ? (
                  <img
                    key={shownMedia[activeIndex]?.url}
                    src={shownMedia[activeIndex]?.url}
                    alt={content.title}
                    className="w-full max-h-[600px] object-contain pointer-events-none transition-opacity duration-200"
                    draggable={false}
                    onContextMenu={(e) => e.preventDefault()}
                    onDragStart={(e) => e.preventDefault()}
                  />
                ) : (
                  <video
                    key={shownMedia[activeIndex]?.url}
                    src={shownMedia[activeIndex]?.url}
                    controls
                    controlsList="nodownload noremoteplayback noplaybackrate"
                    className="w-full max-h-[600px]"
                    onContextMenu={(e) => e.preventDefault()}
                    onDragStart={(e) => e.preventDefault()}
                  />
                )}
              </div>

              {shownMedia.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={goPrev}
                    aria-label="Previous media"
                    className="absolute left-3 top-1/2 -translate-y-1/2 z-20 p-2.5 rounded-full bg-black/65 text-white hover:bg-black/85 active:scale-95 transition-all"
                  >
                    <ChevronLeft size={22} />
                  </button>
                  <button
                    type="button"
                    onClick={goNext}
                    aria-label="Next media"
                    className="absolute right-3 top-1/2 -translate-y-1/2 z-20 p-2.5 rounded-full bg-black/65 text-white hover:bg-black/85 active:scale-95 transition-all"
                  >
                    <ChevronRight size={22} />
                  </button>
                  <div className="absolute top-3 right-3 z-20 flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-black/65 text-xs font-medium text-white pointer-events-none">
                    {activeIndex + 1} / {shownMedia.length}
                  </div>
                  <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-black/60">
                    {shownMedia.map((_, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setActiveIndex(idx)}
                        aria-label={`Go to slide ${idx + 1}`}
                        className={`h-2 rounded-full transition-all ${
                          idx === activeIndex
                            ? 'w-5 bg-white'
                            : 'w-2 bg-white/45 hover:bg-white/75'
                        }`}
                      />
                    ))}
                  </div>
                </>
              )}

              <div className="absolute top-3 left-3 z-20 flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-black/60 text-xs text-white pointer-events-none">
                <Lock size={10} />
                <span className="font-medium">Licensed Digital Asset</span>
              </div>

              {user?.email && (
                <>
                  <div className="absolute inset-0 pointer-events-none overflow-hidden">
                    <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rotate-[-20deg] text-white/10 text-2xl font-bold whitespace-nowrap select-none">
                      {maskEmail(user.email)}
                    </div>
                    <div className="absolute top-[20%] left-[10%] rotate-[-20deg] text-white/[0.07] text-lg font-semibold whitespace-nowrap select-none">
                      {maskEmail(user.email)}
                    </div>
                    <div className="absolute bottom-[20%] right-[10%] rotate-[-20deg] text-white/[0.07] text-lg font-semibold whitespace-nowrap select-none">
                      {maskEmail(user.email)}
                    </div>
                  </div>
                  <div className="absolute bottom-3 right-3 px-2 py-1 rounded-md bg-black/40 text-[10px] text-white/50 font-mono pointer-events-none">
                    {maskEmail(user.email)}
                  </div>
                </>
              )}
            </div>

            <div className="rounded-2xl bg-zinc-900 border border-zinc-800 p-5 shadow-sm">
              <div className="flex items-center gap-2 text-xs text-zinc-400 mb-2">
                {content.media_type === 'image' ? <ImageIcon size={12} /> : <Video size={12} />}
                <span className="capitalize">{content.media_type}</span>
                {content.media_count > 1 && (
                  <span className="flex items-center gap-1">
                    <ImageIcon size={10} /> {content.media_count} files
                  </span>
                )}
              </div>
              <h1 className="text-xl font-bold text-white">{content.title}</h1>
              {showBrandAttribution ? (
                <div className="inline-flex items-center gap-1.5 text-sm text-indigo-400 mt-1">
                  <span>VELOURMEDIA</span>
                  <VerifiedBadge size={14} />
                </div>
              ) : canOpenProfile ? (
                <button
                  type="button"
                  onClick={openCreatorProfile}
                  className="inline-flex items-center gap-1.5 text-sm text-indigo-400 hover:text-indigo-300 transition-colors mt-1"
                >
                  <span>{creatorDisplayName}</span>
                  <VerifiedBadge size={14} />
                </button>
              ) : (
                <div className="inline-flex items-center gap-1.5 text-sm text-indigo-400 mt-1">
                  <span>{creatorDisplayName}</span>
                  <VerifiedBadge size={14} />
                </div>
              )}
              {content.description && (
                <p className="text-sm text-zinc-300 mt-3 leading-relaxed">{content.description}</p>
              )}

              <div className="flex items-center gap-3 mt-4 pt-4 border-t border-zinc-800">
                <div className="flex items-center gap-2 text-emerald-500">
                  <Check size={18} />
                  <span className="text-sm font-medium">Access Active · Personal SFW License</span>
                </div>
              </div>
            </div>

            {!showBrandAttribution && upsellPacks.length > 0 && (
              <div className="rounded-2xl bg-[#131318] border border-zinc-800 p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-bold text-white">More from {creatorDisplayName}</h2>
                    {bundleSettings?.bundle_discount_enabled && (
                      <p className="text-xs text-indigo-400 mt-0.5">
                        Bundle {bundleSettings.bundle_min_packs}+ packs on their profile for {bundleSettings.bundle_discount_percent}% OFF
                      </p>
                    )}
                  </div>
                  {canOpenProfile && (
                    <button
                      type="button"
                      onClick={openCreatorProfile}
                      className="text-xs font-semibold text-indigo-400 hover:text-indigo-300 shrink-0"
                    >
                      View all
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  {upsellPacks.map((pack) => (
                    <button
                      key={pack.id}
                      type="button"
                      onClick={() => onNavigate(`u/${pack.id}`)}
                      className="group text-left rounded-xl overflow-hidden bg-zinc-900 border border-zinc-800 hover:border-indigo-500/50 transition-all"
                    >
                      <div className="relative aspect-[4/3] bg-zinc-950 overflow-hidden">
                        {pack.thumbnail_url || pack.media_url ? (
                          <img
                            src={pack.thumbnail_url || pack.media_url}
                            alt={pack.title}
                            className="w-full h-full object-cover blur-md scale-110 group-hover:scale-105 transition-transform duration-300"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center">
                            <Lock size={20} className="text-zinc-600" />
                          </div>
                        )}
                        <div className="absolute bottom-2 right-2 px-2 py-0.5 rounded-md bg-black/75 text-xs font-bold text-white">
                          ${Number(pack.price).toFixed(2)}
                        </div>
                      </div>
                      <div className="p-2.5">
                        <p className="text-xs font-semibold text-white truncate">{pack.title}</p>
                        <p className="text-[11px] text-zinc-400 mt-0.5">Tap to preview</p>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="rounded-xl bg-zinc-900/50 border border-zinc-800 px-4 py-3 flex items-center gap-2.5">
              <Lock size={14} className="text-zinc-500 shrink-0" />
              <p className="text-xs text-zinc-400">
                Licensed for personal, non-commercial use only. Redistribution or resale is prohibited.
              </p>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="relative pb-3" style={{ perspective: '1200px' }}>
              {(content.media_count ?? 1) > 1 && (
                <>
                  <div
                    className="absolute rounded-[24px] bg-white/5 border border-white/10"
                    style={{
                      top: 14,
                      left: 18,
                      right: 18,
                      bottom: -6,
                      transform: 'translateY(10px) scale(0.97)',
                      boxShadow: '0 16px 48px rgba(0,0,0,0.35)',
                    }}
                  />
                  <div
                    className="absolute rounded-[24px] bg-white/[0.07] border border-white/[0.12]"
                    style={{
                      top: 8,
                      left: 10,
                      right: 10,
                      bottom: -3,
                      transform: 'translateY(5px) scale(0.98)',
                      boxShadow: '0 8px 28px rgba(0,0,0,0.25)',
                    }}
                  />
                </>
              )}

              <div
                className="relative rounded-[24px] overflow-hidden bg-zinc-900 border-2 border-white/15 shadow-2xl shadow-black/40 transition-transform duration-300 hover:scale-[1.005]"
                style={{ transformStyle: 'preserve-3d' }}
              >
                <div
                  className="relative aspect-[4/5] sm:aspect-[4/3] select-none touch-pan-y"
                  onContextMenu={(e) => e.preventDefault()}
                  onDragStart={(e) => e.preventDefault()}
                  onTouchStart={onTouchStart}
                  onTouchMove={onTouchMove}
                  onTouchEnd={onTouchEnd}
                  style={{ WebkitUserSelect: 'none', WebkitTouchCallout: 'none' }}
                >
                  {previewMedia.map((m, i) => (
                    <div
                      key={i}
                      className={`absolute inset-0 transition-all duration-600 ease-out ${
                        i === activeIndex
                          ? 'opacity-100 scale-100'
                          : 'opacity-0 scale-105'
                      }`}
                    >
                      {m.type === 'image' ? (
                        <img
                          src={m.url}
                          alt={content.title}
                          className="w-full h-full object-cover scale-110 brightness-105 saturate-120"
                          style={blurStyle}
                          draggable={false}
                        />
                      ) : (
                        <div className="w-full h-full bg-zinc-800 flex items-center justify-center">
                          <Video size={48} className="text-zinc-600" />
                        </div>
                      )}
                    </div>
                  ))}

                  <div className="absolute inset-x-0 bottom-0 h-2/3 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />

                  {previewMedia.length > 1 && (
                    <>
                      <button
                        onClick={goPrev}
                        className="absolute left-2.5 top-1/2 -translate-y-1/2 p-2 rounded-full bg-white/15 backdrop-blur-md text-white hover:bg-white/25 transition-all hover:scale-110 active:scale-95 z-10 border border-white/20"
                        aria-label="Previous image"
                      >
                        <ChevronLeft size={18} />
                      </button>
                      <button
                        onClick={goNext}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-2 rounded-full bg-white/15 backdrop-blur-md text-white hover:bg-white/25 transition-all hover:scale-110 active:scale-95 z-10 border border-white/20"
                        aria-label="Next image"
                      >
                        <ChevronRight size={18} />
                      </button>
                    </>
                  )}

                  {previewMedia.length > 1 && (
                    <div className="absolute top-3.5 right-3.5 flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/15 backdrop-blur-md text-xs text-white font-medium z-10 border border-white/20">
                      {content.media_type === 'image' ? <ImageIcon size={11} /> : <Video size={11} />}
                      {activeIndex + 1} / {previewMedia.length}
                    </div>
                  )}

                  <div className="absolute top-3.5 left-3.5 flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/15 backdrop-blur-md text-xs text-white font-medium z-10 border border-white/20">
                    <Lock size={11} />
                    Digital Pack Preview
                  </div>

                  <div className="absolute inset-x-0 bottom-0 z-10 px-5 pb-4 pt-12 flex flex-col items-center gap-3">
                    <div className="flex flex-col items-center gap-1">
                      <p className="text-3xl font-extrabold text-white tracking-tight drop-shadow-lg">
                        ${priceDisplay}
                      </p>
                      <p className="text-[11px] font-medium text-white/70 uppercase tracking-wider">
                        One-time USD · Instant Online Access
                      </p>
                    </div>

                    {previewMedia.length > 1 && (
                      <div className="flex items-center gap-2">
                        {previewMedia.map((m, i) => (
                          <button
                            key={i}
                            onClick={() => setActiveIndex(i)}
                            className={`rounded-lg overflow-hidden border-2 transition-all duration-300 ${
                              i === activeIndex
                                ? 'border-white scale-110 opacity-100 w-9 h-9'
                                : 'border-white/30 opacity-60 hover:opacity-90 hover:border-white/60 w-7 h-7'
                            }`}
                            aria-label={`Go to image ${i + 1}`}
                          >
                            {m.type === 'image' ? (
                              <img src={m.url} alt="" className="w-full h-full object-cover" style={thumbBlurStyle} />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center bg-zinc-700">
                                <Video size={10} className="text-white/50" />
                              </div>
                            )}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>

            <div className="rounded-2xl bg-[#131318] border border-zinc-800/60 p-5 shadow-xl shadow-black/20">
              {showBrandAttribution ? (
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-full bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center overflow-hidden ring-2 ring-zinc-800 shrink-0">
                    <img src="/logo.svg" alt="VELOURMEDIA" className="w-7 h-7 object-contain" />
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5">
                      <p className="text-sm font-bold text-white truncate">VELOURMEDIA</p>
                      <VerifiedBadge size={16} />
                    </div>
                    <p className="text-xs text-zinc-500">Original In-House SFW Digital Store</p>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={openCreatorProfile}
                  disabled={!canOpenProfile}
                  className="w-full flex items-center gap-3 text-left group rounded-xl -m-1.5 p-1.5 hover:bg-white/[0.04] transition-colors disabled:hover:bg-transparent disabled:cursor-default"
                >
                  <div className="w-11 h-11 rounded-full bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center overflow-hidden ring-2 ring-zinc-800 shrink-0">
                    {creator?.avatar_url ? (
                      <img
                        src={creator.avatar_url}
                        alt={creatorDisplayName}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <span className="text-base font-bold text-white uppercase">
                        {creatorDisplayName[0] || 'V'}
                      </span>
                    )}
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5">
                      <p className="text-sm font-bold text-white truncate group-hover:text-indigo-300 transition-colors">
                        {creatorDisplayName}
                      </p>
                      <VerifiedBadge size={16} />
                    </div>
                    {creator?.username && (
                      <p className="text-xs text-zinc-500 truncate">
                        @{creator.username} · View profile
                      </p>
                    )}
                  </div>

                  {canOpenProfile && (
                    <ChevronRight
                      size={18}
                      className="text-zinc-500 group-hover:text-white group-hover:translate-x-0.5 transition-all shrink-0"
                    />
                  )}
                </button>
              )}

              <div className="my-3.5 border-t border-zinc-800/60" />

              <div className="flex items-center gap-2 mb-2.5 flex-wrap">
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/25 text-[11px] font-semibold text-emerald-400">
                  Instant Online Access
                </span>
                {content.media_count > 1 && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-indigo-500/10 border border-indigo-500/25 text-[11px] font-semibold text-indigo-400">
                    <ImageIcon size={10} />
                    {content.media_count} {content.media_type === 'image' ? 'files' : 'items'}
                  </span>
                )}
              </div>

              <h1 className="text-xl font-bold text-white leading-snug">{content.title}</h1>

              {content.description && (
                <p className="text-sm text-zinc-400 mt-2 leading-relaxed">{content.description}</p>
              )}
            </div>

            <div className="rounded-2xl bg-[#131318] border border-zinc-800/60 p-5 shadow-xl shadow-black/20">
              <button
                onClick={onPayToUnlock}
                disabled={isRedirecting}
                className="w-full rounded-xl bg-gradient-to-r from-indigo-500 to-purple-600 text-white font-bold text-base py-3.5 hover:from-indigo-400 hover:to-purple-500 transition-all flex items-center justify-center gap-2 shadow-lg shadow-indigo-600/25 active:scale-[0.98] disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {isRedirecting ? <Loader2 size={18} className="animate-spin" /> : <Lock size={18} />}
                {isRedirecting ? 'Preparing checkout...' : `Purchase Pack — $${priceDisplay} USD`}
              </button>

              {canOpenProfile && bundleSettings?.bundle_discount_enabled && morePacks.length > 0 && (
                <button
                  type="button"
                  onClick={openCreatorProfile}
                  className="mt-3 w-full rounded-xl bg-indigo-500/10 border border-indigo-500/30 hover:bg-indigo-500/15 px-4 py-3 flex items-center justify-between gap-3 text-left transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-indigo-600 flex items-center justify-center text-white shrink-0">
                      <Sparkles size={15} />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-indigo-300">
                        Bundle &amp; Save {bundleSettings.bundle_discount_percent}% OFF
                      </p>
                      <p className="text-[11px] text-zinc-400 truncate">
                        Select {bundleSettings.bundle_min_packs}+ packs on @{creator?.username}'s profile
                      </p>
                    </div>
                  </div>
                  <ChevronRight size={16} className="text-indigo-400 shrink-0" />
                </button>
              )}

              <p className="text-center text-[11px] text-zinc-500 mt-2.5">
                One-time USD purchase · Charges appear on your statement as{' '}
                <span className="font-mono text-zinc-300 font-semibold">VELOUR MEDIA</span>
              </p>

              <div className="mt-3.5 rounded-xl bg-[#0B0B0F] border border-zinc-800/80 px-4 py-3 flex items-start gap-2.5">
                <Info size={14} className="text-zinc-500 shrink-0 mt-0.5" />
                <p className="text-[11px] leading-relaxed text-zinc-500">
                  Payments are processed securely via Stripe. Velour Media LLC never sees or stores your credit or debit card details.
                </p>
              </div>

              <div className="flex items-center justify-center gap-6 mt-4">
                <div className="flex items-center gap-1.5 text-xs text-zinc-400">
                  <Shield size={14} className="text-indigo-400" />
                  Stripe Checkout
                </div>
                <div className="flex items-center gap-1.5 text-xs text-zinc-400">
                  <Zap size={14} className="text-amber-400" />
                  Instant Digital Delivery
                </div>
              </div>
            </div>
          </div>
        )}
      </main>

      <footer className="mt-12 border-t border-zinc-800/80 bg-[#08080B] text-zinc-400">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 text-xs">
            <div className="space-y-1.5">
              <p className="font-semibold text-white text-sm">Velour Media LLC</p>
              <p className="text-zinc-500">30 N Gould St, Ste N, Sheridan, WY 82801, United States</p>
              <p>
                Support:{' '}
                <a
                  href="mailto:support@velourmedia.site"
                  className="text-indigo-400 hover:underline"
                >
                  support@velourmedia.site
                </a>
              </p>
            </div>

            <div className="space-y-1.5">
              <p className="font-semibold text-white uppercase tracking-wider text-[11px]">
                Legal &amp; Policies
              </p>
              <div className="flex flex-col items-start gap-1.5">
                <button onClick={() => onNavigate('terms')} className="hover:text-white transition-colors">
                  Terms of Service
                </button>
                <button onClick={() => onNavigate('privacy')} className="hover:text-white transition-colors">
                  Privacy Policy
                </button>
                <button onClick={() => onNavigate('refund')} className="hover:text-white transition-colors">
                  Refund &amp; Cancellation Policy
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <p className="font-semibold text-white uppercase tracking-wider text-[11px]">
                Customer Support
              </p>
              <div className="flex flex-col items-start gap-1.5">
                <button onClick={() => onNavigate('support')} className="hover:text-white transition-colors">
                  Contact Us
                </button>
                <p className="text-[11px] text-zinc-500">
                  Response within 24–48 business hours for order or access issues.
                </p>
              </div>
            </div>
          </div>

          <div className="mt-6 pt-5 border-t border-zinc-800/80 flex flex-col sm:flex-row items-center justify-between gap-2 text-[11px] text-zinc-500">
            <p>© 2026 Velour Media LLC. All rights reserved.</p>
            <p>velourmedia.site</p>
          </div>
        </div>
      </footer>

      <BuyerChatWidget
        contentId={content?.id}
        contentTitle={content?.title}
        onOpenSupportPage={() => onNavigate('support')}
      />
    </div>
  );
}
