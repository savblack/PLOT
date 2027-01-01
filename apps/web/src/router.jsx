import { Suspense, lazy } from 'react';
import { createBrowserRouter, Navigate, Outlet, useLocation } from 'react-router-dom';
import ErrorBoundary from './components/ErrorBoundary.jsx';
import RouteErrorBoundary from './components/RouteErrorBoundary.jsx';
import Waiting from './components/Waiting.jsx';
import { SHOW_PRICING_PAGE } from './launchFeatures.js';
import {
  BROWSE_ENABLED, CUSTOM_LOOKS_ENABLED, FOLLOWS_ENABLED, INSIGHTS_ENABLED,
  MEDIA_CATALOG_ENABLED, PERSON_ALERTS_ENABLED, PUBLIC_PROFILES_ENABLED, TALENT_PAGES_ENABLED,
} from '@plot/core/features.js';
import {
  loadHomeStageB, loadLibraryStageB, loadCalendarStageB, loadSearchStageB, loadListPage,
  preloadSignedInStart,
} from './routeChunks.js';
import { readCachedSession } from './utils/sessionCache.js';

// A visit from a browser that is already signed in (the profile cached on this
// device says so) is going to need the app shell and its page. Ask for them
// now, all at once, as soon as this file runs and before React draws anything,
// rather than one after another as the routes below reach them. A signed-out
// visit and the public pages fetch none of it. This lives here and not in
// main.jsx because naming these chunks there put their whole dependency lists
// in the entry script (4.6 KB gzip, over the bundle budget).
if (typeof window !== 'undefined' && readCachedSession()) preloadSignedInStart(window.location.pathname);

// The auth entry/exit points must never fail, so they're bundled eagerly (not
// lazy): navigating to /login, /signup or /logout is almost always a
// client-side transition inside an already-loaded (possibly stale) tab, which
// is exactly when a lazily-fetched chunk 404s after a deploy. Keeping them in
// the main bundle means the app can always get you in or out.
import AuthPage from './pages/AuthPage.jsx';
import LogoutPage from './pages/LogoutPage.jsx';
// Keep the authenticated shell out of the public-route bundle. In particular,
// /login should not download and parse every app hook, panel and stylesheet
// before it can render the sign-in form. The shared Suspense boundary below
// keeps authenticated cold starts styled while this chunk loads.
const App = lazy(() => import('./App.jsx'));
const ProtectedRoute = lazy(() => import('./components/ProtectedRoute.jsx'));

// Layout + views
const HomeStageB = lazy(loadHomeStageB);
const ForYouStageB = lazy(() => import('./components/stageB/ForYouStageB.jsx'));
const LibraryStageB = lazy(loadLibraryStageB);
const SettingsStageB = lazy(() => import('./components/stageB/SettingsStageB.jsx'));
const ImportsStageBRoute = lazy(() => import('./components/stageB/ImportsStageBRoute.jsx'));
const NotificationsStageB = lazy(() => import('./components/stageB/NotificationsStageB.jsx'));
const HistoryStageB = lazy(() => import('./components/stageB/HistoryStageB.jsx'));
const InsightsView = lazy(() => import('./components/InsightsView.jsx'));
const SmartListStageB = lazy(() => import('./components/stageB/SmartListStageB.jsx'));
const CalendarStageB = lazy(loadCalendarStageB);
const MediaItemPage = lazy(() => import('./components/MediaItemPage.jsx'));
const ListPage      = lazy(loadListPage);
const SearchStageB = lazy(loadSearchStageB);
const ThemesGallery = lazy(() => import('./components/ThemesGallery.jsx'));
const PeopleYouFollow = lazy(() => import('./pages/PeopleYouFollow.jsx'));
const YourPeopleView = lazy(() => import('./components/YourPeopleView.jsx'));

// Standalone pages
const AuthCallbackPage  = lazy(() => import('./pages/AuthCallbackPage.jsx'));
const TraktCallbackPage = lazy(() => import('./pages/TraktCallbackPage.jsx'));
const SimklCallbackPage = lazy(() => import('./pages/SimklCallbackPage.jsx'));
const TmdbCallbackPage = lazy(() => import('./pages/TmdbCallbackPage.jsx'));
const ResetPasswordPage = lazy(() => import('./pages/ResetPasswordPage.jsx'));
const OnboardingFlow    = lazy(() => import('./pages/OnboardingFlow.jsx'));
const NotFoundPage      = lazy(() => import('./pages/NotFoundPage.jsx'));
const TermsPage         = lazy(() => import('./pages/TermsPage.jsx'));
const PrivacyPage       = lazy(() => import('./pages/PrivacyPage.jsx'));
const PublicProfileStageB = lazy(() => import('./components/stageB/PublicProfileStageB.jsx'));
const ProfileSectionPage = lazy(() => import('./pages/PublicProfilePage.jsx').then(m => ({ default: m.ProfileSectionPage })));
const RootRoute         = lazy(() => import('./pages/RootRoute.jsx'));
// Dev-only page (mounted below under import.meta.env.DEV). Guarding the import keeps it out of the production build.
const DesignSystemPage  = import.meta.env.DEV ? lazy(() => import('./pages/DesignSystemPage.jsx')) : null;
const SavePage          = lazy(() => import('./pages/SavePage.jsx'));
const NewsletterUnsubscribePage = lazy(() => import('./pages/NewsletterUnsubscribePage.jsx'));
const EmailUnsubscribePage = lazy(() => import('./pages/EmailUnsubscribePage.jsx'));
const NewsletterConfirmPage = lazy(() => import('./pages/NewsletterConfirmPage.jsx'));
const TalentPage        = lazy(() => import('./pages/TalentPage.jsx'));
const PlansPage         = lazy(() => import('./pages/PlansPage.jsx'));
const BrowsePage        = lazy(() => import('./pages/BrowsePage.jsx'));

const wrap = (el) => <Suspense fallback={<Waiting />}>{el}</Suspense>;
// A page behind a switch in @plot/core/features.js: while the switch is off an
// old link or bookmark lands on Home (signed out, on sign-in first), never on a
// 404 or a blank page.
const gated = (on, el) => (on ? wrap(el) : <Navigate to="/home" replace />);
// Onboarding shows no loader before its last step, so its chunk loads behind a plain background.
const quietWrap = (el) => <Suspense fallback={<div className="app-boot-loader" aria-busy="true" />}>{el}</Suspense>;

function AppErrorBoundary({ children }) {
  const location = useLocation();
  return <ErrorBoundary resetKey={location.pathname}>{children}</ErrorBoundary>;
}

const router = createBrowserRouter([
  // Top-level layout route: its errorElement catches anything thrown while
  // routing, rendering, or lazy-loading any route below — so a crash shows the
  // branded error screen instead of React Router's raw developer page.
  {
    element: <Outlet />,
    errorElement: <RouteErrorBoundary />,
    children: [
  // Landing / auth redirect
  { path: '/', element: wrap(<RootRoute />) },

  // Static
  { path: '/terms',          element: wrap(<TermsPage />) },
  { path: '/privacy',        element: wrap(<PrivacyPage />) },
  { path: '/pricing',        element: SHOW_PRICING_PAGE ? wrap(<PlansPage />) : <Navigate to="/app" replace /> },
  // /plans was the page's first name; old links still open it.
  { path: '/plans',          element: SHOW_PRICING_PAGE ? wrap(<PlansPage />) : <Navigate to="/app" replace /> },

  // Design system — standalone, no auth, dev builds only
  ...(import.meta.env.DEV ? [{ path: '/design-system', element: wrap(<DesignSystemPage />) }] : []),

  // Unsubscribe link in a streaming alert email. Public: the signed token is the authority.

  // Deep link: "Save to watchlist" from outside the app (newsletter, chart page)
  { path: '/save',           element: wrap(<SavePage />) },
  // Unsubscribe link in the weekly digest email. Public: the token is the authority.
  { path: '/newsletter/unsubscribe', element: wrap(<NewsletterUnsubscribePage />) },
  { path: '/email/unsubscribe', element: wrap(<EmailUnsubscribePage />) },
  { path: '/newsletter/confirm', element: wrap(<NewsletterConfirmPage />) },

  // Auth
  { path: '/login',          element: <AuthPage initialMode="login" /> },
  { path: '/signup',         element: <AuthPage initialMode="signup" /> },
  { path: '/logout',         element: <LogoutPage /> },
  { path: '/auth/callback',  element: wrap(<AuthCallbackPage />) },
  { path: '/auth/trakt',     element: wrap(<TraktCallbackPage />) },
  { path: '/auth/simkl',     element: wrap(<SimklCallbackPage />) },
  { path: '/auth/tmdb',      element: wrap(<TmdbCallbackPage />) },
  { path: '/reset-password', element: wrap(<ResetPasswordPage />) },

  // Onboarding (protected, skip the gate's own redirect so this page can
  // render). The page sends a finished account home once the profile has
  // loaded. Previews still open it directly, so a branch's onboarding can be
  // tested before it merges. Previews also skip the gate (ProtectedRoute).
  {
    path: '/onboarding',
    element: quietWrap(
      <ProtectedRoute skipOnboardingCheck>
        <ErrorBoundary><OnboardingFlow /></ErrorBoundary>
      </ProtectedRoute>
    ),
  },

  // App shell — layout route with child views
  {
    element: wrap(
      <ProtectedRoute publicPrefixes={PUBLIC_PROFILES_ENABLED ? ['/u/'] : []}>
        <AppErrorBoundary><App /></AppErrorBoundary>
      </ProtectedRoute>
    ),
    children: [
      { path: 'app',      element: <Navigate to="/home" replace /> },
      // The profile page draws yours and a visitor's; the three sub-pages below are separate.
      { path: 'u/:username', element: gated(PUBLIC_PROFILES_ENABLED, <PublicProfileStageB />) },
      { path: 'u/:username/history', element: gated(PUBLIC_PROFILES_ENABLED, <ProfileSectionPage section="history" />) },
      { path: 'u/:username/favourites', element: gated(PUBLIC_PROFILES_ENABLED, <ProfileSectionPage section="favourites" />) },
      { path: 'u/:username/lists', element: gated(PUBLIC_PROFILES_ENABLED, <ProfileSectionPage section="lists" />) },
      { path: 'home',     element: wrap(<HomeStageB />) },
      // New Releases became For You's New chip on 24 Dec 2026. Old links open it there.
      { path: 'new-releases', element: <Navigate to="/for-you?filter=new" replace /> },
      // Decide was a page of its own until 22 Dec 2026. Old links and bookmarks
      // land on Search (never counted; Describe search is on iPhone only).
      { path: 'tonight',  element: <Navigate to="/search" replace /> },
      { path: 'calendar', element: wrap(<CalendarStageB />) },
      { path: 'watching', element: <Navigate to="/my-lists" replace /> },
      { path: 'list',     element: <Navigate to="/my-lists" replace /> },
      // Library's address is /my-lists; someone typing /library gets there too (24 Dec 2026).
      { path: 'library',  element: <Navigate to="/my-lists" replace /> },
      // History lives inside Library now; its old address keeps working.
      { path: 'history',  element: wrap(<HistoryStageB />) },
      // Insights keeps its own switch. The approved design is the Option A page with its share cards (21 Dec 2026).
      { path: 'insights', element: gated(INSIGHTS_ENABLED, <InsightsView />) },
      // A list's own page (/my-lists/:key) is unchanged.
      { path: 'my-lists', element: wrap(<LibraryStageB />) },
      { path: 'my-lists/:key', element: wrap(<ListPage />) },
      // A book's, audiobook's, game's, anime's or manga's own page. Sends you Home while books, games and anime are off.
      { path: 'media/:itemId', element: gated(MEDIA_CATALOG_ENABLED, <MediaItemPage />) },
      { path: 'search',   element: wrap(<SearchStageB />) },
      // For You (issue #1872).
      { path: 'for-you',  element: wrap(<ForYouStageB />) },
      // Smart lists have a page of their own.
      { path: 'smart-lists', element: wrap(<SmartListStageB />) },
      { path: 'person/:personId', element: gated(TALENT_PAGES_ENABLED, <TalentPage />) },
      { path: 'browse',   element: gated(BROWSE_ENABLED, <BrowsePage />) },
      { path: 'settings', element: wrap(<SettingsStageB />) },
      { path: 'settings/themes', element: gated(CUSTOM_LOOKS_ENABLED, <ThemesGallery />) },
      { path: 'settings/people', element: gated(PERSON_ALERTS_ENABLED, <PeopleYouFollow />) },
      // Follow requests live on the Notifications page now (17 Sep 2026).
      { path: 'requests', element: <Navigate to={FOLLOWS_ENABLED ? '/notifications' : '/home'} replace /> },
      { path: 'notifications', element: wrap(<NotificationsStageB />) },
      { path: 'your-people', element: gated(FOLLOWS_ENABLED, <YourPeopleView />) },
      { path: 'import',   element: wrap(<ImportsStageBRoute />) },
    ],
  },

  // 404
  { path: '*', element: wrap(<NotFoundPage />) },
    ],
  },
]);

export default router;
