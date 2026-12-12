import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { TrendingUp, ImageIcon, ArrowRight, Sparkles } from 'lucide-react';

// Accounts whose published packs are featured in the homepage "Trending Content" section.
// Emails are checked server-side (never rendered or returned to the browser).
const FEATURED_TRENDING_EMAILS = ['dhakadavi04@gmail.com'];

interface TrendingItem {
  id: string;
  title: string;
  description: string | null;
  price: number | string | null;
  thumbnail_url: string | null;
  media_url: string | null;
  media_type: string | null;
  created_at: string;
  display_name: string | null;
  username: string | null;
}

function TrendingSkeleton() {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="rounded-3xl bg-zinc-900 border border-zinc-800 overflow-hidden animate-pulse">
          <div className="aspect-[4/3] bg-zinc-800/70" />
          <div className="p-5 space-y-3">
            <div className="h-4 rounded bg-zinc-800 w-3/4" />
            <div className="h-3 rounded bg-zinc-800/70 w-full" />
            <div className="flex items-center justify-between pt-2">
              <div className="h-3 rounded bg-zinc-800/70 w-1/3" />
              <div className="h-8 w-24 rounded-xl bg-zinc-800" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

export function TrendingContent({ onNavigate }: { onNavigate: (path: string) => void }) {
  const [items, setItems] = useState<TrendingItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data, error } = await supabase.rpc('get_trending_public_content', {
        p_emails: FEATURED_TRENDING_EMAILS,
      });
      if (cancelled) return;
      if (!error && Array.isArray(data)) {
        setItems(data as TrendingItem[]);
      }
      setLoading(false);
    })();
    return () => { cancelled = true; };
  }, []);

  // Hidden gracefully while loading resolves empty or if nothing is whitelisted yet
  if (!loading && items.length === 0) return null;

  return (
    <section className="py-24 px-4 sm:px-6 max-w-6xl mx-auto border-b border-zinc-900">
      <div className="text-center mb-14">
        <p className="text-xs font-bold uppercase tracking-wider text-indigo-400 mb-2 flex items-center justify-center gap-1.5">
          <TrendingUp size={13} /> Trending Now
        </p>
        <h2 className="text-3xl sm:text-5xl font-extrabold text-white tracking-tight">Trending Content.</h2>
        <p className="text-sm sm:text-base text-zinc-400 mt-3 max-w-lg mx-auto">
          Fresh digital packs from our featured storefronts — ready for instant download.
        </p>
      </div>

      {loading ? (
        <TrendingSkeleton />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {items.map((item) => {
            const cover = item.thumbnail_url || item.media_url;
            const isImage = (item.media_type || 'image').startsWith('image');
            const priceNum = Number(item.price || 0);
            const detailPath = `/u/${item.id}`;
            return (
              <div
                key={item.id}
                className="group rounded-3xl bg-zinc-900 border border-zinc-800 overflow-hidden flex flex-col hover:border-zinc-600 hover:-translate-y-1 transition-all duration-300 shadow-xl"
              >
                <button
                  type="button"
                  onClick={() => onNavigate(detailPath)}
                  className="relative aspect-[4/3] bg-zinc-950 overflow-hidden block w-full"
                  aria-label={`View ${item.title}`}
                >
                  {cover ? (
                    <img
                      src={cover}
                      alt={item.title}
                      loading="lazy"
                      className={`w-full h-full object-cover brightness-95 contrast-105 transition-transform duration-500 group-hover:scale-105 ${isImage ? '' : 'opacity-80'}`}
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-zinc-900 via-zinc-950 to-black">
                      <ImageIcon size={30} className="text-zinc-700" />
                    </div>
                  )}
                  <div className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-black/60 backdrop-blur-md text-[11px] font-semibold text-zinc-100 flex items-center gap-1">
                    <Sparkles size={10} className="text-indigo-300" />
                    {isImage ? 'Photo Pack' : 'Media Pack'}
                  </div>
                  <div className="absolute bottom-3 right-3 px-3 py-1 rounded-full bg-indigo-600 text-white text-xs font-bold shadow-lg">
                    {priceNum > 0 ? `$${priceNum.toFixed(2)}` : 'Free'}
                  </div>
                </button>

                <div className="p-5 flex flex-col flex-1">
                  <h3 className="font-bold text-white text-base leading-snug line-clamp-1">{item.title}</h3>
                  <p className="text-xs text-zinc-400 mt-1.5 line-clamp-1 leading-relaxed">
                    {item.description?.trim() || 'Exclusive digital download pack.'}
                  </p>
                  <p className="text-[11px] text-zinc-500 mt-2 truncate">
                    by <span className="text-zinc-300 font-medium">{item.display_name || item.username || 'Creator'}</span>
                  </p>

                  <button
                    type="button"
                    onClick={() => onNavigate(detailPath)}
                    className="mt-4 w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-xs transition-all flex items-center justify-center gap-1.5 shadow-lg shadow-indigo-600/20"
                  >
                    {priceNum > 0 ? 'Unlock' : 'View Pack'} <ArrowRight size={13} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
