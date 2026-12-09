import { useState, useEffect, useMemo } from 'react';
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
  netAmount: number; // + for earning, - for withdrawal/chargeback
  profileName: string;
  linkOrNote: string;
  status?: string;
  date: string;
}

interface TransactionHistoryProps {
  onChargebackTotalChange?: (totalDeducted: number) => void;
}

export function TransactionHistory({ onChargebackTotalChange }: TransactionHistoryProps = {}) {
  const { profiles } = useStore();
  const [filter, setFilter] = useState<TxFilter>('all');
  const [items, setItems] = useState<UnifiedTransaction[]>([]);
  const [loading, setLoading] = useState(true);

  const profileKey = useMemo(
    () => profiles.map((p) => p.id).sort().join(','),
    [profiles]
  );

  useEffect(() => {
    if (!profiles.length) {
      setItems([]);
      setLoading(false);
      return;
    }

    let active = true;

    const loadTransactions = async () => {
      setLoading(true);
      const profileIds = profiles.map((p) => p.id);
      const profileMap = new Map(profiles.map((p) => [p.id, p]));

      const [contentRes, payoutsRes, chargebacksRes] = await Promise.all([
        supabase
          .from('content')
          .select('id, creator_id, title')
          .in('creator_id', profileIds),
        supabase
          .from('payouts')
          .select('*')
          .in('profile_id', profileIds)
          .order('requested_at', { ascending: false }),
        supabase
          .from('chargebacks')
          .select('*')
          .in('creator_profile_id', profileIds)
          .order('created_at', { ascending: false }),
      ]);

      const contents = (contentRes.data || []) as Array<{
        id: string;
        creator_id: string;
        title: string;
      }>;
      const contentMap = new Map(contents.map((c) => [c.id, c]));
      const contentIds = contents.map((c) => c.id);

      let purchasesData: Array<Record<string, unknown>> = [];
      if (contentIds.length > 0) {
        const puRes = await supabase
          .from('purchases')
          .select('*')
          .in('content_id', contentIds)
          .order('created_at', { ascending: false });
        purchasesData = (puRes.data || []) as Array<Record<string, unknown>>;
      }

      const unified: UnifiedTransaction[] = [];

      // 1. Earnings (Main + sabhi sub-creators ki sales)
      for (const pu of purchasesData) {
        const contentId = pu.content_id as string | undefined;
        const post = contentId ? contentMap.get(contentId) : undefined;
        const prof = post ? profileMap.get(post.creator_id) : undefined;
        const gross = Number(pu.amount_paid || 0);
        const fee = Number(pu.platform_fee || Math.round(gross * 0.3 * 100) / 100);
        const net = Number(pu.net_to_creator || Math.round((gross - fee) * 100) / 100);

        unified.push({
          id: `sale-${String(pu.id)}`,
          type: 'earning',
          badgeLabel: 'Sale',
          grossAmount: gross,
          feeAmount: fee,
          netAmount: net,
          profileName: prof?.display_name || (prof?.username ? `@${prof.username}` : 'Creator'),
          linkOrNote: post?.title || 'Unlocked Post',
          date: String(pu.created_at),
        });
      }

      // 2. Withdrawals
      for (const pa of (payoutsRes.data || []) as Array<Record<string, unknown>>) {
        const prof = profileMap.get(String(pa.profile_id));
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
          profileName: prof?.display_name || (prof?.username ? `@${prof.username}` : 'Creator'),
          linkOrNote: `Payout (${status})`,
          status,
          date: String(pa.requested_at || pa.created_at),
        });
      }

      // 3. Chargebacks / Disputes
      let totalChargebackDeducted = 0;
      if (!chargebacksRes.error && chargebacksRes.data) {
        for (const cb of chargebacksRes.data as Array<Record<string, unknown>>) {
          const prof = profileMap.get(String(cb.creator_profile_id));
          const gross = Number(cb.gross_amount || 0);
          const fee = Number(cb.fee_amount || 0);
          const deducted = Number(cb.deducted_amount || gross);
          const status = String(cb.status || 'deducted');

          if (status === 'deducted' || status === 'refunded') {
            totalChargebackDeducted += deducted;
          }

          unified.push({
            id: `cb-${String(cb.id)}`,
            type: 'chargeback',
            badgeLabel: status === 'refunded' ? 'Refund' : 'Chargeback',
            grossAmount: gross,
            feeAmount: fee,
            netAmount: -deducted,
            profileName: prof?.display_name || (prof?.username ? `@${prof.username}` : 'Creator'),
            linkOrNote: String(cb.post_title || cb.reason || 'Dispute / Refund'),
            status,
            date: String(cb.created_at),
          });
        }
      }

      unified.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

      if (!active) return;
      setItems(unified);
      onChargebackTotalChange?.(totalChargebackDeducted);
      setLoading(false);
    };

    loadTransactions();

    return () => {
      active = false;
    };
  }, [profileKey, profiles, onChargebackTotalChange]);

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
      <div className="flex items-center justify-between mb-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">Transactions</h2>
          <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
            All earnings, withdrawals & chargebacks across your main and sub-creator profiles
          </p>
        </div>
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
                  className={`text-[11px] px-1.5 py-0.2 rounded-full font-semibold ${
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

      {/* Transaction Cards */}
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
              ? 'Great news — koi dispute ya chargeback nahi laga hai.'
              : 'Sales, payouts aur chargebacks yahan real-time show honge.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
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
                {/* Top Row: Badge + Net Amount */}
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
                    {tx.netAmount >= 0
                      ? `+$${tx.netAmount.toFixed(2)}`
                      : `-$${Math.abs(tx.netAmount).toFixed(2)}`}
                  </span>
                </div>

                {/* Details Grid (2 columns like reference UI) */}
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
