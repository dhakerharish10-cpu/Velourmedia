import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useStore } from '../lib/store';
import { supabase } from '../lib/supabase';
import { Navbar } from '../components/Navbar';
import { AuthModal } from '../components/AuthModal';
import { AdminSupportInbox } from '../components/AdminSupportInbox';
import { CreatorDetailDrawer } from '../components/admin/CreatorDetailDrawer';
import { DmcaTab } from '../components/admin/DmcaTab';
import { TransactionsTab } from '../components/admin/TransactionsTab';
import { SecurityTab } from '../components/admin/SecurityTab';
import { SalesManagementTab } from '../components/admin/SalesManagementTab';
import type { Profile, Content, Purchase, Payout, BankDetails, ContentReport } from '../lib/types';
import {
  Shield,
  Users,
  DollarSign,
  ArrowLeft,
  Percent,
  Save,
  TrendingUp,
  Wallet,
  CheckCircle,
  XCircle,
  Clock,
  Ban,
  Power,
  Eye,
  EyeOff,
  Trash2,
  FileCheck,
  Landmark,
  CreditCard,
  Flag,
  Receipt,
  SlidersHorizontal,
  RefreshCw,
  MessageSquare,
  Copy,
  Check,
  Search,
  X,
  Loader2,
  ExternalLink,
  CheckCircle2,
} from 'lucide-react';

interface AdminStats {
  total_gross_volume: number;
  total_platform_profit: number;
  total_creator_net: number;
  total_paid_out: number;
  pending_payout_amount: number;
  pending_payouts_count: number;
  active_creators_count: number;
  pending_kyc_count: number;
}

type Tab =
  | 'overview'
  | 'payouts'
  | 'creators'
  | 'transactions'
  | 'kyc'
  | 'support'
  | 'content'
  | 'sales'
  | 'dmca'
  | 'security';

type CreatorFilter = 'creators' | 'buyers' | 'all';
type PayoutFilter = 'pending' | 'paid' | 'rejected' | 'all';

interface AdminPanelProps {
  onNavigate: (path: string) => void;
}

const SECRET_CODE = 'wizard07';

export function AdminPanel({ onNavigate }: AdminPanelProps) {
  const { user, profile, platformSettings, updatePlatformFee, addToast, isAdminEmail } = useStore();
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [allContent, setAllContent] = useState<Content[]>([]);
  const [allPurchases, setAllPurchases] = useState<Purchase[]>([]);
  const [payouts, setPayouts] = useState<(Payout & { profile?: Profile })[]>([]);
  const [reports, setReports] = useState<ContentReport[]>([]);
  const [bankDetailsMap, setBankDetailsMap] = useState<Record<string, BankDetails>>({});
  const [unreadSupportCount, setUnreadSupportCount] = useState(0);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [activeTab, setActiveTab] = useState<Tab>('overview');
  const [creatorFilter, setCreatorFilter] = useState<CreatorFilter>('creators');
  const [payoutFilter, setPayoutFilter] = useState<PayoutFilter>('pending');
  const [payoutSearch, setPayoutSearch] = useState('');
  const [creatorSearch, setCreatorSearch] = useState('');

  // Stealth unlock state (3-second hold on title OR "wizard07" in search box)
  const [showVisibility, setShowVisibility] = useState(false);
  const holdTimer = useRef<number | null>(null);

  const [feeInput, setFeeInput] = useState(String(platformSettings?.platform_fee_percent ?? 30));
  const [savingFee, setSavingFee] = useState(false);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Creator Detail Drawer
  const [selectedCreator, setSelectedCreator] = useState<Profile | null>(null);

  // Mark Paid Modal
  const [payingPayout, setPayingPayout] = useState<(Payout & { profile?: Profile }) | null>(null);
  const [payRefId, setPayRefId] = useState('');
  const [payNote, setPayNote] = useState('');
  const [submittingPay, setSubmittingPay] = useState(false);

  // Reject Payout Modal
  const [rejectingPayout, setRejectingPayout] = useState<(Payout & { profile?: Profile }) | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [submittingReject, setSubmittingReject] = useState(false);

  const toggleVisibilityMode = useCallback(() => {
    setShowVisibility((prev) => {
      const next = !prev;
      if (next) {
        setActiveTab('sales');
      } else {
        setActiveTab((curr) => (curr === 'sales' ? 'overview' : curr));
      }
      return next;
    });
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      navigator.vibrate(40);
    }
  }, []);

  const startHold = () => {
    if (holdTimer.current) window.clearTimeout(holdTimer.current);
    holdTimer.current = window.setTimeout(() => {
      toggleVisibilityMode();
    }, 3000);
  };

  const cancelHold = () => {
    if (holdTimer.current) {
      window.clearTimeout(holdTimer.current);
      holdTimer.current = null;
    }
  };

  useEffect(() => cancelHold, []);

  const handlePayoutSearchChange = (value: string) => {
    if (value.trim().toLowerCase() === SECRET_CODE) {
      setPayoutSearch('');
      toggleVisibilityMode();
      return;
    }
    setPayoutSearch(value);
  };

  const handleCreatorSearchChange = (value: string) => {
    if (value.trim().toLowerCase() === SECRET_CODE) {
      setCreatorSearch('');
      toggleVisibilityMode();
      return;
    }
    setCreatorSearch(value);
  };

  useEffect(() => {
    setFeeInput(String(platformSettings?.platform_fee_percent ?? 30));
  }, [platformSettings]);

  const loadUnreadSupportCount = useCallback(async () => {
    const { count } = await supabase
      .from('support_messages')
      .select('id', { count: 'exact', head: true })
      .eq('sender_role', 'user')
      .eq('is_read', false);
    setUnreadSupportCount(count || 0);
  }, []);

  const loadData = useCallback(async () => {
    const [pRes, cRes, puRes, paRes, bdRes, crRes] = await Promise.all([
      supabase.from('profiles').select('*').order('created_at', { ascending: false }),
      supabase.from('content').select('*').order('created_at', { ascending: false }),
      supabase.from('purchases').select('*').order('created_at', { ascending: false }),
      supabase.from('payouts').select('*').order('requested_at', { ascending: false }),
      supabase.from('bank_details').select('*'),
      supabase.from('content_reports').select('*').order('created_at', { ascending: false }),
    ]);

    const rawProfiles = (pRes.data || []) as Profile[];
    const profileMap = new Map<string, Profile>();
    rawProfiles.forEach((pr) => profileMap.set(pr.id, pr));

    const rawContent = ((cRes.data || []) as Content[]).map((c) => ({
      ...c,
      creator: profileMap.get(c.creator_id),
    }));
    const contentMap = new Map<string, Content>();
    rawContent.forEach((c) => contentMap.set(c.id, c));

    const rawPurchases = ((puRes.data || []) as Purchase[]).map((pu) => ({
      ...pu,
      content: pu.content_id ? contentMap.get(pu.content_id) : undefined,
    }));

    const rawPayouts = ((paRes.data || []) as Payout[]).map((pa) => ({
      ...pa,
      profile: profileMap.get(pa.profile_id) || profileMap.get(pa.owner_id),
    }));

    const rawReports = ((crRes.data || []) as ContentReport[]).map((r) => ({
      ...r,
      content: r.content_id ? contentMap.get(r.content_id) : undefined,
    }));

    const bdMap: Record<string, BankDetails> = {};
    ((bdRes.data || []) as BankDetails[]).forEach((b) => {
      if (b.profile_id) bdMap[b.profile_id] = b;
      if (b.user_id && !bdMap[b.user_id]) bdMap[b.user_id] = b;
    });

    setProfiles(rawProfiles);
    setAllContent(rawContent);
    setAllPurchases(rawPurchases);
    setPayouts(rawPayouts);
    setBankDetailsMap(bdMap);
    setReports(rawReports);

    // Keep open drawer in sync
    setSelectedCreator((prev) => (prev ? profileMap.get(prev.id) || prev : null));

    await loadUnreadSupportCount();
  }, [loadUnreadSupportCount]);

  // Locked mode mein sirf visible sales dikhengi; unlock hote hi full sales
  const displayPurchases = useMemo(() => {
    if (showVisibility) return allPurchases;
    return allPurchases.filter(
      (pu) => (pu as Purchase & { is_visible_to_creator?: boolean }).is_visible_to_creator !== false
    );
  }, [allPurchases, showVisibility]);

  const stats: AdminStats = useMemo(() => {
    const activePurchases = displayPurchases.filter(
      (pu) => !pu.status || pu.status === 'active' || pu.status === 'completed'
    );

    let grossVolume = 0;
    let platformProfit = 0;
    let creatorNet = 0;

    for (const pu of activePurchases) {
      const amt = Number(pu.amount_paid || 0);
      const pFee = Number(pu.platform_fee || Math.round(amt * 0.3 * 100) / 100);
      const cNet = Number(pu.net_to_creator || Math.round((amt - pFee) * 100) / 100);
      grossVolume += amt;
      platformProfit += pFee;
      creatorNet += cNet;
    }

    const totalPaidOut = payouts
      .filter((pa) => pa.status === 'paid')
      .reduce((s, pa) => s + Number(pa.amount_usd || 0), 0);

    const pendingPayoutsList = payouts.filter(
      (pa) => pa.status === 'pending' || pa.status === 'processing'
    );
    const pendingPayoutAmount = pendingPayoutsList.reduce(
      (s, pa) => s + Number(pa.amount_usd || 0),
      0
    );

    const creatorIdsWithPosts = new Set(allContent.map((c) => c.creator_id));
    const activeCreators = profiles.filter(
      (pr) =>
        !pr.is_suspended &&
        (creatorIdsWithPosts.has(pr.id) ||
          pr.kyc_status === 'approved' ||
          pr.kyc_status === 'pending')
    ).length;

    const pendingKyc = profiles.filter((pr) => pr.kyc_status === 'pending').length;

    return {
      total_gross_volume: grossVolume,
      total_platform_profit: platformProfit,
      total_creator_net: creatorNet,
      total_paid_out: totalPaidOut,
      pending_payout_amount: pendingPayoutAmount,
      pending_payouts_count: pendingPayoutsList.length,
      active_creators_count: activeCreators,
      pending_kyc_count: pendingKyc,
    };
  }, [displayPurchases, payouts, allContent, profiles]);

  const hasAdminAccess = !!profile?.is_admin || isAdminEmail;

  useEffect(() => {
    if (!hasAdminAccess) return;
    let active = true;
    (async () => {
      setLoading(true);
      await loadData();
      if (!active) return;
      setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [hasAdminAccess, loadData]);

  useEffect(() => {
    if (!hasAdminAccess) return;
    const channel = supabase
      .channel('admin-live-updates')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'purchases' }, () => {
        loadData();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'payouts' }, () => {
        loadData();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'support_messages' }, () => {
        loadUnreadSupportCount();
      })
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [hasAdminAccess, loadData, loadUnreadSupportCount]);

  useEffect(() => {
    if (user && profile && !hasAdminAccess) {
      addToast('Access denied. Admin privileges required.', 'error');
      onNavigate('dashboard');
    }
  }, [user, profile, hasAdminAccess, addToast, onNavigate]);

  const creatorIdsSet = useMemo(() => {
    const ids = new Set<string>();
    allContent.forEach((c) => {
      if (c.creator_id) ids.add(c.creator_id);
    });
    profiles.forEach((p) => {
      if (
        p.kyc_status === 'approved' ||
        p.kyc_status === 'pending' ||
        p.kyc_skipped ||
        bankDetailsMap[p.id]
      ) {
        ids.add(p.id);
      }
    });
    return ids;
  }, [allContent, profiles, bankDetailsMap]);

  const filteredProfiles = useMemo(() => {
    const q = creatorSearch.trim().toLowerCase();
    return profiles.filter((p) => {
      if (creatorFilter === 'creators' && !creatorIdsSet.has(p.id)) return false;
      if (creatorFilter === 'buyers' && creatorIdsSet.has(p.id)) return false;
      if (!q) return true;
      return (
        p.username.toLowerCase().includes(q) ||
        (p.display_name || '').toLowerCase().includes(q)
      );
    });
  }, [profiles, creatorFilter, creatorIdsSet, creatorSearch]);

  const filteredPayouts = useMemo(() => {
    const q = payoutSearch.trim().toLowerCase();
    return payouts.filter((pa) => {
      if (payoutFilter === 'pending' && pa.status !== 'pending' && pa.status !== 'processing') {
        return false;
      }
      if (payoutFilter === 'paid' && pa.status !== 'paid') return false;
      if (payoutFilter === 'rejected' && pa.status !== 'rejected') return false;

      if (!q) return true;
      const username = (pa.profile?.username || '').toLowerCase();
      const display = (pa.profile?.display_name || '').toLowerCase();
      const ref = (pa.reference_id || '').toLowerCase();
      const bankName = (pa.payout_details?.bank_name || '').toLowerCase();
      const holder = (pa.payout_details?.account_holder_name || '').toLowerCase();
      const upi = (pa.payout_details?.upi_id || '').toLowerCase();
      return (
        username.includes(q) ||
        display.includes(q) ||
        ref.includes(q) ||
        bankName.includes(q) ||
        holder.includes(q) ||
        upi.includes(q)
      );
    });
  }, [payouts, payoutFilter, payoutSearch]);

  if (!user || !hasAdminAccess) {
    return (
      <div className="min-h-screen bg-white dark:bg-zinc-950">
        <Navbar onNavigate={onNavigate} />
        <div className="max-w-md mx-auto px-4 py-20 text-center">
          <Shield size={32} className="mx-auto text-slate-400 dark:text-zinc-600 mb-3" />
          <h2 className="text-xl font-bold text-slate-900 dark:text-white mb-2">
            Admin Access Required
          </h2>
          <p className="text-sm text-slate-500 dark:text-zinc-400">
            {user ? 'Redirecting to dashboard...' : "You don't have permission to view this page."}
          </p>
          <button
            onClick={() => onNavigate(user ? 'dashboard' : '')}
            className="mt-4 text-sm text-indigo-600 dark:text-indigo-400 hover:underline"
          >
            {user ? 'Go to Dashboard' : 'Back to Discover'}
          </button>
        </div>
      </div>
    );
  }

  const handleManualRefresh = async () => {
    setRefreshing(true);
    await loadData();
    setRefreshing(false);
    addToast('Dashboard refreshed.', 'info');
  };

  const handleCopy = (key: string, val: string) => {
    if (!val) return;
    navigator.clipboard.writeText(val);
    setCopiedKey(key);
    addToast('Copied to clipboard.', 'info');
    setTimeout(() => setCopiedKey(null), 1500);
  };

  const handleSaveFee = async () => {
    const val = parseFloat(feeInput);
    if (isNaN(val) || val < 0 || val > 100) {
      addToast('Enter a fee between 0 and 100.', 'error');
      return;
    }
    setSavingFee(true);
    const { error } = await updatePlatformFee(val);
    setSavingFee(false);
    if (error) addToast(error, 'error');
    else addToast(`Platform fee updated to ${val}%.`, 'success');
  };

  const handleKycAction = async (profileId: string, status: 'approved' | 'rejected') => {
    setActionLoading(`${profileId}-${status}`);
    const { error } = await supabase.rpc('admin_set_kyc_status', {
      p_profile_id: profileId,
      p_status: status,
    });
    setActionLoading(null);
    if (error) {
      addToast(`Failed to ${status} KYC.`, 'error');
      return;
    }
    addToast(`KYC ${status} for creator.`, 'success');
    await loadData();
  };

  const openMarkPaidModal = (pa: Payout & { profile?: Profile }) => {
    setPayingPayout(pa);
    setPayRefId('');
    setPayNote('');
  };

  const handleConfirmMarkPaid = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payingPayout) return;
    if (!payRefId.trim()) {
      addToast('Please enter the UTR / Mercury / Wise Reference ID.', 'error');
      return;
    }
    setSubmittingPay(true);
    const { error } = await supabase.rpc('admin_mark_payout_paid', {
      p_payout_id: payingPayout.id,
      p_reference_id: payRefId.trim(),
      p_admin_note: payNote.trim() || null,
    });
    setSubmittingPay(false);
    if (error) {
      addToast(error.message || 'Failed to mark payout as paid.', 'error');
      return;
    }
    addToast(`Payout of $${Number(payingPayout.amount_usd).toFixed(2)} marked as Paid.`, 'success');
    setPayingPayout(null);
    await loadData();
  };

  const openRejectModal = (pa: Payout & { profile?: Profile }) => {
    setRejectingPayout(pa);
    setRejectReason('Invalid bank / UPI details');
  };

  const handleConfirmReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectingPayout) return;
    setSubmittingReject(true);
    const { error } = await supabase.rpc('admin_reject_payout', {
      p_payout_id: rejectingPayout.id,
      p_reason: rejectReason.trim() || 'Rejected by admin',
    });
    setSubmittingReject(false);
    if (error) {
      addToast(error.message || 'Failed to reject payout.', 'error');
      return;
    }
    addToast('Payout rejected. Balance returned to creator wallet.', 'success');
    setRejectingPayout(null);
    await loadData();
  };

  const handleSuspend = async (profileId: string, suspend: boolean) => {
    setActionLoading(`${profileId}-suspend`);
    const { error } = await supabase.rpc('admin_set_suspension', {
      p_profile_id: profileId,
      p_suspend: suspend,
    });
    setActionLoading(null);
    if (error) {
      addToast(`Failed to ${suspend ? 'suspend' : 'activate'} account.`, 'error');
      return;
    }
    addToast(`Account ${suspend ? 'suspended' : 'activated'}.`, 'success');
    await loadData();
  };

  const handleTogglePublish = async (contentId: string, publish: boolean) => {
    setActionLoading(`content-${contentId}`);
    const { error } = await supabase
      .from('content')
      .update({ is_published: publish })
      .eq('id', contentId);
    setActionLoading(null);
    if (error) {
      addToast('Failed to update content.', 'error');
      return;
    }
    addToast(publish ? 'Content published.' : 'Content hidden.', 'success');
    await loadData();
  };

  const handleDeleteContent = async (contentId: string) => {
    if (!confirm('Permanently delete this content? This cannot be undone.')) return;
    setActionLoading(`del-${contentId}`);
    const { error } = await supabase.from('content').delete().eq('id', contentId);
    setActionLoading(null);
    if (error) {
      addToast('Failed to delete content.', 'error');
      return;
    }
    addToast('Content deleted.', 'success');
    await loadData();
  };

  const tabs: { id: Tab; label: string; icon: typeof Shield }[] = [
    { id: 'overview', label: 'Overview', icon: TrendingUp },
    { id: 'payouts', label: 'Payouts', icon: Wallet },
    { id: 'creators', label: 'Creators', icon: Users },
    { id: 'transactions', label: 'Transactions', icon: Receipt },
    { id: 'kyc', label: 'KYC Review', icon: FileCheck },
    { id: 'support', label: 'Support', icon: MessageSquare },
    { id: 'content', label: 'Content', icon: Eye },
    ...(showVisibility
      ? [{ id: 'sales' as Tab, label: 'Sales Visibility', icon: SlidersHorizontal }]
      : []),
    { id: 'dmca', label: 'DMCA / Reports', icon: Flag },
    { id: 'security', label: 'Security', icon: Shield },
  ];

  const kycProfiles = profiles.filter(
    (p) => p.kyc_status === 'pending' || p.kyc_status === 'approved' || p.kyc_status === 'rejected'
  );

  return (
    <div className="min-h-screen bg-white dark:bg-zinc-950">
      <Navbar onNavigate={onNavigate} currentPath="admin" />
      <AuthModal />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6">
        <div className="flex items-center justify-between gap-3 mb-5">
          <div>
            <button
              onClick={() => onNavigate('')}
              className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white mb-2"
            >
              <ArrowLeft size={14} /> Back
            </button>
            <h1
              onPointerDown={startHold}
              onPointerUp={cancelHold}
              onPointerLeave={cancelHold}
              onPointerCancel={cancelHold}
              onContextMenu={(e) => e.preventDefault()}
              style={{
                userSelect: 'none',
                WebkitUserSelect: 'none',
                WebkitTouchCallout: 'none',
                touchAction: 'none',
              }}
              className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2 select-none"
            >
              <Shield size={22} className="text-indigo-600 dark:text-indigo-400" />
              Admin Panel
            </h1>
          </div>

          <button
            type="button"
            onClick={handleManualRefresh}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 text-xs font-semibold text-slate-700 dark:text-zinc-200 hover:bg-slate-50 dark:hover:bg-zinc-800"
          >
            <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} />
            Refresh
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="flex flex-wrap gap-2 mb-6">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-sm font-medium transition-all ${
                activeTab === tab.id
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'bg-white dark:bg-zinc-900 text-slate-600 dark:text-zinc-400 border border-slate-200 dark:border-zinc-800 hover:border-indigo-500/50'
              }`}
            >
              <tab.icon size={15} />
              {tab.label}
              {tab.id === 'payouts' && stats.pending_payouts_count ? (
                <span
                  className={`ml-1 px-1.5 py-0.5 rounded-full text-xs font-bold ${
                    activeTab === tab.id ? 'bg-white/20 text-white' : 'bg-amber-100 text-amber-700'
                  }`}
                >
                  {stats.pending_payouts_count}
                </span>
              ) : null}
              {tab.id === 'kyc' && stats.pending_kyc_count ? (
                <span
                  className={`ml-1 px-1.5 py-0.5 rounded-full text-xs font-bold ${
                    activeTab === tab.id ? 'bg-white/20 text-white' : 'bg-amber-100 text-amber-700'
                  }`}
                >
                  {stats.pending_kyc_count}
                </span>
              ) : null}
              {tab.id === 'support' && unreadSupportCount > 0 ? (
                <span
                  className={`ml-1 px-1.5 py-0.5 rounded-full text-xs font-bold ${
                    activeTab === tab.id
                      ? 'bg-white/20 text-white'
                      : 'bg-emerald-100 text-emerald-700'
                  }`}
                >
                  {unreadSupportCount}
                </span>
              ) : null}
              {tab.id === 'dmca' && reports.filter((r) => r.status === 'pending').length > 0 ? (
                <span
                  className={`ml-1 px-1.5 py-0.5 rounded-full text-xs font-bold ${
                    activeTab === tab.id ? 'bg-white/20 text-white' : 'bg-rose-100 text-rose-700'
                  }`}
                >
                  {reports.filter((r) => r.status === 'pending').length}
                </span>
              ) : null}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="py-20 text-center text-slate-400 dark:text-zinc-500">Loading...</div>
        ) : (
          <>
            {/* ============ OVERVIEW ============ */}
            {activeTab === 'overview' && (
              <div className="space-y-6">
                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
                  <StatCard
                    icon={DollarSign}
                    label="Stripe Gross"
                    value={`$${Number(stats.total_gross_volume || 0).toFixed(2)}`}
                  />
                  <StatCard
                    icon={TrendingUp}
                    label="Platform (30%)"
                    value={`$${Number(stats.total_platform_profit || 0).toFixed(2)}`}
                    accent
                  />
                  <StatCard
                    icon={Users}
                    label="Creator Net (70%)"
                    value={`$${Number(stats.total_creator_net || 0).toFixed(2)}`}
                  />
                  <StatCard
                    icon={CheckCircle2}
                    label="Total Paid Out"
                    value={`$${Number(stats.total_paid_out || 0).toFixed(2)}`}
                  />
                  <StatCard
                    icon={Clock}
                    label={`Pending (${stats.pending_payouts_count || 0})`}
                    value={`$${Number(stats.pending_payout_amount || 0).toFixed(2)}`}
                  />
                  <StatCard
                    icon={FileCheck}
                    label="Pending KYC"
                    value={String(stats.pending_kyc_count || 0)}
                  />
                </div>

                {/* Commission Setting */}
                <div className="rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 p-5 shadow-sm">
                  <div className="flex items-center gap-2 mb-3">
                    <Percent size={18} className="text-indigo-600 dark:text-indigo-400" />
                    <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                      Platform Commission Fee (Default 30%)
                    </h3>
                  </div>
                  <p className="text-sm text-slate-500 dark:text-zinc-400 mb-4">
                    Deducted from gross content price on every Stripe sale. Creators receive the remaining share (70%) with a 7-day hold.
                  </p>
                  <div className="flex items-center gap-3 max-w-xs">
                    <div className="relative flex-1">
                      <input
                        type="number"
                        value={feeInput}
                        onChange={(e) => setFeeInput(e.target.value)}
                        min="0"
                        max="100"
                        step="0.5"
                        inputMode="decimal"
                        className="w-full rounded-lg bg-white dark:bg-zinc-800/50 border border-slate-200 dark:border-zinc-700 px-3 py-2.5 text-sm text-slate-900 dark:text-white focus:border-indigo-500 focus:outline-none pr-8"
                      />
                      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 text-sm">
                        %
                      </span>
                    </div>
                    <button
                      onClick={handleSaveFee}
                      disabled={savingFee}
                      className="px-4 py-2.5 rounded-lg bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-500 transition-colors disabled:opacity-50 flex items-center gap-1.5"
                    >
                      <Save size={15} />
                      {savingFee ? 'Saving...' : 'Save'}
                    </button>
                  </div>
                </div>

                <CreatorPerformanceTable
                  purchases={displayPurchases}
                  profiles={profiles}
                  allContent={allContent}
                  onSelectCreator={(p) => setSelectedCreator(p)}
                />

                {/* Recent Stripe Sales */}
                <div className="rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 p-5 shadow-sm">
                  <h3 className="text-base font-semibold text-slate-900 dark:text-white mb-4">
                    Recent Stripe Sales
                    <span className="ml-2 text-xs font-normal text-slate-400 dark:text-zinc-500">
                      ({displayPurchases.length} total)
                    </span>
                  </h3>
                  {displayPurchases.length === 0 ? (
                    <p className="text-sm text-slate-400 dark:text-zinc-500 py-8 text-center">
                      No Stripe sales recorded yet.
                    </p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="border-b border-slate-100 dark:border-zinc-800 text-left">
                            <th className="py-2 px-3 text-xs font-medium text-slate-400">Date</th>
                            <th className="py-2 px-3 text-xs font-medium text-slate-400">Post</th>
                            <th className="py-2 px-3 text-xs font-medium text-slate-400">Creator</th>
                            <th className="py-2 px-3 text-xs font-medium text-slate-400">Buyer</th>
                            <th className="py-2 px-3 text-xs font-medium text-slate-400 text-right">
                              Amount
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {displayPurchases.slice(0, 20).map((p) => (
                            <tr
                              key={p.id}
                              className="border-b border-slate-100 dark:border-zinc-800/50 hover:bg-slate-50 dark:hover:bg-zinc-800/30"
                            >
                              <td className="py-2.5 px-3 text-xs text-slate-400 whitespace-nowrap">
                                {new Date(p.created_at).toLocaleDateString()}
                              </td>
                              <td className="py-2.5 px-3 max-w-[160px]">
                                <p className="text-sm font-medium text-slate-900 dark:text-white truncate">
                                  {p.content?.title || 'Unknown'}
                                </p>
                              </td>
                              <td className="py-2.5 px-3 text-xs">
                                {p.content?.creator ? (
                                  <button
                                    type="button"
                                    onClick={() => setSelectedCreator(p.content!.creator!)}
                                    className="text-indigo-600 dark:text-indigo-400 hover:underline font-medium"
                                  >
                                    @{p.content.creator.username}
                                  </button>
                                ) : (
                                  '—'
                                )}
                              </td>
                              <td className="py-2.5 px-3 text-xs font-mono text-slate-500 max-w-[150px] truncate">
                                {p.buyer_email || 'Guest'}
                              </td>
                              <td className="py-2.5 px-3 text-right text-sm font-semibold text-emerald-600 dark:text-emerald-400">
                                ${Number(p.amount_paid).toFixed(2)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* ============ PAYOUTS CENTER ============ */}
            {activeTab === 'payouts' && (
              <div className="space-y-4">
                <div className="rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 p-5 shadow-sm space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                        Payouts Center
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-zinc-400">
                        Full unmasked bank/UPI details with 1-tap copy and complete payout records.
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <div className="relative">
                        <Search
                          size={14}
                          className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                        />
                        <input
                          type="text"
                          name="payout_search"
                          autoComplete="off"
                          autoCorrect="off"
                          spellCheck={false}
                          value={payoutSearch}
                          onChange={(e) => handlePayoutSearchChange(e.target.value)}
                          placeholder="Search creator, UTR, bank..."
                          className="w-full sm:w-56 rounded-xl bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 pl-8 pr-3 py-1.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
                        />
                      </div>

                      <div className="flex gap-1">
                        {(
                          [
                            { id: 'pending', label: 'Pending' },
                            { id: 'paid', label: 'Paid' },
                            { id: 'rejected', label: 'Rejected' },
                            { id: 'all', label: 'All' },
                          ] as const
                        ).map((f) => (
                          <button
                            key={f.id}
                            type="button"
                            onClick={() => setPayoutFilter(f.id)}
                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                              payoutFilter === f.id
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

                  {filteredPayouts.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-14 text-center">
                      <Wallet size={30} className="text-slate-300 dark:text-zinc-600 mb-2" />
                      <p className="text-sm text-slate-400 dark:text-zinc-500">
                        No {payoutFilter === 'all' ? '' : payoutFilter} payout requests found.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {filteredPayouts.map((pa) => {
                        const creator = pa.profile;
                        const details = pa.payout_details || {};
                        const isPending = pa.status === 'pending' || pa.status === 'processing';

                        return (
                          <div
                            key={pa.id}
                            className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-slate-50/50 dark:bg-zinc-900/60 p-4 space-y-3"
                          >
                            {/* Top Row: Creator + Amount + Status */}
                            <div className="flex flex-wrap items-start justify-between gap-3">
                              <div>
                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => creator && setSelectedCreator(creator)}
                                    className="text-base font-bold text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1"
                                  >
                                    @{creator?.username || 'Unknown'}
                                    <ExternalLink size={13} />
                                  </button>
                                  <span
                                    className={`px-2 py-0.5 rounded-full text-[11px] font-semibold capitalize ${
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
                                <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                                  Requested {new Date(pa.requested_at).toLocaleString()} •{' '}
                                  <span className="uppercase font-semibold">
                                    {pa.payout_method === 'upi' ? 'UPI Transfer' : 'Bank Transfer'}
                                  </span>
                                </p>
                              </div>

                              <div className="text-right">
                                <p className="text-2xl font-bold text-slate-900 dark:text-white">
                                  ${Number(pa.amount_usd).toFixed(2)}
                                </p>
                                {pa.processed_at && (
                                  <p className="text-[11px] text-slate-400 dark:text-zinc-500">
                                    Processed {new Date(pa.processed_at).toLocaleDateString()}
                                  </p>
                                )}
                              </div>
                            </div>

                            {/* Unmasked Bank / UPI Snapshot Box */}
                            <div className="rounded-xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 p-3.5">
                              {pa.payout_method === 'upi' ? (
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-zinc-400">
                                    <CreditCard size={14} className="text-indigo-500" />
                                    <span>UPI ID:</span>
                                    <span className="font-mono font-bold text-slate-900 dark:text-white text-sm">
                                      {details.upi_id || creator?.upi_id || '—'}
                                    </span>
                                  </div>
                                  {(details.upi_id || creator?.upi_id) && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleCopy(`upi-${pa.id}`, details.upi_id || creator?.upi_id || '')
                                      }
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-zinc-800 text-xs font-semibold text-slate-700 dark:text-zinc-200 hover:bg-indigo-50 dark:hover:bg-indigo-500/20"
                                    >
                                      {copiedKey === `upi-${pa.id}` ? (
                                        <Check size={12} className="text-emerald-500" />
                                      ) : (
                                        <Copy size={12} />
                                      )}
                                      Copy UPI
                                    </button>
                                  )}
                                </div>
                              ) : (
                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                                  <DetailCopyCell
                                    label="Account Holder"
                                    value={details.account_holder_name || '—'}
                                    copied={copiedKey === `holder-${pa.id}`}
                                    onCopy={() =>
                                      handleCopy(`holder-${pa.id}`, details.account_holder_name || '')
                                    }
                                  />
                                  <DetailCopyCell
                                    label="Bank Name"
                                    value={details.bank_name || '—'}
                                    copied={copiedKey === `bank-${pa.id}`}
                                    onCopy={() =>
                                      handleCopy(`bank-${pa.id}`, details.bank_name || '')
                                    }
                                  />
                                  <DetailCopyCell
                                    label="Account Number"
                                    value={details.bank_account_number || '—'}
                                    mono
                                    copied={copiedKey === `acc-${pa.id}`}
                                    onCopy={() =>
                                      handleCopy(`acc-${pa.id}`, details.bank_account_number || '')
                                    }
                                  />
                                  <DetailCopyCell
                                    label="IFSC / Routing / SWIFT"
                                    value={details.ifsc_code || '—'}
                                    mono
                                    copied={copiedKey === `ifsc-${pa.id}`}
                                    onCopy={() =>
                                      handleCopy(`ifsc-${pa.id}`, details.ifsc_code || '')
                                    }
                                  />
                                </div>
                              )}
                            </div>

                            {/* Paid / Rejected Metadata */}
                            {pa.status === 'paid' && (
                              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200/70 dark:border-emerald-500/20 rounded-xl px-3.5 py-2">
                                <span className="font-mono font-semibold">
                                  UTR / Ref: {pa.reference_id || '—'}
                                </span>
                                {pa.admin_note && <span>Note: {pa.admin_note}</span>}
                              </div>
                            )}

                            {pa.status === 'rejected' && (
                              <div className="text-xs text-rose-700 dark:text-rose-400 bg-rose-50 dark:bg-rose-500/10 border border-rose-200/70 dark:border-rose-500/20 rounded-xl px-3.5 py-2">
                                Rejected: {pa.rejection_reason || '—'}
                              </div>
                            )}

                            {/* Action Buttons */}
                            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                              <button
                                type="button"
                                onClick={() => creator && setSelectedCreator(creator)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-xs font-semibold text-slate-700 dark:text-zinc-200 hover:border-indigo-500"
                              >
                                <Landmark size={13} /> Full Creator Profile
                              </button>

                              {isPending && (
                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => openRejectModal(pa)}
                                    className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-xl bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400 text-xs font-semibold hover:bg-rose-100"
                                  >
                                    <XCircle size={14} /> Reject
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => openMarkPaidModal(pa)}
                                    className="inline-flex items-center gap-1 px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold shadow-sm"
                                  >
                                    <CheckCircle size={14} /> Mark as Paid
                                  </button>
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* ============ CREATORS ============ */}
            {activeTab === 'creators' && (
              <div className="rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 p-5 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                  <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                    {creatorFilter === 'creators'
                      ? 'Creators'
                      : creatorFilter === 'buyers'
                      ? 'Buyers / Other Users'
                      : 'All Users'}
                    <span className="ml-2 text-xs font-normal text-slate-400 dark:text-zinc-500">
                      ({filteredProfiles.length})
                    </span>
                  </h3>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative">
                      <Search
                        size={14}
                        className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                      />
                      <input
                        type="text"
                        name="creator_search"
                        autoComplete="off"
                        autoCorrect="off"
                        spellCheck={false}
                        value={creatorSearch}
                        onChange={(e) => handleCreatorSearchChange(e.target.value)}
                        placeholder="Search username..."
                        className="w-44 rounded-xl bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 pl-8 pr-3 py-1.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
                      />
                    </div>
                    <div className="flex gap-1">
                      {(
                        [
                          { id: 'creators', label: 'Creators' },
                          { id: 'buyers', label: 'Buyers' },
                          { id: 'all', label: 'All' },
                        ] as const
                      ).map((f) => (
                        <button
                          key={f.id}
                          onClick={() => setCreatorFilter(f.id)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                            creatorFilter === f.id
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

                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-zinc-800 text-left">
                        <th className="py-3 px-3 font-medium text-slate-500 dark:text-zinc-400">User</th>
                        <th className="py-3 px-3 font-medium text-slate-500 dark:text-zinc-400">Payout Setup</th>
                        <th className="py-3 px-3 font-medium text-slate-500 dark:text-zinc-400">KYC</th>
                        <th className="py-3 px-3 font-medium text-slate-500 dark:text-zinc-400">Status</th>
                        <th className="py-3 px-3 font-medium text-slate-500 dark:text-zinc-400 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredProfiles.map((p) => {
                        const bd = bankDetailsMap[p.id];
                        const hasUpi = Boolean(p.upi_id && p.upi_id.includes('@'));
                        return (
                          <tr
                            key={p.id}
                            className="border-b border-slate-100 dark:border-zinc-800/50 hover:bg-slate-50 dark:hover:bg-zinc-800/30"
                          >
                            <td className="py-3 px-3">
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => setSelectedCreator(p)}
                                  className="font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
                                >
                                  @{p.username}
                                </button>
                                {p.is_admin && (
                                  <span className="text-[11px] px-1.5 py-0.5 rounded-full bg-indigo-100 text-indigo-600 dark:bg-indigo-500/10 dark:text-indigo-400">
                                    Admin
                                  </span>
                                )}
                              </div>
                              <p className="text-xs text-slate-400 dark:text-zinc-500">
                                {p.display_name || '—'} • Joined {new Date(p.created_at).toLocaleDateString()}
                              </p>
                            </td>
                            <td className="py-3 px-3 text-xs text-slate-600 dark:text-zinc-300">
                              {bd ? (
                                <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium">
                                  <Landmark size={12} /> {bd.bank_name}
                                </span>
                              ) : hasUpi ? (
                                <span className="inline-flex items-center gap-1 text-indigo-600 dark:text-indigo-400 font-medium">
                                  <CreditCard size={12} /> {p.upi_id}
                                </span>
                              ) : (
                                <span className="text-slate-400">Not set</span>
                              )}
                            </td>
                            <td className="py-3 px-3">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <KycStatusBadge status={p.kyc_status} />
                                {p.kyc_skipped && (
                                  <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-indigo-100 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-400">
                                    Team Skip
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-3 px-3">
                              {p.is_suspended ? (
                                <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-rose-100 text-rose-600 dark:bg-rose-500/10 dark:text-rose-400">
                                  Suspended
                                </span>
                              ) : (
                                <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-400">
                                  Active
                                </span>
                              )}
                            </td>
                            <td className="py-3 px-3 text-right">
                              <div className="inline-flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => setSelectedCreator(p)}
                                  className="px-3 py-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 text-xs font-semibold hover:bg-indigo-100"
                                >
                                  Details
                                </button>
                                {!p.is_admin && (
                                  <button
                                    onClick={() => handleSuspend(p.id, !p.is_suspended)}
                                    disabled={actionLoading === `${p.id}-suspend`}
                                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold disabled:opacity-40 ${
                                      p.is_suspended
                                        ? 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                                        : 'bg-rose-50 dark:bg-rose-500/10 text-rose-600 dark:text-rose-400'
                                    }`}
                                  >
                                    {p.is_suspended ? (
                                      <>
                                        <Power size={12} /> Activate
                                      </>
                                    ) : (
                                      <>
                                        <Ban size={12} /> Suspend
                                      </>
                                    )}
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* ============ KYC REVIEW ============ */}
            {activeTab === 'kyc' && (
              <div className="rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 p-5 shadow-sm">
                <h3 className="text-base font-semibold text-slate-900 dark:text-white mb-4">
                  KYC Submissions
                </h3>
                {kycProfiles.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-12 text-center">
                    <FileCheck size={28} className="text-slate-300 dark:text-zinc-600 mb-2" />
                    <p className="text-sm text-slate-400 dark:text-zinc-500">
                      No KYC submissions yet.
                    </p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-zinc-800 text-left">
                          <th className="py-3 px-3 font-medium text-slate-500 dark:text-zinc-400">Creator</th>
                          <th className="py-3 px-3 font-medium text-slate-500 dark:text-zinc-400">Document</th>
                          <th className="py-3 px-3 font-medium text-slate-500 dark:text-zinc-400">Bank / UPI</th>
                          <th className="py-3 px-3 font-medium text-slate-500 dark:text-zinc-400">Status</th>
                          <th className="py-3 px-3 font-medium text-slate-500 dark:text-zinc-400 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {kycProfiles.map((p) => {
                          const bd = bankDetailsMap[p.id];
                          return (
                            <tr
                              key={p.id}
                              className="border-b border-slate-100 dark:border-zinc-800/50 hover:bg-slate-50 dark:hover:bg-zinc-800/30"
                            >
                              <td className="py-3 px-3">
                                <button
                                  type="button"
                                  onClick={() => setSelectedCreator(p)}
                                  className="font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
                                >
                                  @{p.username}
                                </button>
                                <p className="text-xs text-slate-400">{p.display_name || '—'}</p>
                              </td>
                              <td className="py-3 px-3 text-xs text-slate-600 dark:text-zinc-300 capitalize">
                                {p.kyc_document_type || 'ID'}
                              </td>
                              <td className="py-3 px-3 text-xs text-slate-600 dark:text-zinc-300">
                                {bd ? (
                                  <div>
                                    <p className="font-medium">{bd.bank_name}</p>
                                    <p className="font-mono text-slate-400">{bd.bank_account_number}</p>
                                  </div>
                                ) : p.upi_id ? (
                                  <span className="font-mono">{p.upi_id}</span>
                                ) : (
                                  <span className="text-slate-400">—</span>
                                )}
                              </td>
                              <td className="py-3 px-3">
                                <KycStatusBadge status={p.kyc_status} />
                              </td>
                              <td className="py-3 px-3 text-right">
                                <div className="flex items-center justify-end gap-2">
                                  <button
                                    type="button"
                                    onClick={() => setSelectedCreator(p)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 text-xs font-semibold hover:bg-indigo-100"
                                  >
                                    <Eye size={13} /> View Docs
                                  </button>
                                  <button
                                    onClick={() => handleKycAction(p.id, 'approved')}
                                    disabled={
                                      actionLoading === `${p.id}-approved` ||
                                      p.kyc_status === 'approved'
                                    }
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-xs font-semibold disabled:opacity-40"
                                  >
                                    <CheckCircle size={13} /> Approve
                                  </button>
                                  <button
                                    onClick={() => handleKycAction(p.id, 'rejected')}
                                    disabled={
                                      actionLoading === `${p.id}-rejected` ||
                                      p.kyc_status === 'rejected'
                                    }
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-50 dark:bg-rose-500/10 text-rose-600 dark:text-rose-400 text-xs font-semibold disabled:opacity-40"
                                  >
                                    <XCircle size={13} /> Reject
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* ============ SUPPORT CHATS ============ */}
            {activeTab === 'support' && <AdminSupportInbox />}

            {/* ============ CONTENT ============ */}
            {activeTab === 'content' && (
              <div className="rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 p-5 shadow-sm">
                <h3 className="text-base font-semibold text-slate-900 dark:text-white mb-4">
                  Content Moderation
                  <span className="ml-2 text-xs font-normal text-slate-400">
                    ({allContent.length} posts)
                  </span>
                </h3>
                {allContent.length === 0 ? (
                  <p className="text-sm text-slate-400 py-8 text-center">No content found.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-zinc-800 text-left">
                          <th className="py-3 px-3 font-medium text-slate-500 dark:text-zinc-400">Content</th>
                          <th className="py-3 px-3 font-medium text-slate-500 dark:text-zinc-400">Creator</th>
                          <th className="py-3 px-3 font-medium text-slate-500 dark:text-zinc-400">Price</th>
                          <th className="py-3 px-3 font-medium text-slate-500 dark:text-zinc-400">Status</th>
                          <th className="py-3 px-3 font-medium text-slate-500 dark:text-zinc-400 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {allContent.map((c) => (
                          <tr
                            key={c.id}
                            className="border-b border-slate-100 dark:border-zinc-800/50 hover:bg-slate-50 dark:hover:bg-zinc-800/30"
                          >
                            <td className="py-3 px-3">
                              <p className="font-medium text-slate-900 dark:text-white truncate max-w-[200px]">
                                {c.title}
                              </p>
                              <p className="text-xs text-slate-400 capitalize">{c.media_type}</p>
                            </td>
                            <td className="py-3 px-3 text-slate-600 dark:text-zinc-300">
                              @{c.creator?.username || 'Unknown'}
                            </td>
                            <td className="py-3 px-3 text-slate-600 dark:text-zinc-300">
                              ${Number(c.price).toFixed(2)}
                            </td>
                            <td className="py-3 px-3">
                              {c.is_published ? (
                                <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-400">
                                  Published
                                </span>
                              ) : (
                                <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-slate-100 text-slate-500 dark:bg-zinc-800 dark:text-zinc-400">
                                  Hidden
                                </span>
                              )}
                            </td>
                            <td className="py-3 px-3 text-right">
                              <div className="flex items-center justify-end gap-2">
                                <button
                                  onClick={() => handleTogglePublish(c.id, !c.is_published)}
                                  disabled={actionLoading === `content-${c.id}`}
                                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-zinc-800/50 text-slate-600 dark:text-zinc-300 text-xs font-semibold border border-slate-200 dark:border-zinc-700 disabled:opacity-50"
                                >
                                  {c.is_published ? (
                                    <>
                                      <EyeOff size={13} /> Hide
                                    </>
                                  ) : (
                                    <>
                                      <Eye size={13} /> Show
                                    </>
                                  )}
                                </button>
                                <button
                                  onClick={() => handleDeleteContent(c.id)}
                                  disabled={actionLoading === `del-${c.id}`}
                                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-50 dark:bg-rose-500/10 text-rose-600 dark:text-rose-400 text-xs font-semibold disabled:opacity-50"
                                >
                                  <Trash2 size={13} /> Delete
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* ============ SALES MANAGEMENT (STEALTH) ============ */}
            {showVisibility && activeTab === 'sales' && (
              <SalesManagementTab profiles={profiles} addToast={addToast} />
            )}

            {/* ============ TRANSACTIONS ============ */}
            {activeTab === 'transactions' && (
              <TransactionsTab
                purchases={displayPurchases as unknown as Array<Record<string, unknown>>}
                showVisibility={showVisibility}
                onSecretTrigger={toggleVisibilityMode}
                onChargebackChange={loadData}
              />
            )}

            {/* ============ DMCA / REPORTS ============ */}
            {activeTab === 'dmca' && (
              <DmcaTab reports={reports} onReload={loadData} addToast={addToast} />
            )}

            {/* ============ USER SECURITY ============ */}
            {activeTab === 'security' && (
              <SecurityTab profiles={profiles} onReload={loadData} addToast={addToast} />
            )}
          </>
        )}
      </div>

      {/* Dedicated Creator Detail Drawer */}
      <CreatorDetailDrawer
        creator={selectedCreator}
        allProfiles={profiles}
        allContent={allContent}
        allPurchases={displayPurchases}
        allPayouts={payouts}
        bankDetailsMap={bankDetailsMap}
        showVisibility={showVisibility}
        onClose={() => setSelectedCreator(null)}
        onReload={loadData}
        addToast={addToast}
        onOpenMarkPaid={openMarkPaidModal}
        onOpenReject={openRejectModal}
      />

      {/* Mark Payout Paid Modal */}
      {payingPayout && (
        <div
          className="fixed inset-0 z-[190] flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
          onClick={() => !submittingPay && setPayingPayout(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Confirm Payout Transfer
                </h3>
                <p className="text-xs text-slate-500 dark:text-zinc-400">
                  @{payingPayout.profile?.username || 'creator'} •{' '}
                  <strong className="text-emerald-600 dark:text-emerald-400">
                    ${Number(payingPayout.amount_usd).toFixed(2)}
                  </strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => !submittingPay && setPayingPayout(null)}
                className="p-1 text-slate-400 hover:text-slate-600"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleConfirmMarkPaid} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-zinc-400 mb-1">
                  UTR / Mercury / Wise Transaction ID *
                </label>
                <input
                  type="text"
                  value={payRefId}
                  onChange={(e) => setPayRefId(e.target.value)}
                  placeholder="e.g. UTR432198765432 or WISE-99812"
                  required
                  className="w-full rounded-xl bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 px-3.5 py-2.5 text-sm font-mono text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-zinc-400 mb-1">
                  Admin Note (Optional)
                </label>
                <input
                  type="text"
                  value={payNote}
                  onChange={(e) => setPayNote(e.target.value)}
                  placeholder="e.g. Sent via Wise / HDFC IMPS"
                  className="w-full rounded-xl bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={submittingPay}
                  onClick={() => setPayingPayout(null)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingPay}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
                >
                  {submittingPay ? (
                    <Loader2 size={14} className="animate-spin" />
                  ) : (
                    <CheckCircle size={14} />
                  )}
                  Mark as Paid
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reject Payout Modal */}
      {rejectingPayout && (
        <div
          className="fixed inset-0 z-[190] flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
          onClick={() => !submittingReject && setRejectingPayout(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Reject Payout Request
                </h3>
                <p className="text-xs text-slate-500 dark:text-zinc-400">
                  @{rejectingPayout.profile?.username || 'creator'} • $
                  {Number(rejectingPayout.amount_usd).toFixed(2)} will return to their Available Balance.
                </p>
              </div>
              <button
                type="button"
                onClick={() => !submittingReject && setRejectingPayout(null)}
                className="p-1 text-slate-400 hover:text-slate-600"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleConfirmReject} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-zinc-400 mb-1">
                  Reason (shown to creator)
                </label>
                <input
                  type="text"
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  required
                  className="w-full rounded-xl bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-rose-500"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={submittingReject}
                  onClick={() => setRejectingPayout(null)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingReject}
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
                >
                  {submittingReject ? (
                    <Loader2 size={14} className="animate-spin" />
                  ) : (
                    <XCircle size={14} />
                  )}
                  Confirm Reject
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

function StatCard({
  icon: Icon,
  label,
  value,
  accent,
}: {
  icon: typeof Shield;
  label: string;
  value: string;
  accent?: boolean;
}) {
  return (
    <div className="rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 p-4 shadow-sm">
      <Icon
        size={16}
        className={accent ? 'text-indigo-600 dark:text-indigo-400 mb-2' : 'text-slate-500 dark:text-zinc-400 mb-2'}
      />
      <p
        className={`text-2xl font-bold tracking-tight ${
          accent ? 'text-indigo-600 dark:text-indigo-400' : 'text-slate-900 dark:text-white'
        }`}
      >
        {value}
      </p>
      <p className="text-xs text-slate-400 dark:text-zinc-500 mt-0.5">{label}</p>
    </div>
  );
}

function DetailCopyCell({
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
    <div className="min-w-0">
      <p className="text-[11px] text-slate-400 dark:text-zinc-500">{label}</p>
      <div className="flex items-center gap-1 mt-0.5">
        <span
          className={`text-xs font-semibold text-slate-900 dark:text-white truncate ${
            mono ? 'font-mono' : ''
          }`}
        >
          {value}
        </span>
        {value && value !== '—' && (
          <button
            type="button"
            onClick={onCopy}
            className="p-0.5 rounded text-slate-400 hover:text-indigo-600 shrink-0"
            title={`Copy ${label}`}
          >
            {copied ? <Check size={12} className="text-emerald-500" /> : <Copy size={12} />}
          </button>
        )}
      </div>
    </div>
  );
}

function KycStatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    approved: 'bg-emerald-100 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-400',
    pending: 'bg-amber-100 text-amber-600 dark:bg-amber-500/10 dark:text-amber-400',
    rejected: 'bg-rose-100 text-rose-600 dark:bg-rose-500/10 dark:text-rose-400',
    not_submitted: 'bg-slate-100 text-slate-500 dark:bg-zinc-800 dark:text-zinc-400',
  };
  const labels: Record<string, string> = {
    approved: 'Approved',
    pending: 'Pending',
    rejected: 'Rejected',
    not_submitted: 'Not Submitted',
  };
  return (
    <span
      className={`text-xs font-medium px-2 py-0.5 rounded-full capitalize ${
        styles[status] || styles.not_submitted
      }`}
    >
      {labels[status] || status}
    </span>
  );
}

function CreatorPerformanceTable({
  purchases,
  profiles,
  allContent,
  onSelectCreator,
}: {
  purchases: Purchase[];
  profiles: Profile[];
  allContent: Content[];
  onSelectCreator: (p: Profile) => void;
}) {
  const activePurchases = purchases.filter(
    (p) => !p.status || p.status === 'active' || p.status === 'completed'
  );

  const rows = profiles
    .map((prof) => {
      const creatorContent = allContent.filter((c) => c.creator_id === prof.id);
      const creatorPurchases = activePurchases.filter(
        (p) => p.content?.creator_id === prof.id || creatorContent.some((c) => c.id === p.content_id)
      );
      const gross = creatorPurchases.reduce((s, p) => s + Number(p.amount_paid || 0), 0);
      const platformShare = creatorPurchases.reduce(
        (s, p) =>
          s + Number(p.platform_fee || Math.round(Number(p.amount_paid || 0) * 0.3 * 100) / 100),
        0
      );
      const creatorPayout = creatorPurchases.reduce(
        (s, p) =>
          s + Number(p.net_to_creator || Math.round(Number(p.amount_paid || 0) * 0.7 * 100) / 100),
        0
      );
      return {
        prof,
        posts: creatorContent.length,
        sales: creatorPurchases.length,
        gross,
        platformShare,
        creatorPayout,
      };
    })
    .filter((r) => r.posts > 0 || r.sales > 0)
    .sort((a, b) => b.gross - a.gross);

  if (rows.length === 0) return null;

  return (
    <div className="rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 p-5 shadow-sm">
      <h3 className="text-base font-semibold text-slate-900 dark:text-white mb-4">
        Creator Performance
      </h3>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-100 dark:border-zinc-800 text-left">
              <th className="py-2 px-3 text-xs font-medium text-slate-400">Creator</th>
              <th className="py-2 px-3 text-xs font-medium text-slate-400 text-center">Posts</th>
              <th className="py-2 px-3 text-xs font-medium text-slate-400 text-center">Sales</th>
              <th className="py-2 px-3 text-xs font-medium text-slate-400 text-right">Gross</th>
              <th className="py-2 px-3 text-xs font-medium text-slate-400 text-right">Platform (30%)</th>
              <th className="py-2 px-3 text-xs font-medium text-slate-400 text-right">Creator (70%)</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ prof, posts, sales, gross, platformShare, creatorPayout }) => (
              <tr
                key={prof.id}
                onClick={() => onSelectCreator(prof)}
                className="border-b border-slate-100 dark:border-zinc-800/50 hover:bg-slate-50 dark:hover:bg-zinc-800/30 cursor-pointer"
              >
                <td className="py-2.5 px-3">
                  <p className="font-semibold text-indigo-600 dark:text-indigo-400">
                    @{prof.username}
                  </p>
                  <p className="text-xs text-slate-400">{prof.display_name || '—'}</p>
                </td>
                <td className="py-2.5 px-3 text-center text-slate-600 dark:text-zinc-300">{posts}</td>
                <td className="py-2.5 px-3 text-center text-slate-600 dark:text-zinc-300">{sales}</td>
                <td className="py-2.5 px-3 text-right font-semibold text-slate-900 dark:text-white">
                  ${gross.toFixed(2)}
                </td>
                <td className="py-2.5 px-3 text-right text-indigo-600 dark:text-indigo-400">
                  ${platformShare.toFixed(2)}
                </td>
                <td className="py-2.5 px-3 text-right text-emerald-600 dark:text-emerald-400">
                  ${creatorPayout.toFixed(2)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
