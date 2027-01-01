import { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import { useStore } from '../lib/store';
import { Navbar } from '../components/Navbar';
import { ContentCard } from '../components/ContentCard';
import { AuthModal } from '../components/AuthModal';
import { VerifiedBadge } from '../components/verifiedbadge/VerifiedBadge';
import type { Profile, Content } from '../lib/types';
import { User as UserIcon, ArrowLeft, Sparkles, Check, Lock, Loader2, X } from 'lucide-react';

export type CreatorProfileStatus = 'loading' | 'ready' | 'not_found' | 'error';

interface BundleSettings {
  bundle_discount_enabled: boolean;
  bundle_min_packs: number;
  bundle_discount_percent: number;
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (m) => `\\${m}`);
}

function useCreatorProfile(username: string | undefined | null) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [status, setStatus] = useState<CreatorProfileStatus>('loading');

  useEffect(() => {
    let active = true;
    const name = (username ?? '').trim();
    if (!name) {
      setProfile(null);
      setStatus('not_found');
      return;
    }

    setStatus('loading');
    (async () => {
      try {
        let { data, error } = await supabase
          .from('public_profiles')
          .select('*')
          .eq('username', name)
          .limit(1)
          .maybeSingle();

        if (!error && !data) {
          const res = await supabase
            .from('public_profiles')
            .select('*')
            .ilike('username', escapeLike(name))
            .limit(1)
            .maybeSingle();
          data = res.data;
          error = res.error;
        }

        if (!active) return;
        if (error) {
          console.error('Could not load creator profile:', error.message);
          setProfile(null);
          setStatus('error');
          return;
        }
        setProfile((data as unknown as Profile) ?? null);
        setStatus(data ? 'ready' : 'not_found');
      } catch (e) {
        if (!active) return;
        console.error('Creator profile request failed:', e);
        setProfile(null);
        setStatus('error');
      }
    })();
    return () => {
      active = false;
    };
  }, [username]);

  return { profile, status };
}

function useCreatorPosts(profileId: string | undefined | null) {
  const [posts, setPosts] = useState<Content[]>([]);
  const [loading, setLoading] = useState<boolean>(!!profileId);

  useEffect(() => {
    let active = true;
    if (!profileId) {
      setPosts([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    (async () => {
      const { data, error } = await supabase
        .from('content')
        .select('*')
        .eq('creator_id', profileId)
        .eq('is_published', true)
        .order('created_at', { ascending: false });
      if (!active) return;
      if (error) console.error('Could not load creator posts:', error.message);
      setPosts((data as unknown as Content[]) ?? []);
      setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [profileId]);

  return { posts, loading };
}

interface CreatorProfileProps {
  username: string;
  onNavigate: (path: string) => void;
}

const safeDecode = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

export function CreatorProfile({ username, onNavigate }: CreatorProfileProps) {
  const { isUnlocked, addToast } = useStore();
  const decodedUsername = safeDecode(username);
  const { profile: creator, status } = useCreatorProfile(decodedUsername);
  const { posts: content, loading: postsLoading } = useCreatorPosts(creator?.id);

  const [bundleSettings, setBundleSettings] = useState<BundleSettings | null>(null);
  const [bundleMode, setBundleMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [checkingOut, setCheckingOut] = useState(false);

  useEffect(() => {
    let active = true;
    if (!creator?.id) {
      setBundleSettings(null);
      return;
    }
    (async () => {
      const { data } = await supabase.rpc('get_creator_bundle_settings', {
        p_creator_id: creator.id,
      });
      if (!active) return;
      const row = Array.isArray(data) ? data[0] : data;
      if (row && row.bundle_discount_enabled) {
        setBundleSettings({
          bundle_discount_enabled: true,
          bundle_min_packs: Number(row.bundle_min_packs ?? 2),
          bundle_discount_percent: Number(row.bundle_discount_percent ?? 20),
        });
      } else {
        setBundleSettings(null);
      }
    })();
    return () => {
      active = false;
    };
  }, [creator?.id]);

  const paidSelectableCount = content.filter(
    (item) => Number(item.price) > 0 && !isUnlocked(item.id)
  ).length;

  const showBundleBanner =
    !!bundleSettings?.bundle_discount_enabled &&
    paidSelectableCount >= (bundleSettings.bundle_min_packs || 2);

  const toggleSelect = (item: Content) => {
    if (Number(item.price) <= 0 || isUnlocked(item.id)) return;
    setSelectedIds((prev) =>
      prev.includes(item.id)
        ? prev.filter((id) => id !== item.id)
        : prev.length < 10
        ? [...prev, item.id]
        : prev
    );
  };

  const selectedItems = content.filter((c) => selectedIds.includes(c.id));
  const subtotal = selectedItems.reduce((sum, item) => sum + Number(item.price || 0), 0);
  const minPacks = bundleSettings?.bundle_min_packs ?? 2;
  const discountPct =
    bundleSettings?.bundle_discount_enabled && selectedItems.length >= minPacks
      ? bundleSettings.bundle_discount_percent
      : 0;
  const finalTotal = Math.max(0.5, subtotal * (1 - discountPct / 100));

  const handleBundleCheckout = async () => {
    if (selectedIds.length === 0 || checkingOut) return;
    setCheckingOut(true);
    try {
      const { data, error } = await supabase.functions.invoke('create-checkout', {
        body:
          selectedIds.length > 1
            ? { content_ids: selectedIds }
            : { content_id: selectedIds[0] },
      });

      if (error || !data?.url) {
        let reason = '';
        try {
          const body = await (error as any)?.context?.json?.();
          reason = body?.detail || body?.error || '';
        } catch {
          /* ignore */
        }
        throw new Error(reason || 'Unable to start bundle checkout. Please try again.');
      }

      if (data.claim) {
        try {
          for (const id of selectedIds) {
            localStorage.setItem(`claim:${id}`, data.claim);
          }
        } catch {
          /* storage unavailable */
        }
      }

      window.location.href = data.url;
    } catch (err) {
      console.error(err);
      setCheckingOut(false);
      addToast(
        err instanceof Error ? err.message : 'Unable to start bundle checkout.',
        'error'
      );
    }
  };

  const loading = status === 'loading' || (status === 'ready' && postsLoading);

  return (
    <div className="min-h-screen bg-white dark:bg-zinc-950 pb-28">
      <Navbar onNavigate={onNavigate} />
      <AuthModal onNavigate={onNavigate} />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6">
        <button
          onClick={() => onNavigate('')}
          className="flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-white transition-colors mb-6"
        >
          <ArrowLeft size={16} />
          Back to Discover
        </button>

        {loading ? (
          <div className="py-20 text-center text-slate-500 dark:text-zinc-500">Loading profile...</div>
        ) : status === 'not_found' || !creator ? (
          <div className="py-20 text-center">
            <UserIcon size={40} className="mx-auto text-slate-300 dark:text-zinc-700 mb-3" />
            <p className="text-slate-500 dark:text-zinc-400">Creator not found.</p>
          </div>
        ) : (
          <>
            <div className="flex flex-col sm:flex-row sm:items-center gap-4 mb-6">
              <div className="w-16 h-16 rounded-full bg-gradient-brand flex items-center justify-center shrink-0">
                {creator.avatar_url ? (
                  <img
                    src={creator.avatar_url}
                    alt={creator.display_name || creator.username}
                    className="w-full h-full rounded-full object-cover"
                  />
                ) : (
                  <span className="text-2xl font-bold text-slate-900 dark:text-white uppercase">
                    {(creator.display_name || creator.username)[0]}
                  </span>
                )}
              </div>
              <div className="flex-1">
                <div className="inline-flex items-center gap-1.5">
                  <h1 className="text-xl font-bold text-slate-900 dark:text-white">
                    {creator.display_name || creator.username}
                  </h1>
                  <VerifiedBadge size={19} />
                </div>
                <p className="text-sm text-slate-500 dark:text-zinc-400">@{creator.username}</p>
                {creator.bio && (
                  <p className="text-sm text-slate-600 dark:text-zinc-500 mt-1 max-w-md">
                    {creator.bio}
                  </p>
                )}
              </div>
            </div>

            {showBundleBanner && bundleSettings && (
              <div className="mb-6 rounded-2xl bg-gradient-to-r from-indigo-600/15 via-purple-600/15 to-indigo-600/15 border border-indigo-500/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-indigo-600 flex items-center justify-center text-white shrink-0">
                    <Sparkles size={18} />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-slate-900 dark:text-white">
                      Bundle &amp; Save {bundleSettings.bundle_discount_percent}% OFF
                    </p>
                    <p className="text-xs text-slate-600 dark:text-zinc-400">
                      Select {bundleSettings.bundle_min_packs}+ packs together to get an automatic {bundleSettings.bundle_discount_percent}% discount at checkout.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (bundleMode) {
                      setBundleMode(false);
                      setSelectedIds([]);
                    } else {
                      setBundleMode(true);
                    }
                  }}
                  className={`px-4 py-2 rounded-xl text-xs font-bold transition-all shrink-0 ${
                    bundleMode
                      ? 'bg-zinc-800 text-white hover:bg-zinc-700'
                      : 'bg-indigo-600 text-white hover:bg-indigo-500 shadow-md shadow-indigo-600/20'
                  }`}
                >
                  {bundleMode ? 'Cancel Bundle' : 'Build a Bundle'}
                </button>
              </div>
            )}

            <h2 className="text-lg font-semibold text-slate-900 dark:text-white mb-4">
              Content ({content.length})
              {bundleMode && (
                <span className="ml-2 text-xs font-normal text-indigo-500">
                  — Tap packs to add to your bundle
                </span>
              )}
            </h2>

            {content.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-zinc-500 py-12 text-center">
                This creator hasn't published any content yet.
              </p>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
                {content.map((item) => {
                  const selectable = Number(item.price) > 0 && !isUnlocked(item.id);
                  const isSelected = selectedIds.includes(item.id);

                  return (
                    <div key={item.id} className="relative">
                      <ContentCard
                        content={{ ...item, creator }}
                        onNavigate={onNavigate}
                      />
                      {bundleMode && selectable && (
                        <button
                          type="button"
                          onClick={() => toggleSelect(item)}
                          className={`absolute inset-0 z-20 rounded-2xl border-2 transition-all flex items-start justify-end p-2.5 ${
                            isSelected
                              ? 'border-indigo-500 bg-indigo-600/20'
                              : 'border-transparent bg-black/15 hover:bg-black/25'
                          }`}
                          aria-label={isSelected ? 'Remove from bundle' : 'Add to bundle'}
                        >
                          <div
                            className={`w-7 h-7 rounded-full flex items-center justify-center border-2 transition-all ${
                              isSelected
                                ? 'bg-indigo-600 border-white text-white scale-110'
                                : 'bg-black/50 border-white/70 text-transparent'
                            }`}
                          >
                            <Check size={14} />
                          </div>
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>

      {bundleMode && selectedIds.length > 0 && (
        <div className="fixed bottom-4 inset-x-4 z-40 max-w-2xl mx-auto">
          <div className="rounded-2xl bg-zinc-900 border border-indigo-500/40 shadow-2xl shadow-black/60 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center justify-between sm:justify-start gap-3">
              <div>
                <p className="text-sm font-bold text-white">
                  {selectedIds.length} {selectedIds.length === 1 ? 'pack' : 'packs'} selected
                  {discountPct > 0 && (
                    <span className="ml-2 px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 text-[11px] font-bold">
                      {discountPct}% OFF
                    </span>
                  )}
                </p>
                <p className="text-xs text-zinc-400 mt-0.5">
                  {discountPct > 0 ? (
                    <>
                      <span className="line-through text-zinc-500 mr-1.5">${subtotal.toFixed(2)}</span>
                      <span className="text-white font-semibold">${finalTotal.toFixed(2)} USD</span>
                    </>
                  ) : (
                    <>Add {Math.max(0, minPacks - selectedIds.length)} more pack to unlock {bundleSettings?.bundle_discount_percent}% OFF</>
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedIds([])}
                className="sm:hidden p-1.5 rounded-lg text-zinc-400 hover:text-white"
                aria-label="Clear selection"
              >
                <X size={16} />
              </button>
            </div>

            <button
              type="button"
              onClick={handleBundleCheckout}
              disabled={checkingOut}
              className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-indigo-500 to-purple-600 text-white font-bold text-sm hover:from-indigo-400 hover:to-purple-500 transition-all flex items-center justify-center gap-2 disabled:opacity-60"
            >
              {checkingOut ? <Loader2 size={16} className="animate-spin" /> : <Lock size={15} />}
              {checkingOut ? 'Starting Checkout...' : `Unlock Bundle — $${finalTotal.toFixed(2)}`}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

