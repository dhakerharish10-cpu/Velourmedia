import { useEffect, useState, useCallback } from 'react';
import { StoreProvider, useStore, isAdminEmailCheck } from './lib/store';
import { useHashRoute, parseRoute } from './lib/router';
import { supabase } from './lib/supabase';
import { ToastContainer } from './components/Toast';
import { AuthModal, PasswordRecoveryModal } from './components/AuthModal';
import { SupportChat } from './components/SupportChat';
import { ProfileEditModal } from './components/ProfileEditModal';
import { UploadModal } from './components/UploadModal';
import { PersonaSwitcher } from './components/PersonaSwitcher';
import { EditPostModal } from './components/EditPostModal';
import { Sidebar, type AppRoute } from './components/Sidebar';
import { Landing } from './pages/Landing';
import { DashboardHome } from './pages/DashboardHome';
import { CreatorProfileView, CreatorAnalyticsView } from './pages/CreatorDashboard';
import { WalletPage } from './pages/Wallet';
import { KycPage } from './pages/Kyc';
import { ReferEarnPage } from './pages/ReferEarn';
import { SettingsPage } from './pages/SettingsPage';
import { CreatorProfile } from './pages/CreatorProfile';
import { ContentView } from './pages/ContentView';
import { ShortLinkPage } from './pages/ShortLinkPage';
import { AdminPanel } from './pages/AdminPanel';
import { PurchaseLibrary } from './pages/PurchaseLibrary';
import { PaymentResult } from './pages/PaymentResult';
import { AccessPage } from './pages/AccessPage';
import { SupportPage } from './pages/SupportPage';
import { LegalCenter } from './pages/LegalCenter';
import { Loader2, Menu } from 'lucide-react';

function Router() {
  const { route, navigate } = useHashRoute();
  const { loading, isRedirecting, user } = useStore();
  const isAdmin = user ? isAdminEmailCheck(user.email) : false;
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [hasUnreadSupport, setHasUnreadSupport] = useState(false);

  const checkUnreadSupport = useCallback(async () => {
    if (!user?.id || isAdmin) {
      setHasUnreadSupport(false);
      return;
    }
    const { count } = await supabase
      .from('support_messages')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', user.id)
      .eq('sender_role', 'admin')
      .eq('is_read', false);

    setHasUnreadSupport((count || 0) > 0);
  }, [user?.id, isAdmin]);

  useEffect(() => {
    checkUnreadSupport();
    if (!user?.id || isAdmin) return;

    const channel = supabase
      .channel(`app-support-dot-${user.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'support_messages',
          filter: `user_id=eq.${user.id}`,
        },
        () => {
          checkUnreadSupport();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user?.id, isAdmin, route, checkUnreadSupport]);

  const { segments } = parseRoute(route);
  const isAuthCallbackHash = route.includes('access_token=') || route.includes('refresh_token=');
  const isRecoveryHash = route.includes('type=recovery');
  const atRoot = segments.length === 0 || (isAuthCallbackHash && !isRecoveryHash);

  // Pages visitors can open without an account. They load on their own and never wait for auth.
  const PUBLIC_ROUTES = ['u', 'l', 'c', 'access', 'payment', 'support', 'contact', 'legal', 'terms', 'privacy', 'refund', 'refund-policy', 'complaints'];
  const isPublicRoute = PUBLIC_ROUTES.includes(segments[0] ?? '');
  const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  // Signed-in users who land on "/" go to their dashboard (done in an effect, not while rendering)
  useEffect(() => {
    if (!loading && atRoot && user) navigate(isAdmin ? 'admin' : 'dashboard');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, atRoot, user, isAdmin]);

  if (isRedirecting) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-zinc-950">
        <div className="flex flex-col items-center gap-4">
          <Loader2 size={36} className="animate-spin text-indigo-500" />
          <div className="text-center">
            <p className="text-base font-semibold text-slate-900 dark:text-white">Redirecting to checkout</p>
            <p className="text-sm text-slate-400 dark:text-zinc-500 mt-1">You are being securely redirected to checkout...</p>
          </div>
        </div>
      </div>
    );
  }

  if (loading && !isPublicRoute) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-zinc-950">
        <div className="flex flex-col items-center gap-3">
          <Loader2 size={32} className="animate-spin text-indigo-500" />
          <p className="text-sm text-slate-400 dark:text-zinc-500">Loading...</p>
        </div>
      </div>
    );
  }

  // Landing page (no sidebar)
  if (atRoot) {
    if (user) return null; // the effect above sends signed-in users to their dashboard
    return (
      <>
        <Landing onNavigate={navigate} />
        <ToastContainer />
        <AuthModal onNavigate={navigate} />
        <ProfileEditModal />
        <UploadModal />
        <PersonaSwitcher />
        <EditPostModal />
      </>
    );
  }

  const [first, second] = segments;

  // Support page (no sidebar)
  if (first === 'support' || first === 'contact') {
    return (
      <>
        <SupportPage onNavigate={navigate} />
        <ToastContainer />
      </>
    );
  }

  // Legal Center & Unified Policies (no sidebar)
  if (
    first === 'legal' ||
    first === 'terms' ||
    first === 'privacy' ||
    first === 'refund' ||
    first === 'refund-policy' ||
    first === 'complaints'
  ) {
    return (
      <>
        <LegalCenter onNavigate={navigate} />
        <ToastContainer />
      </>
    );
  }

  // Payment result (no sidebar)
  if (first === 'payment' && second === 'success') {
    return (
      <>
        <PaymentResult onNavigate={navigate} />
        <ToastContainer />
      </>
    );
  }

  // Access link page (no sidebar) - 7-day expiring guest access
  if (first === 'access') {
    const query = route.includes('?') ? route.slice(route.indexOf('?') + 1) : '';
    const accessToken = new URLSearchParams(query).get('token');
    return (
      <>
        <AccessPage token={accessToken || ''} onNavigate={navigate} />
        <ToastContainer />
      </>
    );
  }

  // Admin (no sidebar)
  if (first === 'admin') {
    return (
      <>
        <AdminPanel onNavigate={navigate} />
        <ToastContainer />
      </>
    );
  }

  // Content view by id (/u/:id). Anything that is not a valid id shows the "link isn't available" page.
  if (first === 'u' && second) {
    return (
      <>
        {UUID_RE.test(second)
          ? <ContentView contentId={second} onNavigate={navigate} />
          : <ShortLinkPage code="" onNavigate={navigate} />}
        <ToastContainer />
        <AuthModal onNavigate={navigate} />
      </>
    );
  }

  // Short link (/l/:code): the code is looked up, then the normal post page is shown
  if (first === 'l' && second) {
    return (
      <>
        <ShortLinkPage code={second} onNavigate={navigate} />
        <ToastContainer />
        <AuthModal onNavigate={navigate} />
      </>
    );
  }

  // Creator profile (Clean /c/:username route)
  if (first === 'c' && second) {
    return (
      <>
        <CreatorProfile username={second} onNavigate={navigate} />
        <ToastContainer />
        <AuthModal onNavigate={navigate} />
      </>
    );
  }

  const creatorSubRoutes = ['creator-profile', 'creator-analytics', 'creator-settings'];
  const legalRoutes = ['legal', 'terms', 'privacy', 'refund', 'refund-policy', 'complaints'];

  // Catch-all: redirect any unrecognized route to home
  if (
    first !== 'dashboard' &&
    first !== 'home' &&
    first !== 'wallet' &&
    first !== 'support-chat' &&
    first !== 'kyc' &&
    first !== 'refer' &&
    first !== 'settings' &&
    first !== 'library' &&
    !creatorSubRoutes.includes(first) &&
    !legalRoutes.includes(first)
  ) {
    return (
      <>
        <Landing onNavigate={navigate} />
        <ToastContainer />
        <AuthModal onNavigate={navigate} />
      </>
    );
  }

  // Library (no sidebar)
  if (first === 'library') {
    return (
      <>
        <PurchaseLibrary onNavigate={navigate} />
        <ToastContainer />
        <AuthModal onNavigate={navigate} />
      </>
    );
  }

  // Sidebar app routes (require auth)
  const sidebarRoutes: AppRoute[] = ['home', 'wallet', 'support-chat', 'kyc', 'refer', 'settings'];
  let currentRoute: AppRoute = 'home';

  if (first === 'dashboard' || first === 'home') currentRoute = 'home';
  else if (first === 'wallet') currentRoute = 'wallet';
  else if (first === 'support-chat') currentRoute = 'support-chat';
  else if (first === 'kyc') currentRoute = 'kyc';
  else if (first === 'refer') currentRoute = 'refer';
  else if (first === 'settings') currentRoute = 'settings';
  else if (creatorSubRoutes.includes(first)) currentRoute = 'home';
  else currentRoute = 'home';

  const showSidebar = user && (sidebarRoutes.includes(currentRoute) || creatorSubRoutes.includes(first));

  if (!user && showSidebar) {
    return (
      <>
        <Landing onNavigate={navigate} />
        <ToastContainer />
        <AuthModal onNavigate={navigate} />
      </>
    );
  }

  return (
    <div className="flex min-h-screen bg-slate-50 dark:bg-zinc-950">
      {/* Desktop sidebar */}
      {showSidebar && (
        <aside className="hidden lg:block sticky top-0 h-screen shrink-0">
          <Sidebar current={currentRoute} onNavigate={navigate} />
        </aside>
      )}

      {/* Mobile sidebar drawer */}
      {showSidebar && sidebarOpen && (
        <>
          <div
            className="fixed inset-0 z-50 bg-black/60 lg:hidden animate-fade-in"
            onClick={() => setSidebarOpen(false)}
          />
          <aside className="fixed left-0 top-0 z-50 h-full lg:hidden animate-slide-in">
            <Sidebar current={currentRoute} onNavigate={navigate} onClose={() => setSidebarOpen(false)} />
          </aside>
        </>
      )}

      {/* Main content */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Mobile top bar */}
        {showSidebar && (
          <header className="lg:hidden sticky top-0 z-40 h-14 glass border-b border-slate-200 dark:border-zinc-800 flex items-center px-4 gap-3">
            <button
              onClick={() => setSidebarOpen(true)}
              className="relative p-2 rounded-lg text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-zinc-800"
            >
              <Menu size={20} />
              {hasUnreadSupport && (
                <span className="absolute top-1.5 right-1.5 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-zinc-950" />
              )}
            </button>
            <span className="font-bold text-slate-900 dark:text-white">Velour</span>
          </header>
        )}

        <main className="flex-1 px-4 sm:px-6 py-6">
          <div className="max-w-6xl mx-auto">
            {currentRoute === 'home' && (first === 'creator-profile' ? (
              <CreatorProfileView onNavigate={navigate} />
            ) : first === 'creator-analytics' ? (
              <CreatorAnalyticsView onNavigate={navigate} />
            ) : first === 'creator-settings' ? (
              <SettingsPage />
            ) : (
              <DashboardHome onNavigate={navigate} />
            ))}
            {currentRoute === 'wallet' && <WalletPage />}
            {currentRoute === 'support-chat' && <SupportChat />}
            {currentRoute === 'kyc' && <KycPage />}
            {currentRoute === 'refer' && <ReferEarnPage />}
            {currentRoute === 'settings' && <SettingsPage />}
          </div>
        </main>
      </div>

      <ToastContainer />
      <AuthModal onNavigate={navigate} />
      <ProfileEditModal />
      <UploadModal />
      <PersonaSwitcher />
      <EditPostModal />
    </div>
  );
}

export default function App() {
  return (
    <StoreProvider>
      <Router />
      <PasswordRecoveryModal />
    </StoreProvider>
  );
}
