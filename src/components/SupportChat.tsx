import { useState, useEffect, useRef } from 'react';
import { supabase } from '../lib/supabase';
import { MessageCircle, X, Send, Loader2, Headphones } from 'lucide-react';
import type { User } from '@supabase/supabase-js';

interface SupportMessage {
  id: string;
  user_id: string;
  user_name: string | null;
  user_email: string | null;
  sender_role: 'user' | 'admin';
  message: string;
  created_at: string;
}

export function SupportChat() {
  const [isOpen, setIsOpen] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [messages, setMessages] = useState<SupportMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  // Hamesha main logged-in Gmail account lega (sub-creators se independent)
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

  useEffect(() => {
    if (!isOpen || !user) return;

    const fetchMessages = async () => {
      setLoading(true);
      const { data } = await supabase
        .from('support_messages')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: true });

      if (data) setMessages(data as SupportMessage[]);
      setLoading(false);
    };

    fetchMessages();

    const channel = supabase
      .channel(`support-chat-${user.id}`)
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
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [isOpen, user]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isOpen]);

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
    <div className="fixed bottom-5 right-5 z-[110]">
      {isOpen && (
        <div className="mb-3 w-[340px] sm:w-[370px] rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 shadow-2xl overflow-hidden animate-scale-in">
          {/* Header */}
          <div className="bg-indigo-600 px-4 py-3.5 flex items-center justify-between text-white">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-white/15 flex items-center justify-center shrink-0">
                <Headphones size={18} />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-semibold leading-tight">Velour Support</h3>
                <p className="text-[11px] text-indigo-100 truncate">
                  {user?.email ? user.email : 'Typically replies within a few hours'}
                </p>
              </div>
            </div>
            <button
              onClick={() => setIsOpen(false)}
              className="text-white/80 hover:text-white transition-colors shrink-0 ml-2"
              aria-label="Close support chat"
            >
              <X size={18} />
            </button>
          </div>

          {/* Messages Body */}
          <div className="h-80 overflow-y-auto p-4 space-y-3 bg-slate-50 dark:bg-zinc-950/60">
            {!user ? (
              <div className="h-full flex flex-col items-center justify-center text-center px-4">
                <p className="text-sm font-medium text-slate-800 dark:text-zinc-200">
                  Live Support Chat
                </p>
                <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1">
                  Support team se baat karne ke liye pehle apne Gmail account mein Log In karein.
                </p>
              </div>
            ) : loading ? (
              <div className="h-full flex items-center justify-center">
                <Loader2 size={22} className="animate-spin text-indigo-500" />
              </div>
            ) : (
              <>
                <div className="rounded-xl bg-white dark:bg-zinc-800/80 border border-slate-200 dark:border-zinc-700/60 px-3.5 py-2.5 text-xs text-slate-600 dark:text-zinc-300">
                  Hi! Velour Media support mein aapka swagat hai. Apna sawaal ya issue yahan likhein.
                </div>

                {messages.map((msg) => {
                  const isUser = msg.sender_role === 'user';
                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                    >
                      <div
                        className={`max-w-[82%] rounded-2xl px-3.5 py-2 text-sm break-words ${
                          isUser
                            ? 'bg-indigo-600 text-white rounded-br-sm'
                            : 'bg-white dark:bg-zinc-800 text-slate-800 dark:text-zinc-100 border border-slate-200 dark:border-zinc-700 rounded-bl-sm'
                        }`}
                      >
                        {msg.message}
                      </div>
                      <span className="text-[10px] text-slate-400 dark:text-zinc-500 mt-1 px-1">
                        {isUser ? 'You' : 'Support'} •{' '}
                        {new Date(msg.created_at).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                  );
                })}
                <div ref={bottomRef} />
              </>
            )}
          </div>

          {/* Input */}
          {user && (
            <form
              onSubmit={handleSend}
              className="p-3 bg-white dark:bg-zinc-900 border-t border-slate-200 dark:border-zinc-800 flex items-center gap-2"
            >
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Type your message..."
                className="flex-1 rounded-xl bg-slate-100 dark:bg-zinc-800 border border-transparent focus:border-indigo-500/50 px-3.5 py-2 text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-zinc-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={!input.trim() || sending}
                className="p-2.5 rounded-xl bg-indigo-600 text-white hover:bg-indigo-500 disabled:opacity-50 transition-colors"
                aria-label="Send message"
              >
                {sending ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
              </button>
            </form>
          )}
        </div>
      )}

      {/* Floating Toggle Button */}
      <button
        onClick={() => setIsOpen((prev) => !prev)}
        className="ml-auto flex items-center gap-2 rounded-full bg-indigo-600 hover:bg-indigo-500 text-white font-medium px-4 py-3.5 shadow-lg shadow-indigo-600/30 transition-all"
        aria-label="Open support chat"
      >
        {isOpen ? <X size={20} /> : <MessageCircle size={20} />}
        <span className="text-sm hidden sm:inline">Support</span>
      </button>
    </div>
  );
}
