import { useEffect, useState, useMemo, useCallback } from 'react';
import { supabase } from '../../lib/supabase';
import type {
  Profile,
  Content,
  Purchase,
  Payout,
  BankDetails,
  CreatorBalances,
} from '../../lib/types';
import {
  X,
  Copy,
  Check,
  Landmark,
  CreditCard,
  ShieldCheck,
  ShieldAlert,
  CheckCircle,
  XCircle,
  Clock,
  Wallet,
  FileText,
  ExternalLink,
  Loader2,
  Ban,
  Power,
  Users,
  UserCheck,
  ShoppingBag,
  Eye,
  EyeOff,
  Award,
  TrendingUp,
} from 'lucide-react';

interface CreatorDetailDrawerProps {
  creator: Profile | null;
  allProfiles: Profile[];
  allContent: Content[];
  allPurchases: Purchase[];
  allPayouts: (Payout & { profile?: Profile })[];
  bankDetailsMap: Record<string, BankDetails>;
  showVisibility?: boolean;
  onClose: () => void;
  onReload: () => Promise<void>;
  addToast: (message: string, type?: 'success' | 'error' | 'info') => void;
  onOpenMarkPaid: (payout: Payout & { profile?: Profile }) => void;
  onOpenReject: (payout: Payout & { profile?: Profile }) => void;
}

const HOLD_DAYS = 7;
const MIN_PAYOUT_USD = 30;

function isCleared(isoDate: string): { cleared: boolean; daysLeft: number; clearAt: number } {
  const clearAt = new Date(isoDate).getTime() + HOLD_DAYS * 24 * 60 * 60 * 1000;
  const diff = clearAt - Date.now();
  if (diff <= 0) return { cleared: true, daysLeft: 0, clearAt };
  return { cleared: false, daysLeft: Math.ceil(diff / (24 * 60 * 60 * 1000)), clearAt };
}

function isPurchaseVisible(p: Purchase): boolean {
  const raw = p as unknown as Record<string, unknown>;
  return raw.is_visible_to_creator !== false;
}

export function CreatorDetailDrawer({
  creator,
  allProfiles,
  allContent,
  allPurchases,
  allPayouts,
  bankDetailsMap,
  showVisibility = false,
  onClose,
  onReload,
  addToast,
  onOpenMarkPaid,
  onOpenReject,
}: CreatorDetailDrawerProps) {
  const [balances, setBalances] = useState<CreatorBalances | null>(null);
  const [loadingBalances, setLoadingBalances] = useState(false);
  const [frontSignedUrl, setFrontSignedUrl] = useState<string | null>(null);
  const [backSignedUrl, setBackSignedUrl] = useState<string | null>(null);
  const [loadingDocs, setLoadingDocs] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [sectionTab, setSectionTab] = useState<'overview' | 'payouts' | 'sales'>('overview');

  const ownerId = useMemo(() => {
    if (!creator) return null;
    return creator.owner_id || creator.id;
  }, [creator]);

  const ownerProfiles = useMemo(() => {
    if (!ownerId) return [];
    return allProfiles.filter((p) => p.id === ownerId || p.owner_id === ownerId);
  }, [allProfiles, ownerId]);

  const primaryProfile = useMemo(() => {
    if (!creator) return null;
    return (
      ownerProfiles.find((p) => p.id === ownerId) ||
      ownerProfiles.find((p) => p.is_primary) ||
      creator
    );
  }, [creator, ownerProfiles, ownerId]);

  const ownerProfileIds = useMemo(() => {
    const set = new Set<string>();
    if (ownerId) set.add(ownerId);
    ownerProfiles.forEach((p) => set.add(p.id));
    return set;
  }, [ownerId, ownerProfiles]);

  const bankDetails = useMemo(() => {
    if (!ownerId) return null;
    if (bankDetailsMap[ownerId]) return bankDetailsMap[ownerId];
    for (const p of ownerProfiles) {
      if (bankDetailsMap[p.id]) return bankDetailsMap[p.id];
    }
    const allBd = Object.values(bankDetailsMap);
    return allBd.find((b) => b.user_id === ownerId) || null;
  }, [bankDetailsMap, ownerId, ownerProfiles]);

  const savedUpi = useMemo(() => {
    if (primaryProfile?.upi_id?.trim()) return primaryProfile.upi_id.trim();
    const found = ownerProfiles.find((p) => p.upi_id && p.upi_id.trim().length > 0);
    return found?.upi_id?.trim() || '';
  }, [primaryProfile, ownerProfiles]);

  const kycProfile = useMemo(() => {
    return (
      ownerProfiles.find((p) => p.kyc_front_url) ||
      ownerProfiles.find(
        (p) =>
          p.kyc_status === 'approved' ||
          (p.kyc_status as string) === 'verified' ||
          p.kyc_status === 'pending'
      ) ||
      primaryProfile
    );
  }, [ownerProfiles, primaryProfile]);

  const creatorContent = useMemo(() => {
    return allContent.filter((c) => ownerProfileIds.has(c.creator_id));
  }, [allContent, ownerProfileIds]);

  const creatorContentIds = useMemo(() => {
    return new Set(creatorContent.map((c) => c.id));
  }, [creatorContent]);

  const creatorPurchases = useMemo(() => {
    return allPurchases.filter((pu) => {
      const belongs =
        (pu.content?.creator_id && ownerProfileIds.has(pu.content.creator_id)) ||
        creatorContentIds.has(pu.content_id);
      if (!belongs) return false;
      if (!showVisibility && !isPurchaseVisible(pu)) return false;
      return true;
    });
  }, [allPurchases, ownerProfileIds, creatorContentIds, showVisibility]);

  const creatorPayouts = useMemo(() => {
    if (!ownerId) return [];
    return allPayouts.filter(
      (pa) => pa.owner_id === ownerId || ownerProfileIds.has(pa.profile_id)
    );
  }, [allPayouts, ownerId, ownerProfileIds]);

  const loadLiveBalances = useCallback(async () => {
    if (!ownerId) return;
    setLoadingBalances(true);
    setBalances(null);
    const { data, error } = await supabase.rpc('get_creator_balances', {
      p_profile_id: ownerId,
    });
    if (!error && data) {
      setBalances(data as unknown as CreatorBalances);
    }
    setLoadingBalances(false);
  }, [ownerId]);

  const loadKycDocs = useCallback(async () => {
    setFrontSignedUrl(null);
    setBackSignedUrl(null);
    if (!kycProfile?.kyc_front_url && !kycProfile?.kyc_back_url) return;

    setLoadingDocs(true);
    try {
      const resolveUrl = async (path: string | null) => {
        if (!path) return null;
        if (path.startsWith('http://') || path.startsWith('https://')) return path;
        const { data, error } = await supabase.storage
          .from('kyc-documents')
          .createSignedUrl(path, 600);
        if (error || !data?.signedUrl) return null;
        return data.signedUrl;
      };

      const [front, back] = await Promise.all([
        resolveUrl(kycProfile.kyc_front_url),
        resolveUrl(kycProfile.kyc_back_url),
      ]);
      setFrontSignedUrl(front);
      setBackSignedUrl(back);
    } finally {
      setLoadingDocs(false);
    }
  }, [kycProfile?.kyc_front_url, kycProfile?.kyc_back_url]);

  useEffect(() => {
    if (creator) {
      setSectionTab('overview');
      loadLiveBalances();
      loadKycDocs();
    }
  }, [creator, loadLiveBalances, loadKycDocs]);

  const summary = useMemo(() => {
    const validPurchases = creatorPurchases.filter(
      (p) =>
        !p.status ||
        p.status === 'active' ||
        p.status === 'completed' ||
        (p.status as string) === 'paid' ||
        (p.status as string) === 'succeeded'
    );

    let realGross = 0;
    let realPlatformFee = 0;
    let realCreatorNet = 0;
    let hiddenSalesCount = 0;

    let visibleSalesCount = 0;
    let visibleNet = 0;
    let visiblePending = 0;
    let visibleCleared = 0;

    let nextRelease: { amount: number; daysLeft: number; clearAt: number } | null = null;
    const buyers = new Set<string>();
    const postStats = new Map<string, { title: string; count: number; gross: number }>();

    for (const p of validPurchases) {
      const gross = Number(p.amount_paid || 0);
      const net =
        Number(p.net_to_creator) > 0
          ? Number(p.net_to_creator)
          : Math.round(gross * 0.7 * 100) / 100;
      const fee =
        Number(p.platform_fee) > 0
          ? Number(p.platform_fee)
          : Math.round((gross - net) * 100) / 100;

      realGross += gross;
      realCreatorNet += net;
      realPlatformFee += fee;

      const buyerKey = (p.buyer_email || p.buyer_id || p.id).toLowerCase();
      buyers.add(buyerKey);

      const postKey = p.content_id || 'unknown';
      const postTitle = p.content?.title || 'Content Unlock';
      const prevPost = postStats.get(postKey) || { title: postTitle, count: 0, gross: 0 };
      prevPost.count += 1;
      prevPost.gross += gross;
      postStats.set(postKey, prevPost);

      if (isPurchaseVisible(p)) {
        visibleSalesCount += 1;
        visibleNet += net;
        const hold = isCleared(p.created_at);
        if (hold.cleared) {
          visibleCleared += net;
        } else {
          visiblePending += net;
          if (!nextRelease || hold.clearAt < nextRelease.clearAt) {
            nextRelease = { amount: net, daysLeft: hold.daysLeft, clearAt: hold.clearAt };
          }
        }
      } else {
        hiddenSalesCount += 1;
      }
    }

    let topPost: { title: string; count: number; gross: number } | null = null;
    for (const stat of postStats.values()) {
      if (!topPost || stat.count > topPost.count || (stat.count === topPost.count && stat.gross > topPost.gross)) {
        topPost = stat;
      }
    }

    const paidOut = creatorPayouts
      .filter((pa) => pa.status === 'paid')
      .reduce((s, pa) => s + Number(pa.amount_usd || 0), 0);

    const processingPayouts = creatorPayouts
      .filter((pa) => pa.status === 'pending' || pa.status === 'processing')
      .reduce((s, pa) => s + Number(pa.amount_usd || 0), 0);

    const chargebacks = Number(balances?.total_chargebacks ?? 0);
    const localAvailable = Math.max(0, visibleCleared - chargebacks - paidOut - processingPayouts);

    const rpcHasData =
      balances !== null &&
      (Number(balances.pending_balance || 0) > 0 ||
        Number(balances.available_balance || 0) > 0 ||
        Number(balances.lifetime_balance || 0) > 0 ||
        Number(balances.total_paid_out || 0) > 0);

    return {
      // Creator live wallet view
      visibleAvailable: rpcHasData
        ? Number(balances?.available_balance ?? localAvailable)
        : localAvailable,
      visiblePending: rpcHasData
        ? Number(balances?.pending_balance ?? visiblePending)
        : visiblePending,
      visibleNet: rpcHasData ? Number(balances?.lifetime_balance ?? visibleNet) : visibleNet,
      visibleSalesCount,
      processingPayouts: rpcHasData
        ? Number(balances?.total_pending_payouts ?? processingPayouts)
        : processingPayouts,
      totalPaidOut: rpcHasData ? Number(balances?.total_paid_out ?? paidOut) : paidOut,
      chargebacks,
      // Admin accounting (only includes hidden sales when showVisibility is true)
      realGross,
      realPlatformFee,
      realCreatorNet,
      realSalesCount: validPurchases.length,
      hiddenSalesCount,
      uniqueBuyers: buyers.size,
      topPost,
      nextRelease,
    };
  }, [creatorPurchases, creatorPayouts, balances]);

  if (!creator || !primaryProfile || !ownerId) return null;

  const kycStatus = balances?.kyc_status || kycProfile?.kyc_status || 'not_submitted';
  const kycSkipped = Boolean(
    balances?.kyc_skipped ?? ownerProfiles.some((p) => Boolean(p.kyc_skipped))
  );

  const kycReady =
    kycStatus === 'approved' || (kycStatus as string) === 'verified' || kycSkipped;
  const payoutMethodReady = Boolean(bankDetails || savedUpi);
  const minBalanceReady = summary.visibleAvailable >= MIN_PAYOUT_USD;

  const handleCopy = (key: string, value: string) => {
    if (!value) return;
    navigator.clipboard.writeText(value);
    setCopiedKey(key);
    addToast('Copied to clipboard.', 'info');
    setTimeout(() => setCopiedKey(null), 1500);
  };

  const handleCopyAllBank = () => {
    if (!bankDetails) return;
    const text = [
      `Creator: @${primaryProfile.username}`,
      `Account Holder: ${bankDetails.account_holder_name}`,
      `Bank Name: ${bankDetails.bank_name}`,
      `Account Number: ${bankDetails.bank_account_number}`,
      `IFSC / Routing / SWIFT: ${bankDetails.ifsc_code}`,
      bankDetails.pan_card_number ? `PAN / Tax ID: ${bankDetails.pan_card_number}` : null,
    ]
      .filter(Boolean)
      .join('\n');
    handleCopy('all-bank', text);
  };

  const handleToggleKycSkip = async () => {
    setBusyAction('kyc-skip');
    const nextVal = !kycSkipped;
    const { error } = await supabase.rpc('admin_set_kyc_skipped', {
      p_profile_id: ownerId,
      p_skipped: nextVal,
    });
    setBusyAction(null);
    if (error) {
      addToast(error.message || 'Failed to update KYC waiver.', 'error');
      return;
    }
    addToast(
      nextVal
        ? `KYC waived for @${primaryProfile.username} (Trusted Team).`
        : `KYC requirement restored for @${primaryProfile.username}.`,
      'success'
    );
    await Promise.all([loadLiveBalances(), onReload()]);
  };

  const handleKycDecision = async (status: 'approved' | 'rejected') => {
    setBusyAction(`kyc-${status}`);
    const targetId = kycProfile?.id || ownerId;
    const { error } = await supabase.rpc('admin_set_kyc_status', {
      p_profile_id: targetId,
      p_status: status,
    });
    setBusyAction(null);
    if (error) {
      addToast(error.message || `Failed to mark KYC ${status}.`, 'error');
      return;
    }
    addToast(`KYC ${status} for @${primaryProfile.username}.`, 'success');
    await Promise.all([loadLiveBalances(), onReload()]);
  };

  const handleToggleSuspend = async () => {
    setBusyAction('suspend');
    const nextVal = !primaryProfile.is_suspended;
    const { error } = await supabase.rpc('admin_set_suspension', {
      p_profile_id: primaryProfile.id,
      p_suspend: nextVal,
    });
    setBusyAction(null);
    if (error) {
      addToast(error.message || 'Failed to update account status.', 'error');
      return;
    }
    addToast(
      `Account ${nextVal ? 'suspended' : 'activated'} for @${primaryProfile.username}.`,
      'success'
    );
    await onReload();
  };

  return (
    <div
      className="fixed inset-0 z-[150] flex justify-end bg-black/60 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl h-full bg-white dark:bg-zinc-950 border-l border-slate-200 dark:border-zinc-800 shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Sticky Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-bold text-slate-900 dark:text-white truncate">
                @{primaryProfile.username}
              </h2>
              {primaryProfile.is_suspended ? (
                <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-rose-100 text-rose-600 dark:bg-rose-500/15 dark:text-rose-400">
                  Suspended
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-100 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400">
                  Active
                </span>
              )}
              {kycSkipped && (
                <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-indigo-100 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-400">
                  KYC Waived (Team)
                </span>
              )}
              <a
                href={`/@${primaryProfile.username}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300 hover:bg-indigo-50 hover:text-indigo-600 dark:hover:bg-indigo-500/15 dark:hover:text-indigo-400 transition-colors"
              >
                Store <ExternalLink size={10} />
              </a>
            </div>
            <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
              {primaryProfile.display_name || 'No display name'} • Joined{' '}
              {new Date(primaryProfile.created_at).toLocaleDateString()} • {creatorContent.length}{' '}
              posts
            </p>
            {ownerProfiles.length > 1 && (
              <div className="flex flex-wrap items-center gap-1.5 mt-2">
                <span className="text-[11px] text-slate-400 dark:text-zinc-500 flex items-center gap-1">
                  <Users size={11} /> Personas:
                </span>
                {ownerProfiles.map((op) => (
                  <span
                    key={op.id}
                    className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-zinc-800 text-[11px] text-slate-600 dark:text-zinc-300"
                  >
                    @{op.username}
                  </span>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 shrink-0"
          >
            <X size={20} />
          </button>
        </div>

        {/* Sub-Navigation Pills */}
        <div className="px-5 py-2.5 border-b border-slate-200 dark:border-zinc-800 bg-slate-50/70 dark:bg-zinc-900/50 flex items-center gap-2 shrink-0">
          {(
            [
              { id: 'overview', label: 'Bank, KYC & Wallet' },
              { id: 'payouts', label: `Payout History (${creatorPayouts.length})` },
              { id: 'sales', label: `Sales (${creatorPurchases.length})` },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSectionTab(t.id)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                sectionTab === t.id
                  ? 'bg-indigo-600 text-white'
                  : 'bg-white dark:bg-zinc-800 text-slate-600 dark:text-zinc-300 border border-slate-200 dark:border-zinc-700'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {sectionTab === 'overview' && (
            <>
              {/* 1. Creator Wallet */}
              <div className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                    <Wallet size={16} className="text-emerald-600 dark:text-emerald-400" />
                    {showVisibility ? 'Creator Live Wallet View' : 'Creator Wallet'}
                  </h3>
                  <div className="flex items-center gap-2">
                    {loadingBalances && <Loader2 size={14} className="animate-spin text-slate-400" />}
                    <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                      {showVisibility
                        ? `Visible to Creator (${summary.visibleSalesCount} sales)`
                        : `${summary.visibleSalesCount} sales`}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  <MiniStat
                    label="Available"
                    value={`$${summary.visibleAvailable.toFixed(2)}`}
                    tone="emerald"
                  />
                  <MiniStat
                    label="Pending (7d Hold)"
                    value={`$${summary.visiblePending.toFixed(2)}`}
                    tone="amber"
                  />
                  <MiniStat
                    label={showVisibility ? 'Visible Net (70%)' : 'Lifetime Net (70%)'}
                    value={`$${summary.visibleNet.toFixed(2)}`}
                    tone="emerald"
                  />
                  <MiniStat
                    label="Processing"
                    value={`$${summary.processingPayouts.toFixed(2)}`}
                    tone="indigo"
                  />
                  <MiniStat
                    label="Total Paid Out"
                    value={`$${summary.totalPaidOut.toFixed(2)}`}
                  />
                  <MiniStat
                    label="Chargebacks"
                    value={`$${summary.chargebacks.toFixed(2)}`}
                    tone={summary.chargebacks > 0 ? 'rose' : 'default'}
                  />
                </div>
              </div>

              {/* 2. Sales Performance / Real Accounting */}
              <div className="rounded-2xl border border-indigo-200/70 dark:border-indigo-500/25 bg-indigo-50/30 dark:bg-indigo-500/5 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                    <TrendingUp size={16} className="text-indigo-600 dark:text-indigo-400" />
                    {showVisibility ? 'Real Accounting (Admin Only)' : 'Sales Performance'}
                  </h3>
                  <span className="text-[11px] font-medium text-slate-500 dark:text-zinc-400">
                    {showVisibility
                      ? `${summary.realSalesCount} total • ${summary.hiddenSalesCount} hidden`
                      : `${summary.visibleSalesCount} sales`}
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <MiniStat
                    label={showVisibility ? 'Real Gross' : 'Total Gross'}
                    value={`$${summary.realGross.toFixed(2)}`}
                  />
                  <MiniStat
                    label="Platform (30%)"
                    value={`$${summary.realPlatformFee.toFixed(2)}`}
                    tone="indigo"
                  />
                  <MiniStat
                    label={showVisibility ? 'Real Creator (70%)' : 'Creator (70%)'}
                    value={`$${summary.realCreatorNet.toFixed(2)}`}
                    tone="emerald"
                  />
                  <MiniStat label="Unique Buyers" value={String(summary.uniqueBuyers)} />
                </div>

                {summary.topPost && (
                  <div className="rounded-xl bg-white/80 dark:bg-zinc-900/80 border border-slate-200/70 dark:border-zinc-800 px-3 py-2 flex items-center justify-between gap-3 text-xs">
                    <span className="flex items-center gap-1.5 text-slate-500 dark:text-zinc-400 min-w-0">
                      <Award size={14} className="text-amber-500 shrink-0" />
                      Top Post:{' '}
                      <strong className="text-slate-800 dark:text-zinc-200 truncate">
                        {summary.topPost.title}
                      </strong>
                    </span>
                    <span className="font-semibold text-indigo-600 dark:text-indigo-400 shrink-0">
                      {summary.topPost.count} sales (${summary.topPost.gross.toFixed(2)})
                    </span>
                  </div>
                )}
              </div>

              {/* 3. Payout Eligibility Checklist */}
              <div className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                    <ShieldCheck size={16} className="text-indigo-600 dark:text-indigo-400" />
                    Payout Eligibility
                  </h3>
                  {minBalanceReady && kycReady && payoutMethodReady && !primaryProfile.is_suspended ? (
                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400">
                      Ready to Withdraw
                    </span>
                  ) : (
                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-400">
                      Not Eligible Yet
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <EligibilityPill
                    ok={minBalanceReady}
                    label={`Min $${MIN_PAYOUT_USD} Available`}
                    sub={`$${summary.visibleAvailable.toFixed(2)} / $${MIN_PAYOUT_USD}`}
                  />
                  <EligibilityPill
                    ok={kycReady}
                    label="KYC Identity"
                    sub={kycSkipped ? 'Waived (Team)' : kycStatus.replace('_', ' ')}
                  />
                  <EligibilityPill
                    ok={payoutMethodReady}
                    label="Bank / UPI Saved"
                    sub={bankDetails ? 'Bank Ready' : savedUpi ? 'UPI Ready' : 'Missing'}
                  />
                </div>

                {summary.nextRelease && (
                  <div className="rounded-xl bg-amber-50/70 dark:bg-amber-500/10 border border-amber-200/70 dark:border-amber-500/20 px-3 py-2 flex items-center justify-between text-xs">
                    <span className="flex items-center gap-1.5 text-amber-800 dark:text-amber-300 font-medium">
                      <Clock size={13} /> Next Hold Release
                    </span>
                    <span className="font-semibold text-amber-700 dark:text-amber-300">
                      ${summary.nextRelease.amount.toFixed(2)} clears in{' '}
                      {summary.nextRelease.daysLeft}d (
                      {new Date(summary.nextRelease.clearAt).toLocaleDateString()})
                    </span>
                  </div>
                )}
              </div>

              {/* Unmasked Payout Details (Bank & UPI) */}
              <div className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                    <Landmark size={16} className="text-indigo-600 dark:text-indigo-400" />
                    Saved Payout Details (Unmasked)
                  </h3>
                  <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300 capitalize">
                    Preferred: {primaryProfile.preferred_payout_method === 'upi' ? 'UPI' : 'Bank'}
                  </span>
                </div>

                {/* Bank Section */}
                <div className="rounded-xl bg-slate-50 dark:bg-zinc-800/50 border border-slate-200/80 dark:border-zinc-700/70 p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-zinc-400 flex items-center gap-1.5">
                      <Landmark size={13} /> Bank Transfer
                    </span>
                    {bankDetails && (
                      <button
                        type="button"
                        onClick={handleCopyAllBank}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 text-[11px] font-semibold hover:bg-indigo-100 dark:hover:bg-indigo-500/25"
                      >
                        {copiedKey === 'all-bank' ? <Check size={12} /> : <Copy size={12} />}
                        Copy All
                      </button>
                    )}
                  </div>

                  {bankDetails ? (
                    <div className="space-y-1.5">
                      <CopyRow
                        label="Account Holder"
                        value={bankDetails.account_holder_name}
                        copied={copiedKey === 'holder'}
                        onCopy={() => handleCopy('holder', bankDetails.account_holder_name)}
                      />
                      <CopyRow
                        label="Bank Name"
                        value={bankDetails.bank_name}
                        copied={copiedKey === 'bank'}
                        onCopy={() => handleCopy('bank', bankDetails.bank_name)}
                      />
                      <CopyRow
                        label="Account Number"
                        value={bankDetails.bank_account_number}
                        mono
                        copied={copiedKey === 'acc'}
                        onCopy={() => handleCopy('acc', bankDetails.bank_account_number)}
                      />
                      <CopyRow
                        label="IFSC / Routing / SWIFT"
                        value={bankDetails.ifsc_code}
                        mono
                        copied={copiedKey === 'ifsc'}
                        onCopy={() => handleCopy('ifsc', bankDetails.ifsc_code)}
                      />
                      {bankDetails.pan_card_number && (
                        <CopyRow
                          label="PAN / Tax ID"
                          value={bankDetails.pan_card_number}
                          mono
                          copied={copiedKey === 'pan'}
                          onCopy={() => handleCopy('pan', bankDetails.pan_card_number)}
                        />
                      )}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-400 dark:text-zinc-500">
                      No bank account details saved yet.
                    </p>
                  )}
                </div>

                {/* UPI Section */}
                <div className="rounded-xl bg-slate-50 dark:bg-zinc-800/50 border border-slate-200/80 dark:border-zinc-700/70 p-3.5 space-y-2">
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-zinc-400 flex items-center gap-1.5">
                    <CreditCard size={13} /> UPI ID
                  </span>
                  {savedUpi ? (
                    <CopyRow
                      label="UPI Address"
                      value={savedUpi}
                      mono
                      copied={copiedKey === 'upi'}
                      onCopy={() => handleCopy('upi', savedUpi)}
                    />
                  ) : (
                    <p className="text-xs text-slate-400 dark:text-zinc-500">No UPI ID saved yet.</p>
                  )}
                </div>
              </div>

              {/* KYC Verification + Team Skip Controls */}
              <div className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                    {kycReady ? (
                      <ShieldCheck size={16} className="text-emerald-500" />
                    ) : (
                      <ShieldAlert size={16} className="text-amber-500" />
                    )}
                    KYC Identity & Team Waiver
                  </h3>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-xs font-semibold capitalize ${
                      kycStatus === 'approved' || (kycStatus as string) === 'verified'
                        ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400'
                        : kycStatus === 'pending'
                        ? 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-400'
                        : kycStatus === 'rejected'
                        ? 'bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-400'
                        : 'bg-slate-100 text-slate-500 dark:bg-zinc-800 dark:text-zinc-400'
                    }`}
                  >
                    {kycStatus.replace('_', ' ')}
                  </span>
                </div>

                {/* Team KYC Waiver Toggle */}
                <div className="rounded-xl bg-indigo-50/60 dark:bg-indigo-500/10 border border-indigo-200/70 dark:border-indigo-500/25 p-3.5 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <UserCheck size={14} className="text-indigo-600 dark:text-indigo-400" />
                      Skip KYC Requirement (Trusted Team)
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5">
                      Allow this creator to request payouts without submitting ID documents.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={busyAction === 'kyc-skip'}
                    onClick={handleToggleKycSkip}
                    className={`px-3.5 py-2 rounded-xl text-xs font-semibold shrink-0 transition-colors disabled:opacity-50 ${
                      kycSkipped
                        ? 'bg-indigo-600 text-white hover:bg-indigo-500'
                        : 'bg-white dark:bg-zinc-800 text-slate-700 dark:text-zinc-200 border border-slate-200 dark:border-zinc-700 hover:border-indigo-500'
                    }`}
                  >
                    {busyAction === 'kyc-skip'
                      ? 'Saving...'
                      : kycSkipped
                      ? 'Waived (Undo)'
                      : 'Skip KYC'}
                  </button>
                </div>

                {/* Uploaded Documents Preview */}
                {kycProfile?.kyc_front_url || kycProfile?.kyc_back_url ? (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between text-xs text-slate-500 dark:text-zinc-400">
                      <span className="flex items-center gap-1.5">
                        <FileText size={13} /> Document Type:{' '}
                        <strong className="text-slate-800 dark:text-zinc-200 capitalize">
                          {kycProfile.kyc_document_type || 'ID'}
                        </strong>
                      </span>
                      {loadingDocs && <Loader2 size={13} className="animate-spin" />}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {kycProfile.kyc_front_url && (
                        <DocPreviewCard label="Front Side" url={frontSignedUrl} loading={loadingDocs} />
                      )}
                      {kycProfile.kyc_back_url && (
                        <DocPreviewCard label="Back Side" url={backSignedUrl} loading={loadingDocs} />
                      )}
                    </div>

                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        disabled={busyAction === 'kyc-approved' || kycStatus === 'approved'}
                        onClick={() => handleKycDecision('approved')}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold disabled:opacity-40"
                      >
                        <CheckCircle size={14} /> Approve KYC
                      </button>
                      <button
                        type="button"
                        disabled={busyAction === 'kyc-rejected' || kycStatus === 'rejected'}
                        onClick={() => handleKycDecision('rejected')}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400 text-xs font-semibold hover:bg-rose-100 dark:hover:bg-rose-500/25 disabled:opacity-40"
                      >
                        <XCircle size={14} /> Reject KYC
                      </button>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-slate-400 dark:text-zinc-500">
                    No KYC documents uploaded by this creator.
                  </p>
                )}
              </div>

              {/* Account Status Control */}
              {!primaryProfile.is_admin && (
                <div className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-slate-900 dark:text-white">
                      Account Access
                    </p>
                    <p className="text-xs text-slate-500 dark:text-zinc-400">
                      Suspended accounts cannot request new payouts.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={busyAction === 'suspend'}
                    onClick={handleToggleSuspend}
                    className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold transition-colors disabled:opacity-50 ${
                      primaryProfile.is_suspended
                        ? 'bg-emerald-600 text-white hover:bg-emerald-500'
                        : 'bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400 hover:bg-rose-100'
                    }`}
                  >
                    {primaryProfile.is_suspended ? (
                      <>
                        <Power size={14} /> Activate Account
                      </>
                    ) : (
                      <>
                        <Ban size={14} /> Suspend Account
                      </>
                    )}
                  </button>
                </div>
              )}
            </>
          )}

          {sectionTab === 'payouts' && (
            <div className="space-y-3">
              {creatorPayouts.length === 0 ? (
                <div className="py-14 text-center text-slate-400 dark:text-zinc-500 text-sm">
                  <Wallet size={28} className="mx-auto mb-2 opacity-40" />
                  No payout requests from this creator yet.
                </div>
              ) : (
                creatorPayouts.map((pa) => (
                  <div
                    key={pa.id}
                    className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-lg font-bold text-slate-900 dark:text-white">
                          ${Number(pa.amount_usd).toFixed(2)}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-zinc-400">
                          Requested {new Date(pa.requested_at).toLocaleString()} •{' '}
                          <span className="uppercase font-medium">{pa.payout_method}</span>
                        </p>
                      </div>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-xs font-semibold capitalize ${
                          pa.status === 'paid'
                            ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400'
                            : pa.status === 'rejected'
                            ? 'bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-400'
                            : 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-400'
                        }`}
                      >
                        {pa.status}
                      </span>
                    </div>

                    {/* Snapshot details */}
                    <div className="rounded-xl bg-slate-50 dark:bg-zinc-800/50 p-3 text-xs space-y-1">
                      {pa.payout_method === 'upi' ? (
                        <p className="font-mono text-slate-700 dark:text-zinc-200">
                          UPI: {pa.payout_details?.upi_id || '—'}
                        </p>
                      ) : (
                        <>
                          <p className="font-medium text-slate-800 dark:text-zinc-200">
                            {pa.payout_details?.account_holder_name || '—'} •{' '}
                            {pa.payout_details?.bank_name || '—'}
                          </p>
                          <p className="font-mono text-slate-600 dark:text-zinc-300">
                            A/C: {pa.payout_details?.bank_account_number || '—'} | IFSC/Code:{' '}
                            {pa.payout_details?.ifsc_code || '—'}
                          </p>
                        </>
                      )}
                    </div>

                    {pa.reference_id && (
                      <p className="text-xs text-emerald-600 dark:text-emerald-400 font-mono">
                        UTR / Ref: {pa.reference_id}
                        {pa.processed_at
                          ? ` • Paid ${new Date(pa.processed_at).toLocaleDateString()}`
                          : ''}
                      </p>
                    )}

                    {pa.admin_note && (
                      <p className="text-xs text-slate-500 dark:text-zinc-400">
                        Note: {pa.admin_note}
                      </p>
                    )}

                    {pa.status === 'rejected' && pa.rejection_reason && (
                      <p className="text-xs text-rose-600 dark:text-rose-400">
                        Rejected: {pa.rejection_reason}
                      </p>
                    )}

                    {(pa.status === 'pending' || pa.status === 'processing') && (
                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => onOpenMarkPaid(pa)}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold"
                        >
                          <CheckCircle size={13} /> Mark Paid
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenReject(pa)}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400 hover:bg-rose-100 text-xs font-semibold"
                        >
                          <XCircle size={13} /> Reject
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          )}

          {sectionTab === 'sales' && (
            <div className="space-y-2.5">
              {creatorPurchases.length === 0 ? (
                <div className="py-14 text-center text-slate-400 dark:text-zinc-500 text-sm">
                  <ShoppingBag size={28} className="mx-auto mb-2 opacity-40" />
                  No Stripe sales recorded for this creator yet.
                </div>
              ) : (
                creatorPurchases.map((pu) => {
                  const gross = Number(pu.amount_paid || 0);
                  const creatorShare =
                    Number(pu.net_to_creator) > 0
                      ? Number(pu.net_to_creator)
                      : Math.round(gross * 0.7 * 100) / 100;
                  const hold = isCleared(pu.created_at);
                  const visible = isPurchaseVisible(pu);

                  return (
                    <div
                      key={pu.id}
                      className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3.5 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="text-sm font-medium text-slate-900 dark:text-white truncate">
                            {pu.content?.title || 'Content Unlock'}
                          </p>
                          {showVisibility && (
                            visible ? (
                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-400 shrink-0">
                                <Eye size={10} /> Visible
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-rose-50 text-rose-600 dark:bg-rose-500/10 dark:text-rose-400 shrink-0">
                                <EyeOff size={10} /> Hidden
                              </span>
                            )
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2 mt-0.5 text-xs text-slate-400 dark:text-zinc-500">
                          <span>{new Date(pu.created_at).toLocaleDateString()}</span>
                          <span>• {pu.buyer_email || 'Guest'}</span>
                          {hold.cleared ? (
                            <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                              Cleared
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-0.5 text-amber-600 dark:text-amber-400 font-medium">
                              <Clock size={11} /> Hold ({hold.daysLeft}d)
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="text-sm font-bold text-emerald-600 dark:text-emerald-400">
                          +${creatorShare.toFixed(2)}
                        </p>
                        <p className="text-[11px] text-slate-400 dark:text-zinc-500">
                          Gross ${gross.toFixed(2)}
                        </p>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function MiniStat({
  label,
  value,
  tone = 'default',
}: {
  label: string;
  value: string;
  tone?: 'default' | 'emerald' | 'amber' | 'indigo' | 'rose';
}) {
  const colorMap = {
    default: 'text-slate-900 dark:text-white',
    emerald: 'text-emerald-600 dark:text-emerald-400',
    amber: 'text-amber-600 dark:text-amber-400',
    indigo: 'text-indigo-600 dark:text-indigo-400',
    rose: 'text-rose-600 dark:text-rose-400',
  };
  return (
    <div className="rounded-xl bg-slate-50 dark:bg-zinc-800/60 border border-slate-200/70 dark:border-zinc-700/60 p-3">
      <p className="text-[11px] text-slate-500 dark:text-zinc-400">{label}</p>
      <p className={`text-base font-bold mt-0.5 ${colorMap[tone]}`}>{value}</p>
    </div>
  );
}

function EligibilityPill({
  ok,
  label,
  sub,
}: {
  ok: boolean;
  label: string;
  sub: string;
}) {
  return (
    <div
      className={`rounded-xl border px-3 py-2 flex items-start gap-2 ${
        ok
          ? 'bg-emerald-50/60 dark:bg-emerald-500/10 border-emerald-200/70 dark:border-emerald-500/20'
          : 'bg-slate-50 dark:bg-zinc-800/50 border-slate-200/70 dark:border-zinc-700/60'
      }`}
    >
      {ok ? (
        <CheckCircle size={14} className="text-emerald-600 dark:text-emerald-400 mt-0.5 shrink-0" />
      ) : (
        <XCircle size={14} className="text-slate-400 dark:text-zinc-500 mt-0.5 shrink-0" />
      )}
      <div className="min-w-0">
        <p className="text-xs font-semibold text-slate-800 dark:text-zinc-200 truncate">{label}</p>
        <p className="text-[11px] text-slate-500 dark:text-zinc-400 capitalize truncate">{sub}</p>
      </div>
    </div>
  );
}

function CopyRow({
  label,
  value,
  mono,
  copied,
  onCopy,
}: {
  label: string;
  value: string;
  mono?: boolean;
  copied: boolean;
  onCopy: () => void;
}) {
  return (
    <div className="flex items-center justify-between gap-2 py-1 border-b border-slate-200/60 dark:border-zinc-700/50 last:border-0">
      <span className="text-xs text-slate-500 dark:text-zinc-400 shrink-0">{label}</span>
      <div className="flex items-center gap-1.5 min-w-0">
        <span
          className={`text-xs font-semibold text-slate-900 dark:text-white truncate ${
            mono ? 'font-mono' : ''
          }`}
        >
          {value || '—'}
        </span>
        {value && (
          <button
            type="button"
            onClick={onCopy}
            className="p-1 rounded-md text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-slate-200/70 dark:hover:bg-zinc-700 shrink-0"
            title={`Copy ${label}`}
          >
            {copied ? <Check size={12} className="text-emerald-500" /> : <Copy size={12} />}
          </button>
        )}
      </div>
    </div>
  );
}

function DocPreviewCard({
  label,
  url,
  loading,
}: {
  label: string;
  url: string | null;
  loading: boolean;
}) {
  const isPdf = Boolean(url && url.toLowerCase().includes('.pdf'));

  return (
    <div className="rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800/50 p-2.5 space-y-2">
      <div className="flex items-center justify-between text-xs">
        <span className="font-medium text-slate-700 dark:text-zinc-300">{label}</span>
        {url && (
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-indigo-600 dark:text-indigo-400 hover:underline font-medium"
          >
            Open <ExternalLink size={11} />
          </a>
        )}
      </div>
      {loading ? (
        <div className="h-36 flex items-center justify-center text-xs text-slate-400">
          <Loader2 size={16} className="animate-spin mr-1.5" /> Loading...
        </div>
      ) : !url ? (
        <div className="h-36 flex items-center justify-center text-xs text-slate-400">
          Preview unavailable
        </div>
      ) : isPdf ? (
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="h-36 flex flex-col items-center justify-center rounded-lg bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 text-xs text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50/40"
        >
          <FileText size={24} className="mb-1.5" />
          Open PDF Document
        </a>
      ) : (
        <a href={url} target="_blank" rel="noopener noreferrer" className="block">
          <img
            src={url}
            alt={label}
            className="w-full h-36 object-cover rounded-lg border border-slate-200 dark:border-zinc-700"
          />
        </a>
      )}
    </div>
  );
}
