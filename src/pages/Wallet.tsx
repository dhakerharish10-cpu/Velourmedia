import { useStore } from '../lib/store';
import { supabase } from '../lib/supabase';
import {
  Wallet as WalletIcon,
  Banknote,
  ShoppingBag,
  Loader2,
  ExternalLink,
  RefreshCw,
  ShieldCheck,
  X,
  Landmark,
} from 'lucide-react';
import { useState, useEffect, useCallback, useMemo, Component, type ErrorInfo, type ReactNode } from 'react';
import { Elements, PayoutsSession, WithdrawElement } from '@whop/embedded-components-react-js';
import { loadWhopElements } from '@whop/embedded-components-vanilla-js';

class WithdrawErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[wallet] Whop withdraw widget crashed:', error, info.componentStack);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="rounded-xl border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10 p-4 text-sm text-amber-700 dark:text-amber-300">
          The secure withdraw form could not be loaded. Use the secure Whop page below to manage your payout method — your balance is unaffected.
        </div>
      );
    }
    return this.props.children;
  }
}

type FilterPill = 'All' | 'Earning' | 'Withdrawal' | 'Chargeback';

interface SaleRow {
  id: string;
  date: string;
  title: string | null;
  amount: number;
  creator_earnings: number;
}

interface ChargebackRow {
  id: string;
  date: string;
  title: string;
  deducted: number;
  status: string;
}

interface WhopWalletState {
  connected: boolean;
  whop_company_id?: string;
  available: number;
  pending: number;
  reserve: number;
  total: number;
}

export function WalletPage() {
  const { user, profile, payouts, addToast } = useStore();
  const [filter, setFilter] = useState<FilterPill>('All');
  const [sales, setSales] = useState<SaleRow[]>([]);
  const [chargebacks, setChargebacks] = useState<ChargebackRow[]>([]);
  const [lifetimeEarnings, setLifetimeEarnings] = useState(0);
  const [totalChargebackDeducted, setTotalChargebackDeducted] = useState(0);

  const [whopWallet, setWhopWallet] = useState<WhopWalletState | null>(null);
  const [loadingWhop, setLoadingWhop] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);

  // Bottom Sheet Modal state
  const [showWithdrawModal, setShowWithdrawModal] = useState(false);
  const [fallbackLoading, setFallbackLoading] = useState(false);
  const [whopToken, setWhopToken] = useState<string | null>(null);
  const [tokenLoading, setTokenLoading] = useState(false);
  const [sessionError, setSessionError] = useState<string | null>(null);

  const ownerId = user?.id || profile?.id || null;

  const loadWhopWallet = useCallback(async () => {
    if (!ownerId) return;
    setLoadingWhop(true);
    try {
      const { data, error } = await supabase.functions.invoke('whop-wallet', {
        body: { action: 'balance' },
      });
      if (error || data?.error) {
        setWhopWallet({ connected: false, available: 0, pending: 0, reserve: 0, total: 0 });
      } else {
        setWhopWallet({
          connected: Boolean(data?.connected),
          whop_company_id: data?.whop_company_id,
          available: Number(data?.available ?? 0),
          pending: Number(data?.pending ?? 0),
          reserve: Number(data?.reserve ?? 0),
          total: Number(data?.total ?? 0),
        });
      }
    } catch {
      setWhopWallet({ connected: false, available: 0, pending: 0, reserve: 0, total: 0 });
    } finally {
      setLoadingWhop(false);
    }
  }, [ownerId]);

  const fetchWhopToken = useCallback(async (): Promise<string> => {
    const { data, error } = await supabase.functions.invoke('whop-wallet', {
      body: { action: 'embed_token' },
    });
    if (error) {
      throw new Error(error.message || 'Whop session request failed');
    }
    const token = typeof data?.token === 'string' ? data.token : '';
    if (!token || token.length < 20) {
      throw new Error(data?.error || 'Whop session token was missing or invalid');
    }
    return token;
  }, []);

  const handleWithdrawClick = useCallback(async () => {
    setSessionError(null);
    setTokenLoading(true);
    try {
      const token = await fetchWhopToken();
      if (!whopWallet?.whop_company_id) {
        throw new Error('Whop company ID is not available yet. Refresh the balance and try again.');
      }
      setWhopToken(token);
      setShowWithdrawModal(true);
    } catch (err: unknown) {
      console.error('[wallet] Whop embed session could not be created:', err);
      setSessionError(
        'We could not start the secure withdraw form right now. Please try again, or use the secure Whop page below to withdraw.'
      );
      setShowWithdrawModal(true);
    } finally {
      setTokenLoading(false);
    }
  }, [fetchWhopToken, whopWallet?.whop_company_id]);

  const closeWithdrawModal = useCallback(() => {
    setShowWithdrawModal(false);
    setWhopToken(null);
    setSessionError(null);
    loadWhopWallet();
  }, [loadWhopWallet]);

  // Build the Whop elements promise ONLY after a valid session token exists
  const elementsPromise = useMemo(() => {
    if (!whopToken || !whopWallet?.whop_company_id) return null;
    try {
      return loadWhopElements({
        getToken: async () => whopToken,
      });
    } catch (err) {
      console.error('[wallet] loadWhopElements threw synchronously:', err);
      return null;
    }
  }, [whopToken, whopWallet?.whop_company_id]);

  const loadSales = useCallback(async () => {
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

    const [txRes, purchRes, cbRes] = await Promise.all([
      supabase
        .from('transactions')
        .select('id, created_at, amount, raw_payload, content_id, creator_earnings, creator_id')
        .in('creator_id', creatorIds)
        .order('created_at', { ascending: false }),
      supabase
        .from('purchases')
        .select('id, created_at, amount_paid, net_to_creator, payment_id, status, content:content(id, title, creator_id)')
        .order('created_at', { ascending: false }),
      supabase
        .from('chargebacks')
        .select('*')
        .in('creator_profile_id', creatorIds)
        .order('created_at', { ascending: false }),
    ]);

    const merged: SaleRow[] = [];
    const seen = new Set<string>();

    for (const p of (purchRes.data || []) as Array<Record<string, unknown>>) {
      const content = p.content as Record<string, unknown> | undefined;
      const contentCreatorId = content?.creator_id as string | undefined;
      if (!contentCreatorId || !creatorIdSet.has(contentCreatorId)) continue;
      if (p.status && p.status !== 'active' && p.status !== 'completed') continue;

      const pid = String(p.id);
      seen.add(pid);
      if (p.payment_id) seen.add(String(p.payment_id));

      const amount = Number(p.amount_paid || 0);
      const storedNet = Number(p.net_to_creator);
      const creatorEarnings =
        Number.isFinite(storedNet) && storedNet > 0
          ? storedNet
          : Math.round(amount * 0.7 * 100) / 100;

      merged.push({
        id: pid,
        date: String(p.created_at),
        title: (content?.title as string) || null,
        amount,
        creator_earnings: creatorEarnings,
      });
    }

    for (const t of (txRes.data || []) as Array<Record<string, unknown>>) {
      const tid = String(t.id);
      const raw = t.raw_payload as Record<string, unknown> | undefined;
      const rawData = raw?.data as Record<string, unknown> | undefined;
      const paymentId = rawData?.id ? String(rawData.id) : null;

      if (seen.has(tid) || (paymentId && seen.has(paymentId))) continue;

      let amount = Number(t.amount || 0);
      let creatorEarnings = Number(t.creator_earnings || 0);
      if (amount === 0 || creatorEarnings === 0) {
        const netAmount = rawData ? Number(rawData.net_amount || 0) : 0;
        const initialPrice = rawData ? Number(rawData.initial_price || 0) : 0;
        if (netAmount > 0) amount = netAmount;
        else if (initialPrice > 0) amount = initialPrice;
        if (creatorEarnings === 0) creatorEarnings = Math.round(amount * 0.7 * 100) / 100;
      }
      if (amount <= 0) continue;

      let title: string | null = null;
      if (t.content_id) {
        const { data: c } = await supabase.from('content').select('title').eq('id', t.content_id).maybeSingle();
        title = ((c as Record<string, unknown> | null)?.title as string) || null;
      }
      if (!title) {
        title = (rawData?.title as string) || null;
      }

      merged.push({
        id: tid,
        date: String(t.created_at),
        title,
        amount,
        creator_earnings: creatorEarnings,
      });
    }

    const cbRows: ChargebackRow[] = [];
    let cbDeducted = 0;
    if (!cbRes.error && cbRes.data) {
      for (const cb of cbRes.data as Array<Record<string, unknown>>) {
        const status = String(cb.status || 'deducted');
        const deducted = Number(cb.deducted_amount || 0);
        if (status === 'deducted' || status === 'refunded') {
          cbDeducted += deducted;
        }
        cbRows.push({
          id: String(cb.id),
          date: String(cb.created_at),
          title: `${cb.post_title ? `${String(cb.post_title)} • ` : ''}${String(cb.reason || 'Dispute / Refund')}`,
          deducted: status === 'won' ? 0 : deducted,
          status,
        });
      }
    }

    merged.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
    const grossCreatorEarnings = merged.reduce((s, r) => s + r.creator_earnings, 0);

    setSales(merged);
    setChargebacks(cbRows);
    setTotalChargebackDeducted(Math.round(cbDeducted * 100) / 100);
    setLifetimeEarnings(Math.round((grossCreatorEarnings - cbDeducted) * 100) / 100);
  }, [ownerId, profile?.id]);

  useEffect(() => {
    loadWhopWallet();
    loadSales();
  }, [loadWhopWallet, loadSales]);

  useEffect(() => {
    if (!ownerId) return;
    const channel = supabase
      .channel('wallet-overall-realtime')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'transactions' }, () => {
        loadSales();
        loadWhopWallet();
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'purchases' }, () => {
        loadSales();
        loadWhopWallet();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'chargebacks' }, () => {
        loadSales();
        loadWhopWallet();
      })
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [ownerId, loadSales, loadWhopWallet]);

  const handleConnectWhop = async () => {
    setActionLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke('whop-connect');
      if (error) throw new Error(error.message || 'Failed to connect Whop');
      if (data?.error) throw new Error(data.error);
      if (!data?.url) throw new Error('Onboarding link not received.');
      window.location.href = data.url;
    } catch (err: unknown) {
      addToast(err instanceof Error ? err.message : 'Could not connect Whop.', 'error');
      setActionLoading(false);
    }
  };

  const handleOpenWhopSecurePage = async () => {
    setFallbackLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke('whop-wallet', {
        body: { action: 'withdraw' },
      });
      if (error) throw new Error(error.message || 'Failed to open payout portal');
      if (data?.error) throw new Error(data.error);
      if (!data?.url) throw new Error('Payout portal link not received.');
      window.open(data.url, '_blank', 'noopener,noreferrer');
    } catch (err: unknown) {
      addToast(err instanceof Error ? err.message : 'Could not open Whop payouts.', 'error');
    } finally {
      setFallbackLoading(false);
    }
  };

  const available = whopWallet?.available ?? 0;
  const pending = whopWallet?.pending ?? 0;
  const reserve = whopWallet?.reserve ?? 0;
  const reserveAndPending = reserve + pending;
  const total = whopWallet?.total ?? 0;
  const availablePct = total > 0 ? Math.min(100, Math.round((available / total) * 100)) : 0;

  const filters: FilterPill[] = ['All', 'Earning', 'Withdrawal', 'Chargeback'];

  const transactions = [
    ...sales.map((s) => ({
      id: `sale-${s.id}`,
      type: 'Earning' as const,
      amount: s.creator_earnings,
      status: 'success' as const,
      date: s.date,
      title: s.title,
    })),
    ...payouts.map((p) => ({
      id: `payout-${p.id}`,
      type: 'Withdrawal' as const,
      amount: Number(p.amount_usd),
      status: p.status,
      date: p.requested_at,
      title: null as string | null,
    })),
    ...chargebacks.map((cb) => ({
      id: `cb-${cb.id}`,
      type: 'Chargeback' as const,
      amount: cb.deducted,
      status: cb.status,
      date: cb.date,
      title: cb.title,
    })),
  ].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

  const filtered = filter === 'All' ? transactions : transactions.filter((t) => t.type === filter);

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white uppercase">
          Wallet
        </h1>
        <p className="text-sm text-slate-500 dark:text-zinc-400 mt-1">
          Manage your earnings, withdrawals, and transaction history.
        </p>
      </div>

      {/* Whop Live Balance Card */}
      <div className="rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 p-6 shadow-sm space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/10 flex items-center justify-center shrink-0">
              <WalletIcon size={20} className="text-emerald-600 dark:text-emerald-400" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Whop balance
              </h2>
              <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                Live from your connected Whop account — this is the money you can withdraw.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={loadWhopWallet}
            disabled={loadingWhop}
            className="p-2 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors shrink-0"
            title="Refresh balance"
          >
            <RefreshCw size={15} className={loadingWhop ? 'animate-spin' : ''} />
          </button>
        </div>

        {loadingWhop ? (
          <div className="flex items-center gap-2 py-6 text-sm text-slate-500 dark:text-zinc-400">
            <Loader2 size={16} className="animate-spin" />
            Loading live Whop balance...
          </div>
        ) : whopWallet?.connected ? (
          <>
            <div>
              <button
                type="button"
                onClick={handleWithdrawClick}
                disabled={tokenLoading}
                className="px-5 py-2.5 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-sm transition-colors inline-flex items-center gap-2 shadow-sm disabled:opacity-60"
              >
                {tokenLoading ? (
                  <>
                    <Loader2 size={16} className="animate-spin" />
                    Preparing...
                  </>
                ) : (
                  <>
                    <Banknote size={16} />
                    Withdraw
                  </>
                )}
              </button>
            </div>

            <div>
              <p className="text-xs font-medium text-slate-500 dark:text-zinc-400">
                Total balance
              </p>
              <p className="text-4xl font-bold tracking-tight text-slate-900 dark:text-white mt-1">
                ${total.toFixed(2)}
              </p>
            </div>

            {/* Available vs Reserve progress bar */}
            <div className="space-y-3 pt-1">
              <div className="w-full h-3 rounded-full bg-slate-200 dark:bg-zinc-800 overflow-hidden flex">
                <div
                  className="h-full bg-emerald-500 transition-all duration-500"
                  style={{ width: `${availablePct}%` }}
                />
              </div>

              <div className="space-y-2 text-sm">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-2 text-slate-700 dark:text-zinc-300 font-medium">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                    Available
                  </span>
                  <span className="font-semibold text-slate-900 dark:text-white">
                    ${available.toFixed(2)}
                  </span>
                </div>

                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-2 text-slate-500 dark:text-zinc-400 font-medium">
                    <span className="w-2.5 h-2.5 rounded-full bg-slate-300 dark:bg-zinc-600" />
                    Reserve / Pending
                  </span>
                  <span className="font-semibold text-slate-700 dark:text-zinc-300">
                    ${reserveAndPending.toFixed(2)}
                  </span>
                </div>
              </div>
            </div>
          </>
        ) : (
          <div className="space-y-4 pt-1">
            <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-800/40 p-4 flex items-start gap-3">
              <ShieldCheck size={20} className="text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              <p className="text-sm text-slate-600 dark:text-zinc-300">
                Connect your Whop payout account to receive automatic 70% splits from every sale and withdraw anytime directly to your bank.
              </p>
            </div>

            <button
              type="button"
              onClick={handleConnectWhop}
              disabled={actionLoading}
              className="px-6 py-2.5 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-sm transition-colors disabled:opacity-50 inline-flex items-center gap-2 shadow-sm"
            >
              {actionLoading ? (
                <>
                  <Loader2 size={16} className="animate-spin" />
                  Connecting...
                </>
              ) : (
                <>
                  <ExternalLink size={16} />
                  Connect with Whop
                </>
              )}
            </button>
          </div>
        )}
      </div>

      {/* Lifetime Earnings Summary */}
      <div className="rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 p-5 shadow-sm flex items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
            Lifetime Earnings (70%)
          </p>
          <p className="text-2xl font-bold text-slate-900 dark:text-white mt-1">
            {lifetimeEarnings < 0 ? '-' : ''}${Math.abs(lifetimeEarnings).toFixed(2)}
          </p>
          {totalChargebackDeducted > 0 && (
            <p className="text-xs text-rose-500 dark:text-rose-400 mt-1">
              Includes -${totalChargebackDeducted.toFixed(2)} in chargebacks / refunds
            </p>
          )}
        </div>
        <span className="text-xs font-medium text-slate-500 dark:text-zinc-400 shrink-0">
          {sales.length} total {sales.length === 1 ? 'sale' : 'sales'}
        </span>
      </div>

      {/* Sales & Transactions History */}
      <div className="rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 p-5 shadow-sm">
        <h3 className="text-base font-semibold text-slate-900 dark:text-white mb-4">
          Sales History
        </h3>

        <div className="flex flex-wrap gap-2 mb-4">
          {filters.map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-medium transition-all flex items-center gap-1.5 ${
                filter === f
                  ? f === 'Chargeback'
                    ? 'bg-rose-600 text-white'
                    : 'bg-emerald-600 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700'
              }`}
            >
              {f}
              {f === 'Chargeback' && chargebacks.length > 0 && (
                <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold ${filter === f ? 'bg-white/20 text-white' : 'bg-rose-100 text-rose-600 dark:bg-rose-500/20 dark:text-rose-400'}`}>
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
                : 'No sales yet. Your earnings will appear here in real time.'}
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {filtered.map((t) => (
              <div
                key={t.id}
                className={`flex items-center justify-between rounded-xl border px-4 py-3 transition-colors ${
                  t.type === 'Chargeback'
                    ? 'border-rose-200/80 dark:border-rose-500/25 bg-rose-50/40 dark:bg-rose-950/15'
                    : 'border-slate-100 dark:border-zinc-800 hover:bg-slate-50 dark:hover:bg-zinc-800/50'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className={`px-2 py-0.5 rounded-full text-xs font-medium shrink-0 ${
                      t.type === 'Withdrawal'
                        ? 'bg-orange-100 text-orange-600 dark:bg-orange-500/10 dark:text-orange-400'
                        : t.type === 'Chargeback'
                        ? 'bg-rose-100 text-rose-600 dark:bg-rose-500/20 dark:text-rose-400'
                        : 'bg-emerald-100 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-400'
                    }`}
                  >
                    {t.type === 'Chargeback' && t.status === 'refunded' ? 'Refund' : t.type}
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm text-slate-700 dark:text-zinc-300 truncate">
                      {t.title || 'Sale'}
                    </p>
                    <p className="text-xs text-slate-400 dark:text-zinc-500">
                      {new Date(t.date).toLocaleDateString()}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <span
                    className={`text-sm font-semibold ${
                      t.type === 'Chargeback'
                        ? 'text-rose-600 dark:text-rose-400'
                        : t.type === 'Withdrawal'
                        ? 'text-slate-700 dark:text-zinc-300'
                        : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {t.type === 'Earning' ? '+' : '-'}${t.amount.toFixed(2)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Embedded Whop Withdraw Bottom Sheet Modal */}
      {showWithdrawModal && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4"
          onClick={closeWithdrawModal}
        >
          <div
            className="w-full sm:max-w-md max-h-[90vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Drag handle for mobile */}
            <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-zinc-700 mx-auto sm:hidden" />

            {/* Modal Header */}
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-emerald-500/10 flex items-center justify-center shrink-0">
                  <Landmark size={18} className="text-emerald-600 dark:text-emerald-400" />
                </div>
                <div>
                  <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                    Withdraw via Whop
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-zinc-400">
                    Your money goes to a payout method saved with Whop.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={closeWithdrawModal}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800"
              >
                <X size={18} />
              </button>
            </div>

            {/* Available / Pending / Reserve strip */}
            <div className="grid grid-cols-3 gap-2 rounded-2xl bg-slate-50 dark:bg-zinc-800/60 p-3 text-left">
              <div>
                <p className="text-[11px] text-slate-500 dark:text-zinc-400">Available</p>
                <p className="text-sm font-bold text-emerald-600 dark:text-emerald-400">
                  ${available.toFixed(2)}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500 dark:text-zinc-400">Pending</p>
                <p className="text-sm font-bold text-slate-900 dark:text-white">
                  ${pending.toFixed(2)}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500 dark:text-zinc-400">Reserve</p>
                <p className="text-sm font-bold text-slate-900 dark:text-white">
                  ${reserve.toFixed(2)}
                </p>
              </div>
            </div>

            <p className="text-[11px] text-slate-500 dark:text-zinc-400 leading-relaxed">
              Pending moves to Available as Whop settles your sales. The reserve covers refunds and chargebacks and is released on a schedule.
            </p>

            {/* Session error fallback message */}
            {sessionError && (
              <div className="rounded-xl border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10 p-4 text-sm text-amber-700 dark:text-amber-300">
                {sessionError}
              </div>
            )}

            {/* Whop Embedded Withdraw Widget */}
            <div className="min-h-[320px] rounded-2xl overflow-hidden">
              {sessionError ? null : elementsPromise && whopToken && whopWallet?.whop_company_id ? (
                <WithdrawErrorBoundary>
                  <Elements elements={elementsPromise}>
                    <PayoutsSession companyId={whopWallet.whop_company_id} token={whopToken}>
                      <WithdrawElement />
                    </PayoutsSession>
                  </Elements>
                </WithdrawErrorBoundary>
              ) : (
                <div className="flex items-center justify-center py-16 text-sm text-slate-500">
                  <Loader2 size={18} className="animate-spin mr-2" />
                  Loading withdraw form...
                </div>
              )}
            </div>

            {/* Fallback link at bottom */}
            <div className="pt-2 border-t border-slate-100 dark:border-zinc-800">
              <p className="text-xs text-slate-500 dark:text-zinc-400">
                Payout details form too small to fill in?
              </p>
              <button
                type="button"
                onClick={handleOpenWhopSecurePage}
                disabled={fallbackLoading}
                className="mt-1 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-white hover:underline disabled:opacity-50"
              >
                {fallbackLoading ? 'Opening...' : "Add a payout method on Whop's secure page"}
                <ExternalLink size={12} />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
