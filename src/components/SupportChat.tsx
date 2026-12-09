import { useState, useEffect, useRef, useCallback } from 'react';
import { supabase } from '../lib/supabase';
import { Send, Loader2, Headphones, CheckCheck } from 'lucide-react';
import type { User } from '@supabase/supabase-js';

interface SupportMessage {
  id: string;
  user_id: string;
  user_name: string | null;
  user_email: string | null;
  sender_role: 'user' | 'admin';
  message: string;
  is_read: boolean;
  created_at: string;
}

export function SupportChat() {
  const [user, setUser] = useState<User | null>(null);
  const [messages, setMessages] = useState<SupportMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      setUser(data.user ?? null);
    });

    const { data: authListener } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
    });

    return () => {
      authListener.subscription.unsubscribe();
    };
  }, []);

  const markAdminRepliesRead = useCallback(async (userId: string) => {
    await supabase
      .from('support_messages')
      .update({ is_read: true })
      .eq('user_id', userId)
      .eq('sender_role', 'admin')
      .eq('is_read', false);
  }, []);

  useEffect(() => {
    if (!user) return;

    const fetchMessages = async () => {
      setLoading(true);
      const { data } = await supabase
        .from('support_messages')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: true });

      if (data) setMessages(data as SupportMessage[]);
      setLoading(false);

      // Page khulte hi admin ke unread replies read mark ho jayenge
      await markAdminRepliesRead(user.id);
    };

    fetchMessages();

    const channel = supabase
      .channel(`support-chat-page-${user.id}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'support_messages',
          filter: `user_id=eq.${user.id}`,
        },
        (payload) => {
          const newMsg = payload.new as SupportMessage;
          setMessages((prev) => (prev.some((m) => m.id === newMsg.id) ? prev : [...prev, newMsg]));

          if (newMsg.sender_role === 'admin') {
            markAdminRepliesRead(user.id);
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user, markAdminRepliesRead]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || !user || sending) return;

    const text = input.trim();
    const normalizedEmail = user.email ? user.email.trim().toLowerCase() : null;
    const displayName =
      user.user_metadata?.full_name ||
      user.user_metadata?.name ||
      (normalizedEmail ? normalizedEmail.split('@')[0] : 'User');

    setInput('');
    setSending(true);

    const { data, error } = await supabase
      .from('support_messages')
      .insert({
        user_id: user.id,
        user_name: displayName,
        user_email: normalizedEmail,
        sender_role: 'user',
        message: text,
        is_read: false,
      })
      .select()
      .single();

    if (!error && data) {
      const inserted = data as SupportMessage;
      setMessages((prev) => (prev.some((m) => m.id === inserted.id) ? prev : [...prev, inserted]));
    }
    setSending(false);
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <Headphones size={22} className="text-indigo-600 dark:text-indigo-400" />
          Support Chat
        </h1>
        <p className="text-sm text-slate-500 dark:text-zinc-400 mt-1">
          Velour Media team se seedha baat karein ({user?.email || 'Your Account'})
        </p>
      </div>

      <div className="h-[calc(100vh-220px)] min-h-[450px] max-h-[650px] rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 shadow-sm overflow-hidden flex flex-col">
        {/* Header */}
        <div className="bg-indigo-600 px-5 py-3.5 flex items-center justify-between text-white">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
              <Headphones size={19} />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold leading-tight">Velour Support Team</h2>
              <p className="text-xs text-indigo-100 truncate">
                Account: {user?.email || 'Not signed in'}
              </p>
            </div>
          </div>
          <span className="text-[11px] px-2.5 py-1 rounded-full bg-white/15 font-medium shrink-0">
            Live Chat
          </span>
        </div>

        {/* Messages Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3 bg-slate-50/70 dark:bg-zinc-950/60">
          {loading ? (
            <div className="h-full flex items-center justify-center">
              <Loader2 size={24} className="animate-spin text-indigo-500" />
            </div>
          ) : (
            <>
              <div className="max-w-md rounded-2xl bg-white dark:bg-zinc-800/80 border border-slate-200 dark:border-zinc-700/60 px-4 py-3 text-xs text-slate-600 dark:text-zinc-300">
                Hi! Velour Media support mein aapka swagat hai. Payment, KYC, ya account se juda koi bhi issue yahan likhein — hamari team yahin reply karegi.
              </div>

              {messages.map((msg) => {
                const isUser = msg.sender_role === 'user';
                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`max-w-[82%] sm:max-w-[70%] rounded-2xl px-4 py-2.5 text-sm break-words shadow-sm ${
                        isUser
                          ? 'bg-indigo-600 text-white rounded-br-sm'
                          : 'bg-white dark:bg-zinc-800 text-slate-800 dark:text-zinc-100 border border-slate-200 dark:border-zinc-700 rounded-bl-sm'
                      }`}
                    >
                      <p>{msg.message}</p>
                      <div
                        className={`flex items-center justify-end gap-1 mt-1 text-[10px] ${
                          isUser ? 'text-indigo-200' : 'text-slate-400 dark:text-zinc-500'
                        }`}
                      >
                        <span>
                          {new Date(msg.created_at).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                        {isUser && <CheckCheck size={13} />}
                      </div>
                    </div>
                  </div>
                );
              })}
              <div ref={bottomRef} />
            </>
          )}
        </div>

        {/* Input Bar */}
        <form
          onSubmit={handleSend}
          className="p-3.5 bg-white dark:bg-zinc-900 border-t border-slate-200 dark:border-zinc-800 flex items-center gap-2.5"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Type your message to support..."
            className="flex-1 rounded-xl bg-slate-100 dark:bg-zinc-800 border border-transparent focus:border-indigo-500/50 px-4 py-2.5 text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-zinc-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={!input.trim() || sending}
            className="px-4 py-2.5 rounded-xl bg-indigo-600 text-white font-medium text-sm hover:bg-indigo-500 disabled:opacity-50 transition-colors flex items-center gap-1.5"
            aria-label="Send message"
          >
            {sending ? (
              <Loader2 size={16} className="animate-spin" />
            ) : (
              <>
                <Send size={16} />
                <span className="hidden sm:inline">Send</span>
              </>
            )}
          </button>
        </form>
      </div>
    </div>
  );
}
