import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { Navbar } from '../components/Navbar';
import { AuthModal } from '../components/AuthModal';
import { ArrowLeft, Lock, CheckCircle, AlertCircle } from 'lucide-react';

interface AccessPageProps {
  token?: string;
  code?: string;
  id?: string;
  onNavigate: (path: string) => void;
}

export function AccessPage({ token, code, id, onNavigate }: AccessPageProps) {
  const accessKey = token || code || id || window.location.pathname.split('/').pop() || '';
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [contentId, setContentId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('Invalid or expired access link.');

  useEffect(() => {
    let active = true;
    (async () => {
      if (!accessKey) {
        setStatus('error');
        return;
      }
      try {
        const { data, error } = await supabase
          .from('access_links')
          .select('content_id')
          .eq('token', accessKey)
          .maybeSingle();

        if (!active) return;
        if (error || !data?.content_id) {
          setStatus('error');
          setErrorMsg('This access link is invalid or has expired.');
          return;
        }
        setContentId(data.content_id);
        setStatus('ready');
      } catch {
        if (!active) return;
        setStatus('error');
      }
    })();
    return () => {
      active = false;
    };
  }, [accessKey]);

  return (
    <div className="min-h-screen bg-white dark:bg-zinc-950">
      <Navbar onNavigate={onNavigate} />
      <AuthModal onNavigate={onNavigate} />

      <div className="max-w-md mx-auto px-4 py-20 text-center">
        <button
          onClick={() => onNavigate('')}
          className="inline-flex items-center gap-1.5 text-sm text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white mb-8"
        >
          <ArrowLeft size={16} /> Back to Discover
        </button>

        {status === 'loading' ? (
          <div className="py-10 text-slate-500 dark:text-zinc-400">
            <Lock size={32} className="mx-auto mb-3 animate-pulse text-indigo-500" />
            <p className="text-sm">Verifying access link...</p>
          </div>
        ) : status === 'ready' && contentId ? (
          <div className="rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 p-6 shadow-sm">
            <CheckCircle size={36} className="mx-auto text-emerald-500 mb-3" />
            <h1 className="text-xl font-bold text-slate-900 dark:text-white mb-2">Access Verified</h1>
            <p className="text-sm text-slate-500 dark:text-zinc-400 mb-6">
              Your purchased content is ready to view.
            </p>
            <button
              onClick={() => onNavigate(`/u/${contentId}`)}
              className="w-full px-5 py-2.5 rounded-xl bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-500 transition-colors"
            >
              Open Content
            </button>
          </div>
        ) : (
          <div className="rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 p-6 shadow-sm">
            <AlertCircle size={36} className="mx-auto text-rose-500 mb-3" />
            <h1 className="text-xl font-bold text-slate-900 dark:text-white mb-2">Access Unavailable</h1>
            <p className="text-sm text-slate-500 dark:text-zinc-400 mb-6">{errorMsg}</p>
            <button
              onClick={() => onNavigate('')}
              className="px-5 py-2.5 rounded-xl bg-slate-100 dark:bg-zinc-800 text-slate-700 dark:text-zinc-200 text-sm font-semibold hover:bg-slate-200 dark:hover:bg-zinc-700 transition-colors"
            >
              Go to Home
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export default AccessPage;
