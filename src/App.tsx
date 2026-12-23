import { useState, useEffect, useCallback } from 'react';
import { Home, User, Plus, Search, GraduationCap, Crown } from 'lucide-react';
import Cookies from 'js-cookie';
import { Login } from './components/Login';
import { VerifyEmailBanner } from './components/VerifyEmailBanner';
import { Onboarding } from './components/Onboarding';
import { BirthDatePrompt } from './components/BirthDate';
import { Dashboard } from './components/Dashboard';
import { Feed } from './components/Feed';
import { Profile } from './components/Profile';
import { UploadPost } from './components/UploadPost';
import { PostView } from './components/PostView';
import { SessionExpiredDialog } from './components/SessionExpiredDialog';
import { SessionExpiredProvider, useSessionExpired } from './context/SessionExpiredContext';
import { Toaster } from './components/ui/sonner';
import { ExamsTab } from './features/exams/ExamsTab';
import { Paywall } from './features/billing/Paywall';
import { Landing } from './features/public/Landing';
import { PolicyPage } from './features/public/PolicyPages';
import { GuestStudy } from './features/exams/GuestStudy';
import { signedInHere, studyOnly } from './lib/age';
import { AskAge } from './components/BirthDate';
import { PublicLayout } from './features/public/PublicLayout';
import { currentGroupLink, currentPublicPage, emailLink, herePath, pageHref, sharedPostId, sharedProfileName } from './features/public/routes';
import { GroupPage } from './features/public/GroupPage';
import { EmailLinkPage } from './components/EmailLinkPage';
import { UserProfileView } from './components/UserProfile';
import { onComposeToGroup, onOpenPost, onOpenProfile } from './lib/nav';
import type { PostCategory } from './types/post';
import { OutstagramAPI } from './services/api';
import { BrandLogo, BrandMark } from './components/Brand';
import { ThemeToggle } from './lib/theme';
import { loadPrefs, resetPrefs, useAccount } from './lib/i18n';
import { openPaywall } from './features/billing/billing';
import type { User as ApiUser } from './services/api';
import { tr } from './lib/tr';

const LoadingSpinner = () => (
  <div className="min-h-screen bg-background flex items-center justify-center">
    <div className="text-center">
      <BrandMark className="h-16 w-16 mx-auto mb-4 animate-pulse" />
      <p className="text-muted-foreground">{tr('Loading Outstagram...')}</p>
    </div>
  </div>
);

type Screen = 'dashboard' | 'feed' | 'exams' | 'profile' | 'upload' | 'postView' | 'user';

export default function App() {
  // a shared link (/p/?id=...) opens that post, after sign-in if needed
  const [currentScreen, setCurrentScreen] = useState<Screen>(() =>
    sharedPostId() ? 'postView' : sharedProfileName() ? 'user' : 'dashboard');
  // someone else's profile (`/u/?name=…` links, post authors, follower lists)
  const [selectedUsername, setSelectedUsername] = useState<string | null>(() => sharedProfileName());
  const [backTo, setBackTo] = useState<Screen>('dashboard');
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [currentUser, setCurrentUser] = useState<ApiUser | null>(null);
  const [selectedPostId, setSelectedPostId] = useState<string | null>(() => sharedPostId());
  const [composeCategory, setComposeCategory] = useState<PostCategory | undefined>(undefined);
  const compose = (c: PostCategory) => { setComposeDraft(undefined); setComposeCategory(c); setComposeGroup(undefined); setCurrentScreen('upload'); };
  /** G2: the composer opened for one study group (from the group page or a post's group chip). */
  const [composeGroup, setComposeGroup] = useState<string | undefined>(undefined);
  const manageTutorHistory = () => {
    setCurrentScreen('exams');
    window.setTimeout(() => document.getElementById('tutor-history')?.scrollIntoView({ behavior: 'smooth' }), 400);
  };

  // "Post to feed" on the exam result card: the composer opens with the card and caption (like the app)
  const [composeDraft, setComposeDraft] = useState<{ files: File[]; caption: string } | undefined>(undefined);
  const shareExamResult = (card: File, caption: string) => {
    setComposeDraft({ files: [card], caption });
    setComposeCategory('exam_result');
    setCurrentScreen('upload');
  };

  useEffect(() => {
    const token = Cookies.get('outstagram_token') || OutstagramAPI.hasRefreshToken();
    const user = localStorage.getItem('outstagram_user');
    if (token && user) {
      setIsAuthenticated(true);
      setCurrentUser(JSON.parse(user));
    }
    setIsLoading(false);
  }, []);

  // Synced preferences (languages, theme) for the signed-in account; the saved theme is applied when they arrive.
  useEffect(() => { if (isAuthenticated) loadPrefs(true); }, [isAuthenticated]);

  // Signed-out navigation between the landing page and the login form (no router). Only listens while
  // signed out: re-rendering App remounts AppContent, which must not happen mid-exam.
  const [, setUrlTick] = useState(0);
  const navigate = (to: string) => { window.history.pushState(null, '', to); setUrlTick((n) => n + 1); };
  useEffect(() => {
    if (isAuthenticated) return;
    let last = window.location.pathname + window.location.search;
    const onPop = () => {
      const now = window.location.pathname + window.location.search;
      if (now !== last) { last = now; setUrlTick((n) => n + 1); }
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [isAuthenticated]);

  const handleLoginSuccess = (user: ApiUser) => {
    const params = new URLSearchParams(window.location.search);
    // Signing in from a study-group invite comes back to that group (survives the Google redirect too).
    const next = params.get('next') || OutstagramAPI.takeLoginNext();
    if (params.has('login')) window.history.replaceState(null, '', pageHref(''));
    signedInHere();
    setIsAuthenticated(true);
    setCurrentUser(user);
    localStorage.setItem('outstagram_user', JSON.stringify(user));
    if (next && next.startsWith('/') && !next.startsWith('//')) window.location.href = next;
  };

  const handleLogout = () => {
    void OutstagramAPI.logout();
    localStorage.removeItem('outstagram_user');
    resetPrefs();
    setIsAuthenticated(false);
    setCurrentUser(null);
  };

  const handleNavigateToPost = (postId: string) => {
    setSelectedPostId(postId);
    setCurrentScreen('postView');
  };

  useEffect(() => onOpenPost((id) => { setBackTo(currentScreen); handleNavigateToPost(id); }));

  useEffect(() => onOpenProfile((name) => {
    if (currentUser && name === currentUser.username) {
      setCurrentScreen('profile');
      return;
    }
    setBackTo((s) => (currentScreen === 'user' ? s : currentScreen));
    setSelectedUsername(name);
    setCurrentScreen('user');
  }), [currentUser, currentScreen]);

  // "Post to this group" on a group page (G2): back to the app path, composer with that group chosen.
  useEffect(() => onComposeToGroup((slug) => {
    if (window.location.pathname !== pageHref('')) window.history.replaceState(null, '', pageHref(''));
    setComposeDraft(undefined);
    setComposeCategory('study_group');
    setComposeGroup(slug);
    setCurrentScreen('upload');
  }), []);

  const leaveSharedLink = () => {
    if (sharedPostId() || sharedProfileName()) window.history.replaceState(null, '', pageHref(''));
  };

  const AppContent = () => {
    // Lives inside AppContent: App re-creates AppContent on every App state change, so state kept in
    // App would remount the exam mid-attempt.
    const [askAge, setAskAge] = useState(false); // landing: "Under 18?"
    const [immersive, setImmersive] = useState(false); // exam runner/results take the full screen
    const onImmersive = useCallback((on: boolean) => setImmersive(on), []);
    const { isSessionExpired, showSessionExpiredDialog, hideSessionExpiredDialog } = useSessionExpired();

    useEffect(() => {
      const handleSessionExpired = () => {
        showSessionExpiredDialog();
      };

      window.addEventListener('sessionExpired', handleSessionExpired);

      return () => {
        window.removeEventListener('sessionExpired', handleSessionExpired);
      };
    }, [showSessionExpiredDialog]);

    // Under 18 (or age unknown): studying only. Everything else falls back to Exams.
    const { social } = useAccount();
    const screen: Screen = social || currentScreen === 'profile' ? currentScreen : 'exams';

    const renderScreen = () => {
      if (!currentUser) return <Dashboard user={{} as ApiUser} onNavigateToPost={handleNavigateToPost} />;
      switch (screen) {
        case 'dashboard':
          return <Dashboard user={currentUser} onNavigateToPost={handleNavigateToPost}
            onOpenExams={() => setCurrentScreen('exams')} onCompose={compose} />;
        case 'feed':
          return <Feed />;
        case 'exams':
          return <ExamsTab onImmersive={onImmersive} onShareResult={social ? shareExamResult : undefined} />;
        case 'profile':
          return <Profile user={currentUser} onLogout={handleLogout} onNavigateToPost={handleNavigateToPost}
            onUserUpdated={(u) => { setCurrentUser(u); localStorage.setItem('outstagram_user', JSON.stringify(u)); }} />;
        case 'upload':
          return <UploadPost key={`${composeCategory ?? 'default'}:${composeGroup ?? ''}:${composeDraft?.caption ?? ''}`} user={currentUser} initialCategory={composeCategory} initialGroup={composeGroup} draft={composeDraft} />;
        case 'postView':
          return <PostView postId={selectedPostId!} onBack={() => {
            leaveSharedLink();
            setCurrentScreen(backTo === 'exams' ? 'exams' : selectedUsername && backTo === 'user' ? 'user' : 'dashboard');
          }} />;
        case 'user':
          return <UserProfileView username={selectedUsername!} onNavigateToPost={(id) => { setBackTo('user'); handleNavigateToPost(id); }}
            onBack={() => { leaveSharedLink(); setCurrentScreen(backTo === 'user' ? 'dashboard' : backTo); }} />;
        default:
          return <Dashboard user={currentUser} onNavigateToPost={handleNavigateToPost}
            onOpenExams={() => setCurrentScreen('exams')} onCompose={compose} />;
      }
    };

    if (isLoading) {
      return <LoadingSpinner />;
    }

    // Magic link from the code email (/signin/?h=…), signed in or out: it signs in as that address.
    const link = emailLink();
    if (link) {
      return (
        <>
          <EmailLinkPage link={link} onSignedIn={handleLoginSuccess} />
          <Toaster />
        </>
      );
    }

    // Public pages (/pricing, /terms, /privacy, /refunds, /contact) work signed in or out.
    const publicPage = currentPublicPage();
    const toApp = () => { window.location.href = pageHref(''); };

    // Study-group invite links (/g/<slug>?ref=…[&code=…]): work signed in or out. On Vercel the edge
    // function api/group.ts serves this shell with Open Graph tags; the page itself renders here.
    const groupLink = currentGroupLink();
    if (groupLink && !studyOnly()) {
      return (
        <>
          <PublicLayout loggedIn={isAuthenticated} onLogin={toApp}>
            <GroupPage link={groupLink} isAuthenticated={isAuthenticated} username={currentUser?.username ?? null}
              onLoginToJoin={() => navigate(`${pageHref('')}?login&next=${encodeURIComponent(herePath())}`)}
              onOpenApp={toApp} />
          </PublicLayout>
          <Toaster />
        </>
      );
    }
    if (publicPage) {
      return (
        <PublicLayout loggedIn={isAuthenticated} onLogin={toApp}>
          <PolicyPage page={publicPage} onStart={toApp} />
        </PublicLayout>
      );
    }

    if (!isAuthenticated && studyOnly()) return <><GuestStudy /><Toaster /></>;

    if (!isAuthenticated) {
      // Returning from Google (?code=) or ?login goes straight to the sign-in form; otherwise the landing page.
      const params = new URLSearchParams(window.location.search);
      const wantsLogin = params.has('code') || params.has('error') || params.has('login') || sharedPostId() !== null
        || sharedProfileName() !== null;
      const openLogin = () => navigate(`${pageHref('')}?login`);
      return (
        <>
          {wantsLogin
            ? <Login onLoginSuccess={handleLoginSuccess} onBack={() => navigate(pageHref(''))} />
            : <PublicLayout onLogin={openLogin}><Landing onStart={openLogin} onUnder18={() => setAskAge(true)} /></PublicLayout>}
          {askAge && <AskAge then={openLogin} onClose={() => setAskAge(false)} />}
          <Toaster />
        </>
      );
    }

    const newPost = () => { setComposeDraft(undefined); setComposeCategory(undefined); setComposeGroup(undefined); setCurrentScreen('upload'); };
    const nav: { key: Screen; label: string; icon: typeof Home; go: () => void; accent?: boolean }[] = [
      { key: 'dashboard', label: tr('Home'), icon: Home, go: () => setCurrentScreen('dashboard') },
      { key: 'feed', label: tr('Explore'), icon: Search, go: () => setCurrentScreen('feed') },
      { key: 'exams', label: tr('Exams'), icon: GraduationCap, go: () => setCurrentScreen('exams') },
      { key: 'upload', label: tr('Create'), icon: Plus, go: newPost, accent: true },
      { key: 'profile', label: tr('Profile'), icon: User, go: () => setCurrentScreen('profile') },
    ].filter((n) => social || n.key === 'exams' || n.key === 'profile') as { key: Screen; label: string; icon: typeof Home; go: () => void; accent?: boolean }[];
    const active = (k: Screen) => screen === k;

    return (
      <div className="min-h-screen bg-background text-foreground">
        {/* Side navigation on tablets and desktops (icons, labels from lg), like Instagram's web app */}
        {!immersive && (
          <nav aria-label={tr('Main')} className="hidden md:flex fixed inset-y-0 left-0 z-30 w-20 lg:w-60 flex-col border-r border-border bg-card px-3 py-6">
            <button type="button" onClick={() => setCurrentScreen('dashboard')} aria-label={tr('Outstagram home')}
              className="mb-8 flex items-center justify-center lg:justify-start lg:px-3">
              {/* wrappers: BrandLogo sets its own inline-flex, which would beat a `hidden` on it */}
              <span className="lg:hidden"><BrandMark className="h-8 w-8" /></span>
              <span className="hidden lg:block"><BrandLogo size="sm" /></span>
            </button>
            <div className="flex flex-1 flex-col gap-1">
              {nav.map((n) => (
                <button key={n.key} type="button" onClick={n.go} aria-label={n.key === 'upload' ? 'New post' : n.label} title={n.label}
                  aria-current={active(n.key) ? 'page' : undefined}
                  className={`group flex items-center justify-center lg:justify-start gap-4 rounded-xl p-3 transition-colors hover:bg-secondary ${
                    active(n.key) ? (n.accent ? 'text-accent font-semibold' : 'text-primary font-semibold') : 'text-foreground'}`}>
                  <n.icon className={`h-6 w-6 shrink-0 transition-transform group-hover:scale-110 ${active(n.key) ? 'stroke-[2.5]' : ''}`} />
                  <span className="hidden lg:inline text-[15px]">{n.label}</span>
                </button>
              ))}
            </div>
            <div className="flex flex-col gap-1">
              <button type="button" onClick={() => openPaywall({ code: 'manual' })} aria-label={tr('Plans')} title={tr('Plans')}
                className="group flex items-center justify-center lg:justify-start gap-4 rounded-xl p-3 text-foreground hover:bg-secondary">
                <Crown className="h-6 w-6 shrink-0 transition-transform group-hover:scale-110" />
                <span className="hidden lg:inline text-[15px]">{tr('Plans')}</span>
              </button>
              <div className="flex justify-center lg:justify-start lg:px-1"><ThemeToggle /></div>
            </div>
          </nav>
        )}

        {/* Main Content */}
        <div className={immersive ? '' : 'pb-20 md:pb-0 md:pl-20 lg:pl-60'}>
          {!immersive && <VerifyEmailBanner />}
          <Onboarding />
          <BirthDatePrompt username={currentUser?.username ?? ''} />
          {renderScreen()}
        </div>

        {/* Bottom Navigation (phones) */}
        <div className={`md:hidden fixed bottom-0 left-0 right-0 z-30 bg-card border-t border-border px-4 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] ${immersive ? 'hidden' : ''}`}>
          <div className="flex justify-around items-center max-w-md mx-auto">
            {nav.map((n) => (
              <button key={n.key} type="button" onClick={n.go} aria-label={n.key === 'upload' ? 'New post' : n.label}
                className={`p-3 transition-colors ${active(n.key) ? (n.accent ? 'text-accent' : 'text-primary') : 'text-muted-foreground'}`}>
                <n.icon className="w-6 h-6" />
              </button>
            ))}
          </div>
        </div>
        <Toaster />
        <Paywall onManageHistory={manageTutorHistory} />
        <SessionExpiredDialog isOpen={isSessionExpired} onClose={hideSessionExpiredDialog} />
      </div>
    );
  };

  return (
    <SessionExpiredProvider>
      <AppContent />
    </SessionExpiredProvider>
  );
}