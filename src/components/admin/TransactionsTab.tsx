import { useEffect, useState, useMemo, useCallback } from 'react';
import { supabase } from '../../lib/supabase';
import {
  Receipt,
  TrendingUp,
  DollarSign,
  Users,
  AlertTriangle,
  RotateCcw,
  X,
  Loader2,
  Search,
  Clock,
  CheckCircle2,
  Copy,
  Check,
} from 'lucide-react';

interface TransactionRow {
  id: string;
  date: string;
  content_title: string | null;
  creator_id: string | null;
  creator_owner_id: string | null;
  creator_username: string | null;
  buyer_email: string | null;
  buyer_id: string | null;
  payment_id: string | null;
  payment_provider: string;
  status: string;
  amount: number;
  platform_fee: number;
  creator_earnings: number;
  is_cleared: boolean;
  days_left: number;
  is_visible_to_creator: boolean;
}

interface ChargebackRecord {
  id: string;
  creator_profile_id: string;
  purchase_id: string | null;
  payment_id: string | null;
  deducted_amount: number;
  reason: string;
  status: string;
  created_at: string;
}

interface TransactionsTabProps {
  purchases?: Array<Record<string, unknown>>;
  showVisibility?: boolean;
  onSecretTrigger?: () => void;
  onChargebackChange?: () => void;
}

type TxFilter = 'all' | 'hold' | 'cleared' | 'disputed';

const HOLD_DAYS = 7;
const SECRET_CODE = 'wizard07';

function computeHold(isoDate: string): { is_cleared: boolean; days_left: number } {
  const clearAt = new Date(isoDate).getTime() + HOLD_DAYS * 24 * 60 * 60 * 1000;
  const diff = clearAt - Date.now();
  if (diff <= 0) return { is_cleared: true, days_left: 0 };
  return { is_cleared: false, days_left: Math.ceil(diff / (24 * 60 * 60 * 1000)) };
}

export function TransactionsTab({
  showVisibility = false,
  onSecretTrigger,
  onChargebackChange,
}: TransactionsTabProps) {
  const [rows, setRows] = useState<TransactionRow[]>([]);
  const [chargebacks, setChargebacks] = useState<ChargebackRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<TxFilter>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Chargeback Modal State
  const [selectedTx, setSelectedTx] = useState<TransactionRow | null>(null);
  const [cbType, setCbType] = useState<'deducted' | 'refunded'>('deducted');
  const [cbAmount, setCbAmount] = useState('');
  const [cbReason, setCbReason] = useState('Buyer Dispute / Chargeback');
  const [savingCb, setSavingCb] = useState(false);
  const [cbError, setCbError] = useState<string | null>(null);
  const [undoLoadingId, setUndoLoadingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);

    const [purchRes, contentRes, profileRes, cbRes] = await Promise.all([
      supabase.from('purchases').select('*').order('created_at', { ascending: false }),
      supabase.from('content').select('id, title, creator_id'),
      supabase.from('profiles').select('id, username, owner_id'),
      supabase.from('chargebacks').select('*').order('created_at', { ascending: false }),
    ]);

    const contentMap = new Map<string, { title: string; creator_id: string }>();
    (contentRes.data || []).forEach((c: Record<string, unknown>) => {
      contentMap.set(c.id as string, {
        title: c.title as string,
        creator_id: c.creator_id as string,
      });
    });

    const profileMap = new Map<string, { username: string; owner_id: string | null }>();
    (profileRes.data || []).forEach((p: Record<string, unknown>) => {
      profileMap.set(p.id as string, {
        username: p.username as string,
        owner_id: (p.owner_id as string | null) || null,
      });
    });

    const parsed: TransactionRow[] = [];
    for (const p of (purchRes.data || []) as Array<Record<string, unknown>>) {
      const contentInfo = p.content_id ? contentMap.get(p.content_id as string) : null;
      const creatorId = contentInfo?.creator_id || null;
      const profInfo = creatorId ? profileMap.get(creatorId) : null;

      const amount = Number(p.amount_paid || 0);
      const storedFee = Number(p.platform_fee);
      const storedNet = Number(p.net_to_creator);
      const platformFee =
        Number.isFinite(storedFee) && storedFee > 0
          ? storedFee
          : Math.round(amount * 0.3 * 100) / 100;
      const creatorEarnings =
        Number.isFinite(storedNet) && storedNet > 0
          ? storedNet
          : Math.round((amount - platformFee) * 100) / 100;

      const dateStr = String(p.created_at);
      const hold = computeHold(dateStr);

      parsed.push({
        id: String(p.id),
        date: dateStr,
        content_title: contentInfo?.title || null,
        creator_id: creatorId,
        creator_owner_id: profInfo?.owner_id || null,
        creator_username: profInfo?.username || null,
        buyer_email: (p.buyer_email as string) || null,
        buyer_id: (p.buyer_id as string) || null,
        payment_id: (p.payment_id as string) || null,
        payment_provider: String(p.payment_provider || 'stripe'),
        status: String(p.status || 'active'),
        amount,
        platform_fee: platformFee,
        creator_earnings: creatorEarnings,
        is_cleared: hold.is_cleared,
        days_left: hold.days_left,
        is_visible_to_creator: p.is_visible_to_creator !== false,
      });
    }

    setRows(parsed);
    if (!cbRes.error && cbRes.data) {
      setChargebacks(cbRes.data as ChargebackRecord[]);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const hiddenPurchaseRefs = useMemo(() => {
    const ids = new Set<string>();
    const paymentIds = new Set<string>();
    for (const r of rows) {
      if (!r.is_visible_to_creator) {
        ids.add(r.id);
        if (r.payment_id) paymentIds.add(r.payment_id);
      }
    }
    return { ids, paymentIds };
  }, [rows]);

  const effectiveRows = useMemo(() => {
    if (showVisibility) return rows;
    return rows.filter((r) => r.is_visible_to_creator);
  }, [rows, showVisibility]);

  const effectiveChargebacks = useMemo(() => {
    if (showVisibility) return chargebacks;
    return chargebacks.filter((cb) => {
      if (cb.purchase_id && hiddenPurchaseRefs.ids.has(cb.purchase_id)) return false;
      if (cb.payment_id && hiddenPurchaseRefs.paymentIds.has(cb.payment_id)) return false;
      return true;
    });
  }, [chargebacks, showVisibility, hiddenPurchaseRefs]);

  const findChargebackForTx = useCallback(
    (r: TransactionRow) => {
      return effectiveChargebacks.find(
        (cb) => cb.purchase_id === r.id || (r.payment_id && cb.payment_id === r.payment_id)
      );
    },
    [effectiveChargebacks]
  );

  const handleSearchChange = (value: string) => {
    if (value.trim().toLowerCase() === SECRET_CODE) {
      setSearch('');
      onSecretTrigger?.();
      return;
    }
    setSearch(value);
  };

  const handleCopy = (val: string) => {
    navigator.clipboard.writeText(val);
    setCopiedId(val);
    setTimeout(() => setCopiedId(null), 1500);
  };

  const openChargebackModal = (tx: TransactionRow) => {
    setSelectedTx(tx);
    setCbType('deducted');
    setCbAmount(tx.creator_earnings.toFixed(2));
    setCbReason('Buyer Dispute / Chargeback');
    setCbError(null);
  };

  const handleConfirmChargeback = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTx || !selectedTx.creator_id) {
      setCbError('Creator profile ID missing for this transaction.');
      return;
    }

    const parsedDeduct = parseFloat(cbAmount);
    if (Number.isNaN(parsedDeduct) || parsedDeduct <= 0) {
      setCbError('Enter a valid deduction amount greater than 0.');
      return;
    }

    setSavingCb(true);
    setCbError(null);

    const { error } = await supabase.from('chargebacks').insert({
      creator_profile_id: selectedTx.creator_id,
      owner_user_id: selectedTx.creator_owner_id || selectedTx.creator_id,
      purchase_id: selectedTx.id,
      payment_id: selectedTx.payment_id,
      post_title: selectedTx.content_title || 'Unlocked Post',
      gross_amount: selectedTx.amount,
      fee_amount: selectedTx.platform_fee,
      deducted_amount: Math.round(parsedDeduct * 100) / 100,
      reason: cbReason.trim() || (cbType === 'refunded' ? 'Buyer Refund' : 'Dispute / Chargeback'),
      status: cbType,
    });

    setSavingCb(false);

    if (error) {
      setCbError(error.message);
      return;
    }

    setSelectedTx(null);
    await load();
    onChargebackChange?.();
  };

  const handleUndoChargeback = async (cbId: string) => {
    if (!confirm('Remove this chargeback and restore creator earnings?')) return;
    setUndoLoadingId(cbId);
    await supabase.from('chargebacks').delete().eq('id', cbId);
    setUndoLoadingId(null);
    await load();
    onChargebackChange?.();
  };

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return effectiveRows.filter((r) => {
      const cb = findChargebackForTx(r);
      const isDisputed = Boolean(cb) || r.status === 'refunded' || r.status === 'disputed';

      if (filter === 'hold' && (r.is_cleared || isDisputed)) return false;
      if (filter === 'cleared' && (!r.is_cleared || isDisputed)) return false;
      if (filter === 'disputed' && !isDisputed) return false;

      if (!q) return true;
      return (
        (r.creator_username || '').toLowerCase().includes(q) ||
        (r.content_title || '').toLowerCase().includes(q) ||
        (r.buyer_email || '').toLowerCase().includes(q) ||
        (r.payment_id || '').toLowerCase().includes(q)
      );
    });
  }, [effectiveRows, search, filter, findChargebackForTx]);

  const totals = useMemo(() => {
    const activeRows = effectiveRows.filter((r) => r.status === 'active' || r.status === 'completed');
    const base = activeRows.reduce(
      (acc, r) => ({
        gross: acc.gross + r.amount,
        platform: acc.platform + r.platform_fee,
        creator: acc.creator + r.creator_earnings,
      }),
      { gross: 0, platform: 0, creator: 0 }
    );
    const totalChargebacks = effectiveChargebacks
      .filter((cb) => cb.status === 'deducted' || cb.status === 'refunded')
      .reduce((sum, cb) => sum + Number(cb.deducted_amount || 0), 0);

    return { ...base, totalChargebacks };
  }, [effectiveRows, effectiveChargebacks]);

  const fmt = (n: number) => `$${Number(n || 0).toFixed(2)}`;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 p-4 shadow-sm">
          <DollarSign size={16} className="text-slate-500 dark:text-zinc-400 mb-2" />
          <p className="text-2xl font-bold text-slate-900 dark:text-white">{fmt(totals.gross)}</p>
          <p className="text-xs text-slate-400 dark:text-zinc-500">Stripe Gross Volume</p>
        </div>
        <div className="rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 p-4 shadow-sm">
          <TrendingUp size={16} className="text-indigo-600 dark:text-indigo-400 mb-2" />
          <p className="text-2xl font-bold text-indigo-600 dark:text-indigo-400">{fmt(totals.platform)}</p>
          <p className="text-xs text-slate-400 dark:text-zinc-500">Platform Share (30%)</p>
        </div>
        <div className="rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 p-4 shadow-sm">
          <Users size={16} className="text-emerald-600 dark:text-emerald-400 mb-2" />
          <p className="text-2xl font-bold text-emerald-600 dark:text-emerald-400">
            {fmt(Math.max(0, totals.creator - totals.totalChargebacks))}
          </p>
          <p className="text-xs text-slate-400 dark:text-zinc-500">Net Creator Share (70%)</p>
        </div>
        <div className="rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 p-4 shadow-sm">
          <AlertTriangle size={16} className="text-rose-500 mb-2" />
          <p className="text-2xl font-bold text-rose-600 dark:text-rose-400">{fmt(totals.totalChargebacks)}</p>
          <p className="text-xs text-slate-400 dark:text-zinc-500">Chargebacks / Refunds</p>
        </div>
      </div>

      <div className="rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 p-5 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Receipt size={18} className="text-indigo-600 dark:text-indigo-400" />
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">
              Stripe Transactions
            </h3>
            <span className="text-xs text-slate-400 dark:text-zinc-500">
              ({filteredRows.length})
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                name="tx_search"
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                value={search}
                onChange={(e) => handleSearchChange(e.target.value)}
                placeholder="Search creator, buyer, ID..."
                className="w-full sm:w-56 rounded-xl bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 pl-8 pr-3 py-1.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
              />
            </div>

            <div className="flex gap-1">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'hold', label: '7d Hold' },
                  { id: 'cleared', label: 'Cleared' },
                  { id: 'disputed', label: 'Disputed' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFilter(f.id)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                    filter === f.id
                      ? 'bg-indigo-600 text-white'
                      : 'bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300 hover:bg-slate-200 dark:hover:bg-zinc-700'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {loading ? (
          <div className="py-12 text-center text-slate-400 dark:text-zinc-500">Loading transactions...</div>
        ) : filteredRows.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 text-center">
            <Receipt size={28} className="text-slate-300 dark:text-zinc-600 mb-2" />
            <p className="text-sm text-slate-400 dark:text-zinc-500">
              No matching Stripe transactions found.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-zinc-800 text-left">
                  <th className="py-3 px-3 font-medium text-slate-500 dark:text-zinc-400">Date</th>
                  <th className="py-3 px-3 font-medium text-slate-500 dark:text-zinc-400">Content</th>
                  <th className="py-3 px-3 font-medium text-slate-500 dark:text-zinc-400">Creator</th>
                  <th className="py-3 px-3 font-medium text-slate-500 dark:text-zinc-400">Buyer</th>
                  <th className="py-3 px-3 font-medium text-slate-500 dark:text-zinc-400">Payment ID</th>
                  <th className="py-3 px-3 font-medium text-slate-500 dark:text-zinc-400">Settlement</th>
                  <th className="py-3 px-3 font-medium text-slate-500 dark:text-zinc-400 text-right">Gross</th>
                  <th className="py-3 px-3 font-medium text-slate-500 dark:text-zinc-400 text-right">Creator (70%)</th>
                  <th className="py-3 px-3 font-medium text-slate-500 dark:text-zinc-400 text-right">Platform (30%)</th>
                  <th className="py-3 px-3 font-medium text-slate-500 dark:text-zinc-400 text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {filteredRows.map((r) => {
                  const existingCb = findChargebackForTx(r);
                  return (
                    <tr
                      key={r.id}
                      className={`border-b border-slate-100 dark:border-zinc-800/50 ${
                        existingCb
                          ? 'bg-rose-50/40 dark:bg-rose-950/15'
                          : 'hover:bg-slate-50 dark:hover:bg-zinc-800/30'
                      }`}
                    >
                      <td className="py-3 px-3 text-xs text-slate-500 dark:text-zinc-400 whitespace-nowrap">
                        {new Date(r.date).toLocaleDateString()}
                      </td>
                      <td className="py-3 px-3">
                        <p className="font-medium text-slate-900 dark:text-white truncate max-w-[160px]">
                          {r.content_title || 'Unknown'}
                        </p>
                      </td>
                      <td className="py-3 px-3 text-xs text-slate-600 dark:text-zinc-300">
                        {r.creator_username ? `@${r.creator_username}` : '—'}
                      </td>
                      <td className="py-3 px-3 text-xs font-mono text-slate-600 dark:text-zinc-300 max-w-[140px] truncate">
                        {r.buyer_email || (r.buyer_id ? r.buyer_id.slice(0, 10) + '…' : 'Guest')}
                      </td>
                      <td className="py-3 px-3 text-xs font-mono text-slate-500 dark:text-zinc-400 whitespace-nowrap">
                        {r.payment_id ? (
                          <button
                            type="button"
                            onClick={() => handleCopy(r.payment_id!)}
                            className="inline-flex items-center gap-1 hover:text-indigo-600 dark:hover:text-indigo-400"
                            title="Copy Stripe Payment ID"
                          >
                            {r.payment_id.slice(0, 14)}…
                            {copiedId === r.payment_id ? <Check size={11} className="text-emerald-500" /> : <Copy size={11} />}
                          </button>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        {r.status === 'refunded' || r.status === 'disputed' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-rose-100 text-rose-600 dark:bg-rose-500/15 dark:text-rose-400 capitalize">
                            {r.status}
                          </span>
                        ) : r.is_cleared ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400">
                            <CheckCircle2 size={11} /> Cleared
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-400">
                            <Clock size={11} /> Hold ({r.days_left}d)
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right font-semibold text-slate-900 dark:text-white">
                        {fmt(r.amount)}
                      </td>
                      <td className="py-3 px-3 text-right text-emerald-600 dark:text-emerald-400">
                        {fmt(r.creator_earnings)}
                      </td>
                      <td className="py-3 px-3 text-right text-indigo-600 dark:text-indigo-400">
                        {fmt(r.platform_fee)}
                      </td>
                      <td className="py-3 px-3 text-right whitespace-nowrap">
                        {existingCb ? (
                          <div className="inline-flex items-center gap-1.5">
                            <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-rose-100 text-rose-600 dark:bg-rose-500/20 dark:text-rose-400">
                              -{fmt(existingCb.deducted_amount)} ({existingCb.status === 'refunded' ? 'Refund' : 'CB'})
                            </span>
                            <button
                              type="button"
                              onClick={() => handleUndoChargeback(existingCb.id)}
                              disabled={undoLoadingId === existingCb.id}
                              className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 hover:bg-slate-200/60 dark:hover:bg-zinc-800 transition-colors"
                              title="Remove chargeback"
                            >
                              {undoLoadingId === existingCb.id ? (
                                <Loader2 size={13} className="animate-spin" />
                              ) : (
                                <RotateCcw size={13} />
                              )}
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => openChargebackModal(r)}
                            disabled={!r.creator_id}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-50 dark:bg-rose-500/10 text-rose-600 dark:text-rose-400 text-xs font-semibold hover:bg-rose-100 dark:hover:bg-rose-500/20 transition-colors disabled:opacity-40"
                          >
                            <AlertTriangle size={12} />
                            Chargeback
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-slate-200 dark:border-zinc-700">
                  <td colSpan={6} className="py-3 px-3 text-right text-sm font-medium text-slate-500 dark:text-zinc-400">
                    Filtered Totals:
                  </td>
                  <td className="py-3 px-3 text-right font-bold text-slate-900 dark:text-white">
                    {fmt(filteredRows.reduce((s, r) => s + r.amount, 0))}
                  </td>
                  <td className="py-3 px-3 text-right font-bold text-emerald-600 dark:text-emerald-400">
                    {fmt(filteredRows.reduce((s, r) => s + r.creator_earnings, 0))}
                  </td>
                  <td className="py-3 px-3 text-right font-bold text-indigo-600 dark:text-indigo-400">
                    {fmt(filteredRows.reduce((s, r) => s + r.platform_fee, 0))}
                  </td>
                  <td className="py-3 px-3 text-right font-bold text-rose-600 dark:text-rose-400">
                    -{fmt(totals.totalChargebacks)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>

      {/* Chargeback / Refund Confirmation Modal */}
      {selectedTx && (
        <div
          className="fixed inset-0 z-[180] flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
          onClick={() => setSelectedTx(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-rose-100 dark:bg-rose-500/15 flex items-center justify-center">
                  <AlertTriangle size={18} className="text-rose-600 dark:text-rose-400" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    Record Chargeback / Refund
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-zinc-400">
                    @{selectedTx.creator_username || 'creator'} • {selectedTx.content_title || 'Post'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedTx(null)}
                className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-zinc-200"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleConfirmChargeback} className="space-y-4">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setCbType('deducted');
                    setCbReason('Buyer Dispute / Chargeback');
                  }}
                  className={`py-2 px-3 rounded-xl text-xs font-semibold border transition-colors ${
                    cbType === 'deducted'
                      ? 'bg-rose-600 text-white border-rose-600'
                      : 'bg-slate-50 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300 border-slate-200 dark:border-zinc-700'
                  }`}
                >
                  Dispute / Chargeback
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCbType('refunded');
                    setCbReason('Buyer Refund');
                  }}
                  className={`py-2 px-3 rounded-xl text-xs font-semibold border transition-colors ${
                    cbType === 'refunded'
                      ? 'bg-rose-600 text-white border-rose-600'
                      : 'bg-slate-50 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300 border-slate-200 dark:border-zinc-700'
                  }`}
                >
                  Refund
                </button>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-zinc-400 mb-1">
                  Amount to deduct from creator earnings ($)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={cbAmount}
                  onChange={(e) => setCbAmount(e.target.value)}
                  required
                  className="w-full rounded-xl bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-rose-500"
                />
                <p className="text-[11px] text-slate-400 dark:text-zinc-500 mt-1">
                  Sale Gross: {fmt(selectedTx.amount)} • Creator 70% Share: {fmt(selectedTx.creator_earnings)}
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-zinc-400 mb-1">
                  Reason (shown in creator's wallet)
                </label>
                <input
                  type="text"
                  value={cbReason}
                  onChange={(e) => setCbReason(e.target.value)}
                  required
                  className="w-full rounded-xl bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-rose-500"
                />
              </div>

              {cbError && (
                <div className="rounded-lg bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 px-3 py-2 text-xs text-rose-600 dark:text-rose-300">
                  {cbError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setSelectedTx(null)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingCb}
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
                >
                  {savingCb ? <Loader2 size={14} className="animate-spin" /> : <AlertTriangle size={14} />}
                  Confirm Deduction
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

