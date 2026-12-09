cat << 'EOF' > src/components/BuyerChatWidget.tsx
import { useState, useEffect, useRef, useCallback } from 'react';
import { supabase } from '../lib/supabase';
import {
  MessageSquare, X, Send, Loader2, Headset, Mail, CheckCheck,
} from 'lucide-react';
import type { User } from '@supabase/supabase-js';

interface BuyerMessage {
  id: string;
  user_id: string | null;
  user_name: string | null;
  user_email: string | null;
  sender_role: 'user' | 'admin';
  chat_audience?: 'creator' | 'buyer';
  message: string;
  is_read: boolean;
  created_at: string;
}

interface BuyerChatWidgetProps {
  contentId?: string;
  contentTitle?: string;
  onOpenSupportPage?: () => void;
}

const GUEST_BUYER_KEY = 'velour_buyer_chat_session_id';

function getOrCreateGuestKey(): string {
  if (typeof window === 'undefined') return 'guest';
  let existing = window.localStorage.getItem(GUEST_BUYER_KEY);
  if (!existing) {
    existing = `buyer-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    window.localStorage.setItem(GUEST_BUYER_KEY, existing);
  }
  return existing;
}

export function BuyerChatWidget({
  contentId,
  contentTitle,
  onOpenSupportPage,
}: BuyerChatWidgetProps) {
  const [user, setUser] = useState<User | null>(null);
  const [guestKey] = useState<string>(() => getOrCreateGuestKey());
  const [isOpen, setIsOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'chat' | 'support'>('chat');
  const [messages, setMessages] = useState<BuyerMessage[]>([]);
  const [buyerEmailInput, setBuyerEmailInput] = useState('');
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      setUser(data.user ?? null);
      if (data.user?.email) {
        setBuyerEmailInput(data.user.email);
      }
    });

    const { data: authListener } = supabase.auth.onAuthStateChange((_event, session) => {
      const nextUser = session?.user ?? null;
      setUser(nextUser);
      if (nextUser?.email) {
        setBuyerEmailInput(nextUser.email);
      }
    });

    return () => {
      authListener.subscription.unsubscribe();
    };
  }, []);

  const matchesThisBuyer = useCallback(
    (msg: BuyerMessage) => {
      if (msg.chat_audience && msg.chat_audience !== 'buyer') return false;
      if (user?.id && msg.user_id === user.id) return true;
      const cleanInputEmail = buyerEmailInput.trim().toLowerCase();
      if (cleanInputEmail && msg.user_email?.trim().toLowerCase() === cleanInputEmail) {
        return true;
      }
      if (!user?.id && msg.user_id === null && msg.user_name === guestKey) {
        return true;
      }
      return false;
    },
    [user?.id, buyerEmailInput, guestKey]
  );

  const markRepliesRead = useCallback(async () => {
    if (user?.id) {
      await supabase
        .from('support_messages')
        .update({ is_read: true })
        .eq('chat_audience', 'buyer')
        .eq('user_id', user.id)
        .eq('sender_role', 'admin')
        .eq('is_read', false);
    } else {
      await supabase
        .from('support_messages')
        .update({ is_read: true })
        .eq('chat_audience', 'buyer')
        .is('user_id', null)
        .eq('user_name', guestKey)
        .eq('sender_role', 'admin')
        .eq('is_read', false);
    }
    setUnreadCount(0);
  }, [user?.id, guestKey]);

  const loadBuyerMessages = useCallback(async () => {
    setLoading(true);
    const { data } = await supabase
      .from('support_messages')
      .select('*')
      .eq('chat_audience', 'buyer')
      .order('created_at', { ascending: true });

    const mine = ((data || []) as BuyerMessage[]).filter(matchesThisBuyer);
    setMessages(mine);
    setUnreadCount(mine.filter((m) => m.sender_role === 'admin' && !m.is_read).length);
    setLoading(false);
  }, [matchesThisBuyer]);

  useEffect(() => {
    loadBuyerMessages();

    const channel = supabase
      .channel(`buyer-chat-widget-${user?.id || guestKey}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'support_messages',
        },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            const incoming = payload.new as BuyerMessage;
            if (!matchesThisBuyer(incoming)) return;

            setMessages((prev) =>
              prev.some((m) => m.id === incoming.id) ? prev : [...prev, incoming]
            );

            if (incoming.sender_role === 'admin') {
              if (isOpen && activeTab === 'chat') {
                markRepliesRead();
              } else {
                setUnreadCount((c) => c + 1);
              }
            }
          } else if (payload.eventType === 'UPDATE') {
            const updated = payload.new as BuyerMessage;
            setMessages((prev) =>
              prev.map((m) => (m.id === updated.id ? updated : m))
            );
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user?.id, guestKey, isOpen, activeTab, matchesThisBuyer, loadBuyerMessages, markRepliesRead]);

  useEffect(() => {
    if (isOpen && activeTab === 'chat' && unreadCount > 0) {
      markRepliesRead();
    }
  }, [isOpen, activeTab, unreadCount, markRepliesRead]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isOpen, activeTab]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || sending) return;

    const cleanEmail = (user?.email || buyerEmailInput).trim().toLowerCase() || null;
    const displayName = user?.id
      ? user.user_metadata?.full_name ||
        user.user_metadata?.name ||
        (cleanEmail ? cleanEmail.split('@')[0] : 'Buyer')
      : guestKey;

    const contextPrefix = contentTitle
      ? `[Post: ${contentTitle}${contentId ? ` #${contentId.slice(0, 8)}` : ''}] `
      : '';
    const finalText = `${contextPrefix}${input.trim()}`;

    setInput('');
    setSending(true);

    const { data, error } = await supabase
      .from('support_messages')
      .insert({
        user_id: user?.id ?? null,
        user_name: displayName,
        user_email: cleanEmail,
        sender_role: 'user',
        chat_audience: 'buyer',
        message: finalText,
        is_read: false,
      })
      .select()
      .single();

    if (!error && data) {
      const inserted = data as BuyerMessage;
      setMessages((prev) =>
        prev.some((m) => m.id === inserted.id) ? prev : [...prev, inserted]
      );
    }
    setSending(false);
  };

  const mailtoHref = `mailto:support@velourmedia.site?subject=${encodeURIComponent(
    `Buyer Support${contentTitle ? ` - ${contentTitle}` : ''}`
  )}`;

  return (
    <div className="fixed bottom-5 right-5 z-[140]">
      {isOpen && (
        <div className="mb-3 w-[340px] sm:w-[370px] h-[470px] rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 shadow-2xl overflow-hidden flex flex-col animate-scale-in">
          <div className="bg-indigo-600 px-4 py-3 text-white flex items-center justify-between">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-white/15 flex items-center justify-center shrink-0">
                <Headset size={17} />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-semibold leading-tight truncate">Buyer Chat & Support</h3>
                <p className="text-[11px] text-indigo-100 truncate">
                  {contentTitle || 'Velour Media Help'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="p-1 rounded-lg hover:bg-white/15 transition-colors"
              aria-label="Close buyer chat"
            >
              <X size={17} />
            </button>
          </div>

          <div className="grid grid-cols-2 border-b border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-950/60 p-1 gap-1">
            <button
              type="button"
              onClick={() => setActiveTab('chat')}
              className={`py-1.5 px-2.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                activeTab === 'chat'
                  ? 'bg-white dark:bg-zinc-800 text-indigo-600 dark:text-indigo-400 shadow-xs'
                  : 'text-slate-500 dark:text-zinc-400 hover:text-slate-800 dark:hover:text-zinc-200'
              }`}
            >
              <MessageSquare size={13} />
              Chat Box
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('support')}
              className={`py-1.5 px-2.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                activeTab === 'support'
                  ? 'bg-white dark:bg-zinc-800 text-indigo-600 dark:text-indigo-400 shadow-xs'
                  : 'text-slate-500 dark:text-zinc-400 hover:text-slate-800 dark:hover:text-zinc-200'
              }`}
            >
              <Headset size={13} />
              Support
            </button>
          </div>

          {activeTab === 'chat' ? (
            <>
              {!user?.email && (
                <div className="px-3 py-2 border-b border-slate-200 dark:border-zinc-800 bg-slate-50/70 dark:bg-zinc-950/40">
                  <input
                    type="email"
                    value={buyerEmailInput}
                    onChange={(e) => setBuyerEmailInput(e.target.value)}
                    placeholder="Your email for reply updates (optional)"
                    className="w-full rounded-lg bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 px-2.5 py-1.5 text-xs text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-zinc-500 focus:outline-none focus:border-indigo-500"
                  />
                </div>
              )}

              <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5 bg-slate-50/60 dark:bg-zinc-950/50">
                {loading ? (
                  <div className="h-full flex items-center justify-center">
                    <Loader2 size={20} className="animate-spin text-indigo-500" />
                  </div>
                ) : (
                  <>
                    <div className="rounded-xl bg-white dark:bg-zinc-800/90 border border-slate-200 dark:border-zinc-700/70 px-3 py-2 text-xs text-slate-600 dark:text-zinc-300">
                      Purchase ya access se juda koi bhi sawal yahan likhein — hamari team reply karegi.
                    </div>

                    {messages.map((msg) => {
                      const isBuyer = msg.sender_role === 'user';
                      return (
                        <div
                          key={msg.id}
                          className={`flex flex-col ${isBuyer ? 'items-end' : 'items-start'}`}
                        >
                          <div
                            className={`max-w-[82%] rounded-2xl px-3 py-2 text-xs sm:text-sm break-words ${
                              isBuyer
                                ? 'bg-indigo-600 text-white rounded-br-sm'
                                : 'bg-white dark:bg-zinc-800 text-slate-900 dark:text-zinc-100 border border-slate-200 dark:border-zinc-700 rounded-bl-sm'
                            }`}
                          >
                            <p>{msg.message}</p>
                            <div
                              className={`flex items-center justify-end gap-1 mt-1 text-[10px] ${
                                isBuyer ? 'text-indigo-200' : 'text-slate-400 dark:text-zinc-500'
                              }`}
                            >
                              <span>
                                {new Date(msg.created_at).toLocaleTimeString([], {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}
                              </span>
                              {isBuyer && <CheckCheck size={12} />}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                    <div ref={bottomRef} />
                  </>
                )}
              </div>

              <form
                onSubmit={handleSend}
                className="p-2.5 bg-white dark:bg-zinc-900 border-t border-slate-200 dark:border-zinc-800 flex items-center gap-2"
              >
                <input
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="Message support..."
                  className="flex-1 rounded-xl bg-slate-100 dark:bg-zinc-800 px-3 py-2 text-xs sm:text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-zinc-500 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={!input.trim() || sending}
                  className="p-2.5 rounded-xl bg-indigo-600 text-white hover:bg-indigo-500 disabled:opacity-50 transition-colors"
                  aria-label="Send buyer message"
                >
                  {sending ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}
                </button>
              </form>
            </>
          ) : (
            <div className="flex-1 p-4 flex flex-col justify-between bg-slate-50/60 dark:bg-zinc-950/50">
              <div className="space-y-3">
                <div className="rounded-xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 p-3.5 space-y-1.5">
                  <p className="text-xs font-semibold text-slate-900 dark:text-white">
                    Need help with your purchase?
                  </p>
                  <p className="text-xs text-slate-500 dark:text-zinc-400 leading-relaxed">
                    Aap live chat box mein message bhej sakte hain, direct email kar sakte hain, ya Support page open kar sakte hain.
                  </p>
                </div>

                <a
                  href={mailtoHref}
                  className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 text-xs font-semibold text-slate-800 dark:text-zinc-200 hover:border-indigo-500/40 transition-colors"
                >
                  <span className="flex items-center gap-2">
                    <Mail size={15} className="text-indigo-500" />
                    Email support@velourmedia.site
                  </span>
                  <span className="text-[11px] text-indigo-500">Open</span>
                </a>

                {onOpenSupportPage && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsOpen(false);
                      onOpenSupportPage();
                    }}
                    className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 text-xs font-semibold text-slate-800 dark:text-zinc-200 hover:border-indigo-500/40 transition-colors"
                  >
                    <span className="flex items-center gap-2">
                      <Headset size={15} className="text-emerald-500" />
                      Open Support Page
                    </span>
                    <span className="text-[11px] text-emerald-500">View</span>
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => setActiveTab('chat')}
                className="w-full py-2.5 rounded-xl bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-500 transition-colors"
              >
                Back to Live Chat Box
              </button>
            </div>
          )}
        </div>
      )}

      <button
        type="button"
        onClick={() => setIsOpen((v) => !v)}
        className="relative ml-auto w-13 h-13 rounded-full bg-indigo-600 hover:bg-indigo-500 text-white shadow-xl flex items-center justify-center transition-transform hover:scale-105"
        aria-label="Open Buyer Chat"
      >
        {isOpen ? <X size={22} /> : <MessageSquare size={22} />}
        {!isOpen && unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[20px] h-5 px-1 rounded-full bg-emerald-500 text-white text-[11px] font-bold flex items-center justify-center ring-2 ring-white dark:ring-zinc-950">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>
    </div>
  );
}
EOF
