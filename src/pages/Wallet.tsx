import { useState, useEffect, useCallback, useMemo } from 'react';
import { useStore } from '../lib/store';
import { supabase } from '../lib/supabase';
import {
  Wallet as WalletIcon,
  Banknote,
  ShoppingBag,
  Loader2,
  RefreshCw,
  ShieldCheck,
  ShieldAlert,
  Clock,
  CheckCircle2,
  XCircle,
  X,
  Landmark,
  CreditCard,
  AlertTriangle,
  ArrowUpRight,
  Info,
} from 'lucide-react';
import type { Payout } from '../lib/types';

type FilterPill = 'All' | 'Earning' | 'Withdrawal' | 'Chargeback';

interface SaleRow {
  id: string;
  date: string;
  title: string;
  gross_amount: number;
  creator_earnings: number;
  is_cleared: boolean;
}

interface ChargebackRow {
  id: string;
  date: string;
  title: string;
  deducted: number;
  status: string;
}

const HOLD_DAYS = 7;
const MIN_PAYOUT_USD = 30;

function maskAccountNumber(num: string): string {
  if (!num || num.length <= 4) return num;
  return `••••${num.slice(-4)}`;
}

function isSaleCleared(isoDate: string): boolean {
  const saleTime = new Date(isoDate).getTime();
  const clearTime = saleTime + HOLD_DAYS * 24 * 60 * 60 * 1000;
  return Date.now() >= clearTime;
}

export function WalletPage() {
  const {
    user,
    profile,
    profiles,
    balances,
    bankDetails,
    payouts,
    requestPayout,
    refreshBalances,
    refreshPayouts,
    refreshBankDetails,
    addToast,
  } = useStore();

  const [filter, setFilter] = useState<FilterPill>('All');
  const [sales, setSales] = useState<SaleRow[]>([]);
  const [chargebacks, setChargebacks] = useState<ChargebackRow[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  // Withdraw Modal State
  const [showWithdrawModal, setShowWithdrawModal] = useState(false);
  const [withdrawAmount, setWithdrawAmount] = useState('');
  const [selectedMethod, setSelectedMethod] = useState<'bank' | 'upi'>('bank');
  const [submittingPayout, setSubmittingPayout] = useState(false);

  const ownerId = user?.id || profile?.id || null;

  const savedUpi = useMemo(() => {
    if (profile?.upi_id && profile.upi_id.trim()) return profile.upi_id.trim();
    const found = profiles.find((p) => p.upi_id && p.upi_id.trim().length > 0);
    return found?.upi_id?.trim() || '';
  }, [profile?.upi_id, profiles]);

  const hasBank = Boolean(bankDetails?.bank_account_number && bankDetails.bank_account_number.trim());
  const hasUpi = Boolean(savedUpi && savedUpi.includes('@'));
  const hasAnyMethod = hasBank || hasUpi;

  const kycStatus = balances?.kyc_status || profile?.kyc_status || 'not_submitted';
  const kycSkipped = Boolean(balances?.kyc_skipped || profile?.kyc_skipped);
  const isKycCleared = kycStatus === 'approved' || kycSkipped;

  // Fallback calculation from loaded sales if RPC returns 0 while sales exist
  const computed = useMemo(() => {
    let pendingSales = 0;
    let clearedSales = 0;
    for (const s of sales) {
      if (s.is_cleared) clearedSales += s.creator_earnings;
      else pendingSales += s.creator_earnings;
    }
    const cbTotal = chargebacks.reduce((sum, cb) => sum + cb.deducted, 0);
    const paidOut = payouts
      .filter((p) => p.status === 'paid')
      .reduce((sum, p) => sum + Number(p.amount_usd || 0), 0);
    const processingTotal = payouts
      .filter((p) => p.status === 'pending' || p.status === 'processing')
      .reduce((sum, p) => sum + Number(p.amount_usd || 0), 0);

    const availableTotal = Math.max(0, clearedSales - cbTotal - paidOut - processingTotal);
    const lifetimeTotal = pendingSales + clearedSales - cbTotal;

    return {
      pending: Math.round(pendingSales * 100) / 100,
      available: Math.round(availableTotal * 100) / 100,
      processing: Math.round(processingTotal * 100) / 100,
      paidOut: Math.round(paidOut * 100) / 100,
      lifetime: Math.round(lifetimeTotal * 100) / 100,
      chargebacks: Math.round(cbTotal * 100) / 100,
    };
  }, [sales, payouts, chargebacks]);

  const useFallback = sales.length > 0 && Number(balances?.lifetime_balance ?? 0) === 0;

  const available = useFallback ? computed.available : Number(balances?.available_balance ?? 0);
  const pending = useFallback ? computed.pending : Number(balances?.pending_balance ?? 0);
  const processing = useFallback ? computed.processing : Number(balances?.total_pending_payouts ?? 0);
  const totalPaidOut = useFallback ? computed.paidOut : Number(balances?.total_paid_out ?? 0);
  const lifetime = useFallback ? computed.lifetime : Number(balances?.lifetime_balance ?? 0);
  const totalChargebacks = useFallback ? computed.chargebacks : Number(balances?.total_chargebacks ?? 0);

  const canWithdrawNow = isKycCleared && hasAnyMethod && available >= MIN_PAYOUT_USD;

  const loadHistory = useCallback(async () => {
    if (!ownerId) return;

    const { data: ownedProfiles } = await supabase
      .from('profiles')
      .select('id')
      .or(`id.eq.${ownerId},owner_id.eq.${ownerId}`);

    const creatorIdSet = new Set<string>([ownerId]);
    if (profile?.id) creatorIdSet.add(profile.id);
    for (const p of (ownedProfiles || []) as Array<{ id: string }>) {
      if (p.id) creatorIdSet.add(p.id);
    }
    const creatorIds = Array.from(creatorIdSet);

    const [purchRes, cbRes] = await Promise.all([
      supabase
        .from('purchases')
        .select('id, created_at, amount_paid, net_to_creator, status, content:content(id, title, creator_id)')
        .in('status', ['active', 'completed'])
        .order('created_at', { ascending: false }),
      supabase
        .from('chargebacks')
        .select('*')
        .in('creator_profile_id', creatorIds)
        .order('created_at', { ascending: false }),
    ]);

    const saleRows: SaleRow[] = [];
    for (const p of (purchRes.data || []) as Array<Record<string, unknown>>) {
      const content = p.content as Record<string, unknown> | undefined;
      const contentCreatorId = content?.creator_id as string | undefined;
      if (!contentCreatorId || !creatorIdSet.has(contentCreatorId)) continue;

      const gross = Number(p.amount_paid || 0);
      const storedNet = Number(p.net_to_creator);
      const creatorEarnings =
        Number.isFinite(storedNet) && storedNet > 0
          ? storedNet
          : Math.round(gross * 0.7 * 100) / 100;

      const dateStr = String(p.created_at);

      saleRows.push({
        id: String(p.id),
        date: dateStr,
        title: (content?.title as string) || 'Content Unlock',
        gross_amount: gross,
        creator_earnings: creatorEarnings,
        is_cleared: isSaleCleared(dateStr),
      });
    }

    const cbRows: ChargebackRow[] = [];
    if (!cbRes.error && cbRes.data) {
      for (const cb of cbRes.data as Array<Record<string, unknown>>) {
        const status = String(cb.status || 'deducted');
        const deducted = Number(cb.deducted_amount || 0);
        cbRows.push({
          id: String(cb.id),
          date: String(cb.created_at),
          title: `${cb.post_title ? `${String(cb.post_title)} • ` : ''}${String(cb.reason || 'Dispute / Refund')}`,
          deducted: status === 'won' ? 0 : deducted,
          status,
        });
      }
    }

    setSales(saleRows);
    setChargebacks(cbRows);
  }, [ownerId, profile?.id]);

  const handleRefreshAll = useCallback(async () => {
    setRefreshing(true);
    await Promise.all([refreshBalances(), refreshPayouts(), refreshBankDetails(), loadHistory()]);
    setRefreshing(false);
  }, [refreshBalances, refreshPayouts, refreshBankDetails, loadHistory]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  useEffect(() => {
    if (!ownerId) return;
    const channel = supabase
      .channel('wallet-live-updates')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'purchases' }, () => {
        refreshBalances();
        loadHistory();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'payouts' }, () => {
        refreshBalances();
        refreshPayouts();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'chargebacks' }, () => {
        refreshBalances();
        loadHistory();
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [ownerId, refreshBalances, refreshPayouts, loadHistory]);

  const openWithdrawModal = () => {
    if (!isKycCleared) {
      addToast('Please complete KYC verification first in the KYC & Payout Settings tab.', 'error');
      return;
    }
    if (!hasAnyMethod) {
      addToast('Please add your Bank Account or UPI ID in KYC & Payout Settings first.', 'error');
      return;
    }
    if (available < MIN_PAYOUT_USD) {
      addToast(`Minimum withdrawal is $${MIN_PAYOUT_USD.toFixed(2)}. Available: $${available.toFixed(2)}`, 'error');
      return;
    }

    const preferred = profile?.preferred_payout_method === 'upi' ? 'upi' : 'bank';
    if (preferred === 'upi' && hasUpi) {
      setSelectedMethod('upi');
    } else if (hasBank) {
      setSelectedMethod('bank');
    } else {
      setSelectedMethod('upi');
    }

    setWithdrawAmount(available.toFixed(2));
    setShowWithdrawModal(true);
  };

  const handleSubmitWithdraw = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseFloat(withdrawAmount);
    if (!Number.isFinite(parsed) || parsed < MIN_PAYOUT_USD) {
      addToast(`Minimum withdrawal amount is $${MIN_PAYOUT_USD.toFixed(2)}.`, 'error');
      return;
    }
    if (parsed > available) {
      addToast(`Amount exceeds available balance ($${available.toFixed(2)}).`, 'error');
      return;
    }
    if (selectedMethod === 'bank' && !hasBank) {
      addToast('Please save your bank details first.', 'error');
      return;
    }
    if (selectedMethod === 'upi' && !hasUpi) {
      addToast('Please save a valid UPI ID first.', 'error');
      return;
    }

    setSubmittingPayout(true);
    const { error } = await requestPayout(parsed, selectedMethod);
    setSubmittingPayout(false);

    if (error) {
      addToast(error, 'error');
      return;
    }

    setShowWithdrawModal(false);
    setWithdrawAmount('');
    await loadHistory();
  };

  const filters: FilterPill[] = ['All', 'Earning', 'Withdrawal', 'Chargeback'];

  const timeline = useMemo(() => {
    const items = [
      ...sales.map((s) => ({
        id: `sale-${s.id}`,
        type: 'Earning' as const,
        amount: s.creator_earnings,
        gross: s.gross_amount,
        date: s.date,
        title: s.title,
        status: s.is_cleared ? 'available' : 'hold',
        payout: null as Payout | null,
      })),
      ...payouts.map((p) => ({
        id: `payout-${p.id}`,
        type: 'Withdrawal' as const,
        amount: Number(p.amount_usd || 0),
        gross: Number(p.amount_usd || 0),
        date: p.requested_at,
        title:
          p.payout_method === 'upi'
            ? `UPI Payout (${p.payout_details?.upi_id || 'UPI'})`
            : `Bank Payout (${p.payout_details?.bank_name || 'Bank'} ${maskAccountNumber(
                p.payout_details?.bank_account_number || ''
              )})`,
        status: p.status,
        payout: p,
      })),
      ...chargebacks.map((cb) => ({
        id: `cb-${cb.id}`,
        type: 'Chargeback' as const,
        amount: cb.deducted,
        gross: cb.deducted,
        date: cb.date,
        title: cb.title,
        status: cb.status,
        payout: null as Payout | null,
      })),
    ];

    items.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
    return items;
  }, [sales, payouts, chargebacks]);

  const filtered = filter === 'All' ? timeline : timeline.filter((t) => t.type === filter);

  return (
    <div className="space-y-6 max-w-3xl">
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white uppercase">
            Wallet
          </h1>
          <p className="text-sm text-slate-500 dark:text-zinc-400 mt-1">
            Track your 70% creator earnings, 7-day hold status, and payouts.
          </p>
        </div>
        <button
          type="button"
          onClick={handleRefreshAll}
          disabled={refreshing}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium text-slate-600 dark:text-zinc-300 bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 hover:bg-slate-50 dark:hover:bg-zinc-800 transition-colors"
        >
          <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} />
          Refresh
        </button>
      </div>

      {/* Main Balance & Withdraw Card */}
      <div className="rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 p-6 shadow-sm space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-xl bg-emerald-500/10 flex items-center justify-center shrink-0">
              <WalletIcon size={22} className="text-emerald-600 dark:text-emerald-400" />
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                Available to Withdraw
              </p>
              <p className="text-4xl font-bold tracking-tight text-slate-900 dark:text-white mt-0.5">
                ${available.toFixed(2)}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={openWithdrawModal}
            className={`px-5 py-2.5 rounded-full font-semibold text-sm transition-colors inline-flex items-center gap-2 shadow-sm ${
              canWithdrawNow
                ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                : 'bg-slate-100 dark:bg-zinc-800 text-slate-500 dark:text-zinc-400 hover:bg-slate-200 dark:hover:bg-zinc-700'
            }`}
          >
            <Banknote size={16} />
            Request Payout
          </button>
        </div>

        {/* 3 Secondary Balance Metrics */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
          <div className="rounded-xl bg-slate-50 dark:bg-zinc-800/60 border border-slate-200/70 dark:border-zinc-700/60 p-3.5">
            <div className="flex items-center gap-1.5 text-xs font-medium text-amber-600 dark:text-amber-400">
              <Clock size={13} />
              Pending (7-Day Hold)
            </div>
            <p className="text-xl font-bold text-slate-900 dark:text-white mt-1">
              ${pending.toFixed(2)}
            </p>
            <p className="text-[11px] text-slate-400 dark:text-zinc-500 mt-0.5">
              Unlocks 7 days after sale
            </p>
          </div>

          <div className="rounded-xl bg-slate-50 dark:bg-zinc-800/60 border border-slate-200/70 dark:border-zinc-700/60 p-3.5">
            <div className="flex items-center gap-1.5 text-xs font-medium text-indigo-600 dark:text-indigo-400">
              <ArrowUpRight size={13} />
              Processing Payouts
            </div>
            <p className="text-xl font-bold text-slate-900 dark:text-white mt-1">
              ${processing.toFixed(2)}
            </p>
            <p className="text-[11px] text-slate-400 dark:text-zinc-500 mt-0.5">
              Awaiting transfer
            </p>
          </div>

          <div className="rounded-xl bg-slate-50 dark:bg-zinc-800/60 border border-slate-200/70 dark:border-zinc-700/60 p-3.5">
            <div className="flex items-center gap-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 size={13} />
              Total Paid Out
            </div>
            <p className="text-xl font-bold text-slate-900 dark:text-white mt-1">
              ${totalPaidOut.toFixed(2)}
            </p>
            <p className="text-[11px] text-slate-400 dark:text-zinc-500 mt-0.5">
              Completed transfers
            </p>
          </div>
        </div>

        {/* Payout Eligibility Status Strip */}
        <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50/70 dark:bg-zinc-800/40 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            {isKycCleared ? (
              <ShieldCheck size={15} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
            ) : (
              <ShieldAlert size={15} className="text-amber-500 shrink-0" />
            )}
            <span className="text-slate-600 dark:text-zinc-300">
              {!isKycCleared
                ? kycStatus === 'pending'
                  ? 'KYC verification is in review — withdrawals unlock once approved.'
                  : 'Complete KYC verification in the KYC & Payout Settings tab to withdraw.'
                : !hasAnyMethod
                ? 'Add your Bank Account or UPI ID in KYC & Payout Settings to withdraw.'
                : available < MIN_PAYOUT_USD
                ? `Minimum withdrawal is $${MIN_PAYOUT_USD.toFixed(2)}. You need $${(
                    MIN_PAYOUT_USD - available
                  ).toFixed(2)} more in Available Balance.`
                : `Ready to withdraw via ${
                    profile?.preferred_payout_method === 'upi' && hasUpi
                      ? `UPI (${savedUpi})`
                      : hasBank
                      ? `${bankDetails?.bank_name} (${maskAccountNumber(bankDetails?.bank_account_number || '')})`
                      : `UPI (${savedUpi})`
                  }.`}
            </span>
          </div>
          <span className="text-[11px] font-medium text-slate-400 dark:text-zinc-500 shrink-0">
            Min $30 • 7-day hold
          </span>
        </div>
      </div>

      {/* Lifetime Earnings Summary */}
      <div className="rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 p-5 shadow-sm flex items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
            Lifetime Net Earnings (70% Share)
          </p>
          <p className="text-2xl font-bold text-slate-900 dark:text-white mt-1">
            {lifetime < 0 ? '-' : ''}${Math.abs(lifetime).toFixed(2)}
          </p>
          {totalChargebacks > 0 && (
            <p className="text-xs text-rose-500 dark:text-rose-400 mt-1">
              Includes -${totalChargebacks.toFixed(2)} in chargebacks / refunds
            </p>
          )}
        </div>
        <span className="text-xs font-medium text-slate-500 dark:text-zinc-400 shrink-0">
          {sales.length} total {sales.length === 1 ? 'sale' : 'sales'}
        </span>
      </div>

      {/* Activity & Payout History */}
      <div className="rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 p-5 shadow-sm">
        <h3 className="text-base font-semibold text-slate-900 dark:text-white mb-4">
          Earnings & Payout History
        </h3>

        <div className="flex flex-wrap gap-2 mb-4">
          {filters.map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-medium transition-all flex items-center gap-1.5 ${
                filter === f
                  ? f === 'Chargeback'
                    ? 'bg-rose-600 text-white'
                    : f === 'Withdrawal'
                    ? 'bg-indigo-600 text-white'
                    : 'bg-emerald-600 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700'
              }`}
            >
              {f}
              {f === 'Withdrawal' && payouts.length > 0 && (
                <span
                  className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold ${
                    filter === f
                      ? 'bg-white/20 text-white'
                      : 'bg-indigo-100 text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-400'
                  }`}
                >
                  {payouts.length}
                </span>
              )}
              {f === 'Chargeback' && chargebacks.length > 0 && (
                <span
                  className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold ${
                    filter === f
                      ? 'bg-white/20 text-white'
                      : 'bg-rose-100 text-rose-600 dark:bg-rose-500/20 dark:text-rose-400'
                  }`}
                >
                  {chargebacks.length}
                </span>
              )}
            </button>
          ))}
        </div>

        {filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 text-center">
            <ShoppingBag size={28} className="text-slate-300 dark:text-zinc-600 mb-2" />
            <p className="text-sm text-slate-400 dark:text-zinc-500">
              {filter === 'Chargeback'
                ? 'No chargebacks or refunds on your account.'
                : filter === 'Withdrawal'
                ? 'No payout requests yet.'
                : 'No sales yet. Your earnings will appear here in real time.'}
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {filtered.map((t) => (
              <div
                key={t.id}
                className={`rounded-xl border px-4 py-3 transition-colors ${
                  t.type === 'Chargeback'
                    ? 'border-rose-200/80 dark:border-rose-500/25 bg-rose-50/40 dark:bg-rose-950/15'
                    : 'border-slate-100 dark:border-zinc-800 hover:bg-slate-50 dark:hover:bg-zinc-800/50'
                }`}
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`px-2 py-0.5 rounded-full text-xs font-medium shrink-0 ${
                        t.type === 'Withdrawal'
                          ? 'bg-indigo-100 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-400'
                          : t.type === 'Chargeback'
                          ? 'bg-rose-100 text-rose-600 dark:bg-rose-500/20 dark:text-rose-400'
                          : 'bg-emerald-100 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-400'
                      }`}
                    >
                      {t.type === 'Chargeback' && t.status === 'refunded' ? 'Refund' : t.type}
                    </span>

                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-800 dark:text-zinc-200 truncate">
                        {t.title}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 mt-0.5 text-xs text-slate-400 dark:text-zinc-500">
                        <span>{new Date(t.date).toLocaleDateString()}</span>

                        {t.type === 'Withdrawal' && (
                          <PayoutStatusBadge status={t.status} />
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <span
                      className={`text-sm font-semibold ${
                        t.type === 'Chargeback'
                          ? 'text-rose-600 dark:text-rose-400'
                          : t.type === 'Withdrawal'
                          ? t.status === 'rejected'
                            ? 'text-slate-400 line-through'
                            : 'text-slate-800 dark:text-zinc-200'
                          : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    >
                      {t.type === 'Earning' ? '+' : '-'}${t.amount.toFixed(2)}
                    </span>
                    {t.type === 'Earning' && (
                      <p className="text-[11px] text-slate-400 dark:text-zinc-500">
                        of ${t.gross.toFixed(2)}
                      </p>
                    )}
                  </div>
                </div>

                {/* Extra payout details (UTR / Rejection Reason) */}
                {t.type === 'Withdrawal' && t.payout && (
                  <>
                    {t.payout.status === 'paid' && t.payout.reference_id && (
                      <div className="mt-2 pt-2 border-t border-slate-100 dark:border-zinc-800/80 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="text-emerald-600 dark:text-emerald-400 font-medium flex items-center gap-1">
                          <CheckCircle2 size={12} /> Paid on{' '}
                          {t.payout.processed_at
                            ? new Date(t.payout.processed_at).toLocaleDateString()
                            : '—'}
                        </span>
                        <span className="font-mono text-slate-500 dark:text-zinc-400">
                          Ref: {t.payout.reference_id}
                        </span>
                      </div>
                    )}
                    {t.payout.status === 'rejected' && (
                      <div className="mt-2 pt-2 border-t border-rose-100 dark:border-rose-500/20 flex items-start gap-1.5 text-xs text-rose-600 dark:text-rose-400">
                        <XCircle size={13} className="shrink-0 mt-0.5" />
                        <span>
                          Rejected: {t.payout.rejection_reason || 'Details could not be verified'}. Amount returned to your Available Balance.
                        </span>
                      </div>
                    )}
                  </>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Request Payout Modal */}
      {showWithdrawModal && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs p-0 sm:p-4"
          onClick={() => !submittingPayout && setShowWithdrawModal(false)}
        >
          <div
            className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 p-6 shadow-2xl space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/10 flex items-center justify-center shrink-0">
                  <Banknote size={20} className="text-emerald-600 dark:text-emerald-400" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    Request Payout
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-zinc-400">
                    Available balance: <span className="font-semibold text-emerald-600 dark:text-emerald-400">${available.toFixed(2)}</span>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => !submittingPayout && setShowWithdrawModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSubmitWithdraw} className="space-y-4">
              {/* Amount Input */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">
                    Amount (USD)
                  </label>
                  <button
                    type="button"
                    onClick={() => setWithdrawAmount(available.toFixed(2))}
                    className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
                  >
                    Max (${available.toFixed(2)})
                  </button>
                </div>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 font-semibold">
                    $
                  </span>
                  <input
                    type="number"
                    step="0.01"
                    min={MIN_PAYOUT_USD}
                    max={available}
                    value={withdrawAmount}
                    onChange={(e) => setWithdrawAmount(e.target.value)}
                    placeholder="30.00"
                    required
                    className="w-full rounded-xl bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 pl-8 pr-4 py-3 text-base font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                  />
                </div>
                <p className="text-[11px] text-slate-400 dark:text-zinc-500 mt-1">
                  Minimum payout amount: $30.00 USD
                </p>
              </div>

              {/* Method Selector */}
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-zinc-400 mb-1.5">
                  Receive Via
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={!hasBank}
                    onClick={() => setSelectedMethod('bank')}
                    className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs font-semibold border transition-all disabled:opacity-40 ${
                      selectedMethod === 'bank'
                        ? 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-300 border-indigo-500/40'
                        : 'bg-slate-50 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300 border-slate-200 dark:border-zinc-700'
                    }`}
                  >
                    <Landmark size={15} />
                    Bank Transfer
                  </button>
                  <button
                    type="button"
                    disabled={!hasUpi}
                    onClick={() => setSelectedMethod('upi')}
                    className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs font-semibold border transition-all disabled:opacity-40 ${
                      selectedMethod === 'upi'
                        ? 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-300 border-indigo-500/40'
                        : 'bg-slate-50 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300 border-slate-200 dark:border-zinc-700'
                    }`}
                  >
                    <CreditCard size={15} />
                    UPI ID
                  </button>
                </div>
              </div>

              {/* Saved Destination Preview */}
              <div className="rounded-xl bg-slate-50 dark:bg-zinc-800/60 border border-slate-200 dark:border-zinc-700/80 p-3.5 text-xs space-y-1">
                {selectedMethod === 'bank' && bankDetails ? (
                  <>
                    <p className="font-semibold text-slate-900 dark:text-white">
                      {bankDetails.bank_name}
                    </p>
                    <p className="text-slate-600 dark:text-zinc-300">
                      {bankDetails.account_holder_name}
                    </p>
                    <p className="font-mono text-slate-500 dark:text-zinc-400">
                      A/C: {maskAccountNumber(bankDetails.bank_account_number)} • {bankDetails.ifsc_code}
                    </p>
                  </>
                ) : selectedMethod === 'upi' && savedUpi ? (
                  <>
                    <p className="font-semibold text-slate-900 dark:text-white">UPI Transfer</p>
                    <p className="font-mono text-slate-600 dark:text-zinc-300">{savedUpi}</p>
                  </>
                ) : (
                  <p className="text-amber-600 dark:text-amber-400 flex items-center gap-1.5">
                    <AlertTriangle size={14} /> No details saved for this method.
                  </p>
                )}
              </div>

              <div className="flex items-start gap-2 text-[11px] text-slate-400 dark:text-zinc-500">
                <Info size={13} className="shrink-0 mt-0.5" />
                <span>
                  Once submitted, the requested amount moves to Processing while our team completes the transfer (1–3 business days).
                </span>
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={submittingPayout}
                  onClick={() => setShowWithdrawModal(false)}
                  className="px-4 py-2.5 rounded-xl text-xs font-semibold text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingPayout}
                  className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
                >
                  {submittingPayout ? (
                    <>
                      <Loader2 size={14} className="animate-spin" />
                      Submitting...
                    </>
                  ) : (
                    <>
                      <CheckCircle2 size={14} />
                      Confirm Payout
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

function PayoutStatusBadge({ status }: { status: string }) {
  if (status === 'paid') {
    return (
      <span className="px-1.5 py-0.2 rounded-md text-[11px] font-medium bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-400">
        Paid
      </span>
    );
  }
  if (status === 'rejected') {
    return (
      <span className="px-1.5 py-0.2 rounded-md text-[11px] font-medium bg-rose-50 text-rose-600 dark:bg-rose-500/10 dark:text-rose-400">
        Rejected
      </span>
    );
  }
  return (
    <span className="px-1.5 py-0.2 rounded-md text-[11px] font-medium bg-amber-50 text-amber-600 dark:bg-amber-500/10 dark:text-amber-400 capitalize">
      {status}
    </span>
  );
}
