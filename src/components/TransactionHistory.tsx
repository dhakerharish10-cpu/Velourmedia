import { useState, useEffect, useMemo, useCallback } from 'react';
import { useStore } from '../lib/store';
import { supabase } from '../lib/supabase';
import {
  CreditCard, Wallet, AlertTriangle, Loader2, Receipt,
} from 'lucide-react';

type TxFilter = 'all' | 'earning' | 'withdrawal' | 'chargeback';

interface UnifiedTransaction {
  id: string;
  type: 'earning' | 'withdrawal' | 'chargeback';
  badgeLabel: string;
  grossAmount: number;
  feeAmount: number;
  netAmount: number;
  profileName: string;
  linkOrNote: string;
  status?: string;
  date: string;
}

export function TransactionHistory() {
  const { user, profile } = useStore();
  const [filter, setFilter] = useState<TxFilter>('all');
  const [items, setItems] = useState<UnifiedTransaction[]>([]);
  const [loading, setLoading] = useState(true);

  const ownerId = user?.id || profile?.id || null;

  const loadTransactions = useCallback(async () => {
    if (!ownerId) {
      setItems([]);
      setLoading(false);
      return;
    }

    setLoading(true);

    const { data: ownedProfiles } = await supabase
      .from('profiles')
      .select('id, username, display_name')
      .or(`id.eq.${ownerId},owner_id.eq.${ownerId}`);

    const profileMap = new Map<string, { username?: string; display_name?: string }>();
    const creatorIdSet = new Set<string>([ownerId]);

    if (profile?.id) {
      creatorIdSet.add(profile.id);
      profileMap.set(profile.id, {
        username: profile.username,
        display_name: profile.display_name || undefined,
      });
    }

    for (const p of (ownedProfiles || []) as Array<{
      id: string;
      username?: string;
      display_name?: string;
    }>) {
      if (p.id) {
        creatorIdSet.add(p.id);
        profileMap.set(p.id, {
          username: p.username,
          display_name: p.display_name,
        });
      }
    }

    const creatorIds = Array.from(creatorIdSet);

    const [contentRes, purchRes, txRes, payoutsRes, chargebacksRes] = await Promise.all([
      supabase
        .from('content')
        .select('id, creator_id, title')
        .in('creator_id', creatorIds),
      supabase
        .from('purchases')
        .select('id, created_at, amount_paid, platform_fee, net_to_creator, payment_id, status, content:content(id, title, creator_id)')
        .order('created_at', { ascending: false }),
      supabase
        .from('transactions')
        .select('id, created_at, amount, platform_earnings, creator_earnings, raw_payload, content_id, creator_id, payment_id')
        .in('creator_id', creatorIds)
        .order('created_at', { ascending: false }),
      supabase
        .from('payouts')
        .select('*')
        .in('profile_id', creatorIds)
        .order('requested_at', { ascending: false }),
      supabase
        .from('chargebacks')
        .select('*')
        .in('creator_profile_id', creatorIds)
        .order('created_at', { ascending: false }),
    ]);

    const contentMap = new Map<string, { title: string; creator_id: string }>();
    for (const c of (contentRes.data || []) as Array<{ id: string; creator_id: string; title: string }>) {
      contentMap.set(c.id, { title: c.title, creator_id: c.creator_id });
    }

    const getProfileLabel = (id?: string) => {
      if (!id) return 'Creator';
      const p = profileMap.get(id);
      return p?.display_name || (p?.username ? `@${p.username}` : 'Creator');
    };

    const unified: UnifiedTransaction[] = [];
    const seen = new Set<string>();

    // 1. Earnings from purchases
    for (const p of (purchRes.data || []) as Array<Record<string, unknown>>) {
      const content = p.content as Record<string, unknown> | undefined;
      const contentCreatorId = content?.creator_id as string | undefined;
      if (!contentCreatorId || !creatorIdSet.has(contentCreatorId)) continue;
      if (p.status && p.status !== 'active' && p.status !== 'completed') continue;

      const pid = String(p.id);
      seen.add(pid);
      if (p.payment_id) seen.add(String(p.payment_id));

      const gross = Number(p.amount_paid || 0);
      const fee = Number(p.platform_fee || Math.round(gross * 0.3 * 100) / 100);
      const storedNet = Number(p.net_to_creator);
      const net =
        Number.isFinite(storedNet) && storedNet > 0
          ? storedNet
          : Math.round((gross - fee) * 100) / 100;

      unified.push({
        id: `sale-${pid}`,
        type: 'earning',
        badgeLabel: 'Sale',
        grossAmount: gross,
        feeAmount: fee,
        netAmount: net,
        profileName: getProfileLabel(contentCreatorId),
        linkOrNote: (content?.title as string) || 'Unlocked Post',
        date: String(p.created_at),
      });
    }

    // 2. Earnings from transactions fallback (deduped)
    for (const t of (txRes.data || []) as Array<Record<string, unknown>>) {
      const tid = String(t.id);
      const raw = t.raw_payload as Record<string, unknown> | undefined;
      const rawData = raw?.data as Record<string, unknown> | undefined;
      const paymentId = (t.payment_id as string) || (rawData?.id ? String(rawData.id) : null);

      if (seen.has(tid) || (paymentId && seen.has(paymentId))) continue;
      seen.add(tid);
      if (paymentId) seen.add(paymentId);

      let gross = Number(t.amount || 0);
      let fee = Number(t.platform_earnings || 0);
      let net = Number(t.creator_earnings || 0);

      if (gross === 0 || (fee === 0 && net === 0)) {
        const netAmount = rawData ? Number(rawData.net_amount || 0) : 0;
        const initialPrice = rawData ? Number(rawData.initial_price || 0) : 0;
        if (netAmount > 0) gross = netAmount;
        else if (initialPrice > 0) gross = initialPrice;
        if (fee === 0) fee = Math.round(gross * 0.3 * 100) / 100;
        if (net === 0) net = Math.round(gross * 0.7 * 100) / 100;
      }
      if (gross <= 0) continue;

      const contentInfo = t.content_id ? contentMap.get(String(t.content_id)) : undefined;
      const cId = (t.creator_id as string) || contentInfo?.creator_id;

      unified.push({
        id: `tx-${tid}`,
        type: 'earning',
        badgeLabel: 'Sale',
        grossAmount: gross,
        feeAmount: fee,
        netAmount: net,
        profileName: getProfileLabel(cId),
        linkOrNote: contentInfo?.title || (rawData?.title as string) || 'Unlocked Post',
        date: String(t.created_at),
      });
    }

    // 3. Withdrawals
    for (const pa of (payoutsRes.data || []) as Array<Record<string, unknown>>) {
      const amt = Number(pa.amount_usd || 0);
      const status = String(pa.status || 'pending');
      const withdrawFee = Number(pa.fee_usd || 0);

      unified.push({
        id: `payout-${String(pa.id)}`,
        type: 'withdrawal',
        badgeLabel: status === 'paid' ? 'Withdrawal • Paid' : `Withdrawal • ${status}`,
        grossAmount: amt,
        feeAmount: withdrawFee,
        netAmount: -amt,
        profileName: getProfileLabel(String(pa.profile_id)),
        linkOrNote: `Payout (${status})`,
        status,
        date: String(pa.requested_at || pa.created_at),
      });
    }

    // 4. Chargebacks / Disputes / Refunds
    if (!chargebacksRes.error && chargebacksRes.data) {
      for (const cb of chargebacksRes.data as Array<Record<string, unknown>>) {
        const gross = Number(cb.gross_amount || 0);
        const fee = Number(cb.fee_amount || 0);
        const deducted = Number(cb.deducted_amount || gross);
        const status = String(cb.status || 'deducted');
        const isWon = status === 'won';

        unified.push({
          id: `cb-${String(cb.id)}`,
          type: 'chargeback',
          badgeLabel:
            status === 'refunded'
              ? 'Refund'
              : status === 'won'
              ? 'Dispute Won'
              : 'Chargeback',
          grossAmount: gross,
          feeAmount: fee,
          netAmount: isWon ? 0 : -deducted,
          profileName: getProfileLabel(String(cb.creator_profile_id)),
          linkOrNote: `${cb.post_title ? `${String(cb.post_title)} • ` : ''}${String(cb.reason || 'Dispute / Refund')}`,
          status,
          date: String(cb.created_at),
        });
      }
    }

    unified.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
    setItems(unified);
    setLoading(false);
  }, [ownerId, profile?.id, profile?.username, profile?.display_name]);

  useEffect(() => {
    loadTransactions();
  }, [loadTransactions]);

  useEffect(() => {
    if (!ownerId) return;
    const channel = supabase
      .channel(`tx-history-realtime-${ownerId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'purchases' }, () => loadTransactions())
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'transactions' }, () => loadTransactions())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'payouts' }, () => loadTransactions())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'chargebacks' }, () => loadTransactions())
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [ownerId, loadTransactions]);

  const counts = useMemo(() => ({
    all: items.length,
    earning: items.filter((i) => i.type === 'earning').length,
    withdrawal: items.filter((i) => i.type === 'withdrawal').length,
    chargeback: items.filter((i) => i.type === 'chargeback').length,
  }), [items]);

  const filteredItems = useMemo(() => {
    if (filter === 'all') return items;
    return items.filter((i) => i.type === filter);
  }, [items, filter]);

  const formatDate = (iso: string) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleString('en-GB', {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
  };

  const tabs: { id: TxFilter; label: string }[] = [
    { id: 'all', label: 'All' },
    { id: 'earning', label: 'Earning' },
    { id: 'withdrawal', label: 'Withdrawal' },
    { id: 'chargeback', label: 'Chargeback' },
  ];

  return (
    <div className="rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 p-4 sm:p-5 shadow-sm">
      <div className="mb-4">
        <h2 className="text-lg font-bold text-slate-900 dark:text-white">Transactions</h2>
        <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
          All sales, withdrawals & chargebacks across your main and sub-creator profiles.
        </p>
      </div>

      {/* Filter Pills */}
      <div className="flex items-center gap-2 overflow-x-auto pb-2 mb-4 scrollbar-hide">
        {tabs.map((tab) => {
          const active = filter === tab.id;
          const isCbAlert = tab.id === 'chargeback' && counts.chargeback > 0;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`px-4 py-1.5 rounded-full text-xs sm:text-sm font-medium whitespace-nowrap transition-all flex items-center gap-1.5 ${
                active
                  ? tab.id === 'chargeback'
                    ? 'bg-rose-600 text-white shadow-sm'
                    : 'bg-indigo-600 text-white shadow-sm'
                  : 'bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300 hover:bg-slate-200 dark:hover:bg-zinc-700'
              }`}
            >
              {tab.label}
              {counts[tab.id] > 0 && (
                <span
                  className={`text-[11px] px-1.5 py-0.5 rounded-full font-semibold ${
                    active
                      ? 'bg-white/20 text-white'
                      : isCbAlert
                      ? 'bg-rose-100 text-rose-600 dark:bg-rose-500/20 dark:text-rose-400'
                      : 'bg-slate-200 dark:bg-zinc-700 text-slate-600 dark:text-zinc-300'
                  }`}
                >
                  {counts[tab.id]}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="py-12 flex items-center justify-center">
          <Loader2 size={24} className="animate-spin text-indigo-500" />
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="py-12 flex flex-col items-center justify-center text-center">
          <Receipt size={28} className="text-slate-300 dark:text-zinc-600 mb-2" />
          <p className="text-sm font-medium text-slate-700 dark:text-zinc-300">
            No {filter === 'all' ? 'transactions' : `${filter}s`} yet
          </p>
          <p className="text-xs text-slate-400 dark:text-zinc-500 mt-1">
            {filter === 'chargeback'
              ? 'No disputes or chargebacks on your account.'
              : 'Sales, payouts, and chargebacks across all profiles will show up here.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3 max-h-[540px] overflow-y-auto pr-1">
          {filteredItems.map((tx) => {
            const isEarning = tx.type === 'earning';
            const isChargeback = tx.type === 'chargeback';

            return (
              <div
                key={tx.id}
                className={`rounded-2xl p-4 border transition-colors ${
                  isChargeback
                    ? 'bg-rose-50/40 dark:bg-rose-950/15 border-rose-200/80 dark:border-rose-500/25'
                    : 'bg-slate-50/70 dark:bg-zinc-950/50 border-slate-200/80 dark:border-zinc-800'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-3">
                  <span
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold ${
                      isEarning
                        ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300'
                        : isChargeback
                        ? 'bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300'
                        : 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300'
                    }`}
                  >
                    {isEarning ? (
                      <CreditCard size={13} />
                    ) : isChargeback ? (
                      <AlertTriangle size={13} />
                    ) : (
                      <Wallet size={13} />
                    )}
                    {tx.badgeLabel}
                  </span>

                  <span
                    className={`text-base font-bold ${
                      isEarning
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : isChargeback
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-slate-900 dark:text-white'
                    }`}
                  >
                    {tx.netAmount > 0
                      ? `+$${tx.netAmount.toFixed(2)}`
                      : tx.netAmount < 0
                      ? `-$${Math.abs(tx.netAmount).toFixed(2)}`
                      : '$0.00'}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-sm">
                  <div>
                    <p className="text-[11px] text-slate-400 dark:text-zinc-500">Amount</p>
                    <p className="font-semibold text-slate-900 dark:text-white">
                      ${tx.grossAmount.toFixed(2)}
                    </p>
                  </div>

                  <div>
                    <p className="text-[11px] text-slate-400 dark:text-zinc-500">Fee</p>
                    <p className="text-slate-600 dark:text-zinc-300">
                      ${tx.feeAmount.toFixed(2)}
                    </p>
                  </div>

                  <div className="min-w-0">
                    <p className="text-[11px] text-slate-400 dark:text-zinc-500">Profile</p>
                    <p className="font-medium text-slate-800 dark:text-zinc-200 truncate">
                      {tx.profileName}
                    </p>
                  </div>

                  <div className="min-w-0">
                    <p className="text-[11px] text-slate-400 dark:text-zinc-500">
                      {isChargeback ? 'Dispute / Post' : 'Link'}
                    </p>
                    <p className="text-slate-700 dark:text-zinc-300 truncate">
                      {tx.linkOrNote}
                    </p>
                  </div>

                  <div className="col-span-2 pt-0.5">
                    <p className="text-[11px] text-slate-400 dark:text-zinc-500">Date</p>
                    <p className="text-xs text-slate-600 dark:text-zinc-400">
                      {formatDate(tx.date)}
                    </p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
