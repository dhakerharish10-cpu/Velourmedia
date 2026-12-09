import { useState, useEffect, useMemo, useRef } from 'react';
import { supabase } from '../lib/supabase';
import {
  Search, Send, ArrowLeft, Loader2, MessageSquare, CheckCheck, User as UserIcon, ShoppingBag, Headset,
} from 'lucide-react';

interface SupportMessage {
  id: string;
  user_id: string | null;
  user_name: string | null;
  user_email: string | null;
  sender_role: 'user' | 'admin';
  chat_audience?: 'creator' | 'buyer' | null;
  message: string;
  is_read: boolean;
  created_at: string;
}

interface ConversationThread {
  threadKey: string;
  latestUserId: string | null;
  userIds: string[];
  userName: string;
  userEmail: string;
  lastMessage: string;
  lastSender: 'user' | 'admin';
  lastTime: string;
  unreadCount: number;
  messages: SupportMessage[];
}

export function AdminSupportInbox() {
  const [audienceTab, setAudienceTab] = useState<'creator' | 'buyer'>('buyer');
  const [allMessages, setAllMessages] = useState<SupportMessage[]>([]);
  const [selectedThreadKey, setSelectedThreadKey] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [replyText, setReplyText] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const fetchAllMessages = async () => {
      setLoading(true);
      const { data } = await supabase
        .from('support_messages')
        .select('*')
        .order('created_at', { ascending: true });

      if (data) setAllMessages(data as SupportMessage[]);
      setLoading(false);
    };

    fetchAllMessages();

    const channel = supabase
      .channel('admin-support-and-buyer-inbox')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'support_messages',
        },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            const newMsg = payload.new as SupportMessage;
            setAllMessages((prev) =>
              prev.some((m) => m.id === newMsg.id) ? prev : [...prev, newMsg]
            );
          } else if (payload.eventType === 'UPDATE') {
            const updated = payload.new as SupportMessage;
            setAllMessages((prev) =>
              prev.map((m) => (m.id === updated.id ? updated : m))
            );
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  const audienceMessages = useMemo(() => {
    return allMessages.filter((m) => {
      const aud = m.chat_audience === 'buyer' ? 'buyer' : 'creator';
      return aud === audienceTab;
    });
  }, [allMessages, audienceTab]);

  const unreadCountsByAudience = useMemo(() => {
    let creator = 0;
    let buyer = 0;
    for (const m of allMessages) {
      if (m.sender_role === 'user' && !m.is_read) {
        if (m.chat_audience === 'buyer') buyer += 1;
        else creator += 1;
      }
    }
    return { creator, buyer };
  }, [allMessages]);

  const threads = useMemo(() => {
    const map = new Map<string, ConversationThread>();

    for (const msg of audienceMessages) {
      const normalizedEmail = msg.user_email ? msg.user_email.trim().toLowerCase() : '';
      const fallbackIdOrGuest = msg.user_id || msg.user_name || 'guest';
      const threadKey = normalizedEmail || fallbackIdOrGuest;
      const fallbackName =
        msg.user_name || (normalizedEmail ? normalizedEmail.split('@')[0] : 'Buyer');

      const existing = map.get(threadKey);

      if (!existing) {
        map.set(threadKey, {
          threadKey,
          latestUserId: msg.user_id,
          userIds: msg.user_id ? [msg.user_id] : [],
          userName: fallbackName,
          userEmail: normalizedEmail || 'No email',
          lastMessage: msg.message,
          lastSender: msg.sender_role,
          lastTime: msg.created_at,
          unreadCount: msg.sender_role === 'user' && !msg.is_read ? 1 : 0,
          messages: [msg],
        });
      } else {
        if (msg.user_id) {
          existing.latestUserId = msg.user_id;
          if (!existing.userIds.includes(msg.user_id)) {
            existing.userIds.push(msg.user_id);
          }
        }
        if (msg.user_name) existing.userName = msg.user_name;
        if (normalizedEmail) existing.userEmail = normalizedEmail;
        existing.lastMessage = msg.message;
        existing.lastSender = msg.sender_role;
        existing.lastTime = msg.created_at;
        if (msg.sender_role === 'user' && !msg.is_read) {
          existing.unreadCount += 1;
        }
        existing.messages.push(msg);
      }
    }

    return Array.from(map.values()).sort(
      (a, b) => new Date(b.lastTime).getTime() - new Date(a.lastTime).getTime()
    );
  }, [audienceMessages]);

  const filteredThreads = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return threads;
    return threads.filter(
      (t) =>
        t.userName.toLowerCase().includes(q) ||
        t.userEmail.toLowerCase().includes(q) ||
        t.lastMessage.toLowerCase().includes(q)
    );
  }, [threads, searchQuery]);

  const activeThread = useMemo(
    () => threads.find((t) => t.threadKey === selectedThreadKey) || null,
    [threads, selectedThreadKey]
  );

  useEffect(() => {
    if (!activeThread || activeThread.unreadCount === 0) return;

    const markAsRead = async () => {
      if (activeThread.userIds.length > 0) {
        await supabase
          .from('support_messages')
          .update({ is_read: true })
          .eq('chat_audience', audienceTab)
          .in('user_id', activeThread.userIds)
          .eq('sender_role', 'user')
          .eq('is_read', false);
      } else {
        await supabase
          .from('support_messages')
          .update({ is_read: true })
          .eq('chat_audience', audienceTab)
          .is('user_id', null)
          .eq('user_name', activeThread.userName)
          .eq('sender_role', 'user')
          .eq('is_read', false);
      }

      setAllMessages((prev) =>
        prev.map((m) => {
          const aud = m.chat_audience === 'buyer' ? 'buyer' : 'creator';
          if (aud !== audienceTab || m.sender_role !== 'user') return m;
          const matchesThread =
            activeThread.userIds.length > 0
              ? m.user_id && activeThread.userIds.includes(m.user_id)
              : m.user_id === null && m.user_name === activeThread.userName;
          return matchesThread ? { ...m, is_read: true } : m;
        })
      );
    };

    markAsRead();
  }, [activeThread, audienceTab]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeThread?.messages.length]);

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!replyText.trim() || !activeThread || sending) return;

    const text = replyText.trim();
    setReplyText('');
    setSending(true);

    const { data, error } = await supabase
      .from('support_messages')
      .insert({
        user_id: activeThread.latestUserId,
        user_name: activeThread.userName,
        user_email: activeThread.userEmail !== 'No email' ? activeThread.userEmail : null,
        sender_role: 'admin',
        chat_audience: audienceTab,
        message: text,
        is_read: false,
      })
      .select()
      .single();

    if (!error && data) {
      const inserted = data as SupportMessage;
      setAllMessages((prev) =>
        prev.some((m) => m.id === inserted.id) ? prev : [...prev, inserted]
      );
    }
    setSending(false);
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-96 rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800">
        <Loader2 size={26} className="animate-spin text-indigo-500" />
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* Audience Switcher: Buyer Chat vs Creator Support */}
      <div className="inline-flex rounded-xl bg-slate-100 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 p-1 gap-1">
        <button
          type="button"
          onClick={() => {
            setAudienceTab('buyer');
            setSelectedThreadKey(null);
          }}
          className={`px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold flex items-center gap-2 transition-colors ${
            audienceTab === 'buyer'
              ? 'bg-indigo-600 text-white shadow-xs'
              : 'text-slate-600 dark:text-zinc-300 hover:bg-white/60 dark:hover:bg-zinc-800'
          }`}
        >
          <ShoppingBag size={15} />
          Buyer Chat
          {unreadCountsByAudience.buyer > 0 && (
            <span className="px-1.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500 text-white">
              {unreadCountsByAudience.buyer}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => {
            setAudienceTab('creator');
            setSelectedThreadKey(null);
          }}
          className={`px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold flex items-center gap-2 transition-colors ${
            audienceTab === 'creator'
              ? 'bg-indigo-600 text-white shadow-xs'
              : 'text-slate-600 dark:text-zinc-300 hover:bg-white/60 dark:hover:bg-zinc-800'
          }`}
        >
          <Headset size={15} />
          Creator Support
          {unreadCountsByAudience.creator > 0 && (
            <span className="px-1.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500 text-white">
              {unreadCountsByAudience.creator}
            </span>
          )}
        </button>
      </div>

      <div className="h-[600px] rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 overflow-hidden flex shadow-xl">
        {/* LEFT SIDEBAR */}
        <div
          className={`w-full md:w-[340px] lg:w-[380px] border-r border-slate-200 dark:border-zinc-800 flex flex-col ${
            selectedThreadKey ? 'hidden md:flex' : 'flex'
          }`}
        >
          <div className="p-4 border-b border-slate-200 dark:border-zinc-800 bg-slate-50/70 dark:bg-zinc-950/40">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <MessageSquare size={18} className="text-indigo-500" />
                {audienceTab === 'buyer' ? 'Buyer Chat' : 'Creator Support'}
              </h2>
              <span className="text-xs px-2 py-0.5 rounded-full bg-indigo-500/10 text-indigo-500 font-medium">
                {threads.length} {audienceTab === 'buyer' ? 'Buyers' : 'Creators'}
              </span>
            </div>

            <div className="relative">
              <Search
                size={15}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 dark:text-zinc-500"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by name or email..."
                className="w-full rounded-xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 pl-9 pr-3 py-2 text-xs text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-zinc-500 focus:outline-none focus:border-indigo-500/50"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-zinc-800/60">
            {filteredThreads.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center p-6">
                <UserIcon size={28} className="text-slate-400 dark:text-zinc-600 mb-2" />
                <p className="text-sm font-medium text-slate-700 dark:text-zinc-300">
                  No {audienceTab === 'buyer' ? 'buyer' : 'creator'} chats yet
                </p>
                <p className="text-xs text-slate-400 dark:text-zinc-500 mt-1">
                  {audienceTab === 'buyer'
                    ? 'Jab koi buyer purchase page ke chat box se message karega, yahan dikhega.'
                    : 'Jab koi creator support chat mein message karega, yahan dikhega.'}
                </p>
              </div>
            ) : (
              filteredThreads.map((thread) => {
                const isSelected = thread.threadKey === selectedThreadKey;
                const initial = (thread.userName[0] || thread.userEmail[0] || 'B').toUpperCase();

                return (
                  <button
                    key={thread.threadKey}
                    type="button"
                    onClick={() => setSelectedThreadKey(thread.threadKey)}
                    className={`w-full text-left px-4 py-3.5 flex items-center gap-3 transition-colors ${
                      isSelected
                        ? 'bg-indigo-50/80 dark:bg-indigo-500/10'
                        : 'hover:bg-slate-50 dark:hover:bg-zinc-800/50'
                    }`}
                  >
                    <div className="w-11 h-11 rounded-full bg-indigo-600/15 border border-indigo-500/30 text-indigo-500 font-bold flex items-center justify-center shrink-0">
                      {initial}
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                          {thread.userName}
                        </p>
                        <span
                          className={`text-[11px] shrink-0 ${
                            thread.unreadCount > 0
                              ? 'text-emerald-500 font-semibold'
                              : 'text-slate-400 dark:text-zinc-500'
                          }`}
                        >
                          {new Date(thread.lastTime).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>

                      <p className="text-[11px] text-indigo-500 dark:text-indigo-400 truncate">
                        {thread.userEmail}
                      </p>

                      <div className="flex items-center justify-between gap-2 mt-0.5">
                        <p className="text-xs text-slate-500 dark:text-zinc-400 truncate">
                          {thread.lastSender === 'admin' ? 'You: ' : ''}
                          {thread.lastMessage}
                        </p>

                        {thread.unreadCount > 0 && (
                          <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-emerald-500 text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                            {thread.unreadCount}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* RIGHT PANEL */}
        <div
          className={`flex-1 flex flex-col bg-slate-50/60 dark:bg-zinc-950/60 ${
            !selectedThreadKey ? 'hidden md:flex' : 'flex'
          }`}
        >
          {!activeThread ? (
            <div className="h-full flex flex-col items-center justify-center text-center p-6">
              <div className="w-14 h-14 rounded-2xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center mb-3">
                <MessageSquare size={26} className="text-indigo-500" />
              </div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                Select a {audienceTab === 'buyer' ? 'buyer' : 'creator'} chat
              </h3>
              <p className="text-xs text-slate-500 dark:text-zinc-400 max-w-xs mt-1">
                Left list mein kisi bhi chat par click karke message padhein aur reply karein.
              </p>
            </div>
          ) : (
            <>
              <div className="px-4 py-3 bg-white dark:bg-zinc-900 border-b border-slate-200 dark:border-zinc-800 flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setSelectedThreadKey(null)}
                  className="md:hidden p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-zinc-800"
                  aria-label="Back to chat list"
                >
                  <ArrowLeft size={18} />
                </button>

                <div className="w-10 h-10 rounded-full bg-indigo-600 text-white font-bold flex items-center justify-center shrink-0">
                  {(activeThread.userName[0] || activeThread.userEmail[0] || 'B').toUpperCase()}
                </div>

                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                    {activeThread.userName}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-zinc-400 truncate">
                    {activeThread.userEmail}
                  </p>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-4 space-y-3">
                {activeThread.messages.map((msg) => {
                  const isAdmin = msg.sender_role === 'admin';
                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${isAdmin ? 'items-end' : 'items-start'}`}
                    >
                      <div
                        className={`max-w-[80%] sm:max-w-[70%] rounded-2xl px-3.5 py-2 text-sm break-words shadow-sm ${
                          isAdmin
                            ? 'bg-indigo-600 text-white rounded-br-sm'
                            : 'bg-white dark:bg-zinc-800 text-slate-900 dark:text-zinc-100 border border-slate-200 dark:border-zinc-700 rounded-bl-sm'
                        }`}
                      >
                        <p>{msg.message}</p>
                        <div
                          className={`flex items-center justify-end gap-1 mt-1 text-[10px] ${
                            isAdmin ? 'text-indigo-200' : 'text-slate-400 dark:text-zinc-500'
                          }`}
                        >
                          <span>
                            {new Date(msg.created_at).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                          {isAdmin && (
                            <CheckCheck
                              size={13}
                              className={msg.is_read ? 'text-sky-300' : 'text-indigo-200/70'}
                            />
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
                <div ref={bottomRef} />
              </div>

              <form
                onSubmit={handleSendReply}
                className="p-3 bg-white dark:bg-zinc-900 border-t border-slate-200 dark:border-zinc-800 flex items-center gap-2"
              >
                <input
                  type="text"
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder={`Reply to ${activeThread.userName}...`}
                  className="flex-1 rounded-xl bg-slate-100 dark:bg-zinc-800 border border-transparent focus:border-indigo-500/50 px-4 py-2.5 text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-zinc-500 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={!replyText.trim() || sending}
                  className="px-4 py-2.5 rounded-xl bg-indigo-600 text-white font-medium text-sm hover:bg-indigo-500 disabled:opacity-50 transition-colors flex items-center gap-1.5"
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
            </>
          )}
        </div>
      </div>
    </div>
  );
}
