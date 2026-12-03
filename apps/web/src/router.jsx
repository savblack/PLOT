import { Suspense, lazy } from 'react';
import { createBrowserRouter, Navigate, Outlet, useLocation, useSearchParams } from 'react-router-dom';
import ErrorBoundary from './components/ErrorBoundary.jsx';
import RouteErrorBoundary from './components/RouteErrorBoundary.jsx';
import LoadingSpinner from './components/LoadingSpinner.jsx';
import { SHOW_PRICING_PAGE, SHOW_WATCH_TOGETHER, SHOW_COMPARE } from './launchFeatures.js';
import { GUIDE_ENABLED } from '@plot/core/features.js';
import {
  loadDiscoverView, loadTonightView, loadGuideView, loadCalendarView, loadMyListsView,
  loadHistoryView, loadInsightsView, loadListPage, loadSearchView, loadSettingsView,
} from './routeChunks.js';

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
const DiscoverView = lazy(loadDiscoverView);
const NewReleasesView = lazy(() => import('./components/NewReleasesView.jsx'));
const BroadcastRegionSettingsPreview = lazy(() => import('./components/BroadcastRegionSettings.jsx'));
const BroadcastGuidePreview = lazy(() => import('./components/BroadcastGuidePreview.jsx'));
const GuideView   = lazy(loadGuideView);
const CalendarView= lazy(loadCalendarView);
const MyListsView   = lazy(loadMyListsView);
const HistoryView   = lazy(loadHistoryView);
const InsightsView  = lazy(loadInsightsView);
const ListPage      = lazy(loadListPage);
const SearchView  = lazy(loadSearchView);
const TonightView = lazy(loadTonightView);
const SettingsView= lazy(loadSettingsView);
const ThemesGallery = lazy(() => import('./components/ThemesGallery.jsx'));
const ImportView  = lazy(() => import('./components/ImportView.jsx'));
const NotificationsView = lazy(() => import('./components/NotificationsView.jsx'));
const YourPeopleView = lazy(() => import('./components/YourPeopleView.jsx'));
const WatchTogetherView = lazy(() => import('./components/WatchTogetherView.jsx'));
const WatchTogetherLinkPage = lazy(() => import('./components/WatchTogetherLinkPage.jsx'));
const ListInvitePage = lazy(() => import('./components/ListInvitePage.jsx'));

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
const CommunityPage     = lazy(() => import('./pages/CommunityPage.jsx'));
const PublicProfilePage = lazy(() => import('./pages/PublicProfilePage.jsx'));
const ProfileSectionPage = lazy(() => import('./pages/PublicProfilePage.jsx').then(m => ({ default: m.ProfileSectionPage })));
const RootRoute         = lazy(() => import('./pages/RootRoute.jsx'));
const DesignSystemPage  = lazy(() => import('./pages/DesignSystemPage.jsx'));
const SavePage          = lazy(() => import('./pages/SavePage.jsx'));
const EmailUnsubscribePage = lazy(() => import('./pages/EmailUnsubscribePage.jsx'));
const NewsletterUnsubscribePage = lazy(() => import('./pages/NewsletterUnsubscribePage.jsx'));
const NewsletterConfirmPage = lazy(() => import('./pages/NewsletterConfirmPage.jsx'));
const TalentPage        = lazy(() => import('./pages/TalentPage.jsx'));
const PlansPage         = lazy(() => import('./pages/PlansPage.jsx'));
const TasteOverlapPage  = lazy(() => import('./pages/TasteOverlapPage.jsx'));
const ComparePickerPage = lazy(() => import('./pages/ComparePickerPage.jsx'));
const BrowsePage        = lazy(() => import('./pages/BrowsePage.jsx'));

// Home reads its starting filters once, so a new genre link has to remount it.
function HomeRoute() {
  const [params] = useSearchParams();
  return <DiscoverView key={params.toString()} />;
}

const wrap = (el) => <Suspense fallback={<LoadingSpinner />}>{el}</Suspense>;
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
  { path: '/community',      element: wrap(<CommunityPage />) },
  { path: '/pricing',        element: SHOW_PRICING_PAGE ? wrap(<PlansPage />) : <Navigate to="/app" replace /> },
  // /plans was the page's first name; old links still open it.
  { path: '/plans',          element: SHOW_PRICING_PAGE ? wrap(<PlansPage />) : <Navigate to="/app" replace /> },

  // Design system — standalone, no auth, dev builds only
  ...(import.meta.env.DEV ? [{ path: '/design-system', element: wrap(<DesignSystemPage />) }, { path: '/guide-preview', element: wrap(<BroadcastGuidePreview />) }, { path: '/guide-settings-preview', element: wrap(<BroadcastRegionSettingsPreview />) }] : []),

  // Unsubscribe link in a streaming alert email. Public: the signed token is the authority.
  { path: '/email/unsubscribe', element: wrap(<EmailUnsubscribePage />) },

  // Deep link: "Save to watchlist" from outside the app (newsletter, chart page)
  { path: '/save',           element: wrap(<SavePage />) },
  // Unsubscribe link in the weekly digest email. Public: the token is the authority.
  { path: '/newsletter/unsubscribe', element: wrap(<NewsletterUnsubscribePage />) },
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
      <ProtectedRoute skipOnboardingCheck quiet>
        <ErrorBoundary><OnboardingFlow /></ErrorBoundary>
      </ProtectedRoute>
    ),
  },

  // App shell — layout route with child views
  {
    element: wrap(
      <ProtectedRoute publicPrefixes={['/u/', '/watch-with/', '/join-list/']}>
        <AppErrorBoundary><App /></AppErrorBoundary>
      </ProtectedRoute>
    ),
    children: [
      { path: 'app',      element: <Navigate to="/home" replace /> },
      { path: 'u/:username', element: wrap(<PublicProfilePage />) },
      { path: 'u/:username/history', element: wrap(<ProfileSectionPage section="history" />) },
      { path: 'u/:username/favourites', element: wrap(<ProfileSectionPage section="favourites" />) },
      { path: 'u/:username/lists', element: wrap(<ProfileSectionPage section="lists" />) },
      // Hidden while SHOW_COMPARE is off: old links land on the profile / Home.
      ...(SHOW_COMPARE ? [
        { path: 'u/:username/compare', element: wrap(<TasteOverlapPage />) },
        { path: 'compare',  element: wrap(<ComparePickerPage />) },
      ] : []),
      { path: 'home',     element: wrap(<HomeRoute />) },
      { path: 'new-releases', element: wrap(<NewReleasesView />) },
      { path: 'tonight',  element: wrap(<TonightView />) },
      // Hidden while GUIDE_ENABLED is off: an old link or bookmark lands on Home.
      { path: 'guide',    element: GUIDE_ENABLED ? wrap(<GuideView />) : <Navigate to="/home" replace /> },
      { path: 'calendar', element: wrap(<CalendarView />) },
      { path: 'watching', element: <Navigate to="/my-lists" replace /> },
      { path: 'list',     element: <Navigate to="/my-lists" replace /> },
      { path: 'history',  element: wrap(<HistoryView />) },
      { path: 'insights', element: wrap(<InsightsView />) },
      { path: 'my-lists', element: wrap(<MyListsView />) },
      { path: 'my-lists/:key', element: wrap(<ListPage />) },
      { path: 'search',   element: wrap(<SearchView />) },
      { path: 'person/:personId', element: wrap(<TalentPage />) },
      { path: 'browse',   element: wrap(<BrowsePage />) },
      { path: 'settings', element: wrap(<SettingsView />) },
      { path: 'settings/themes', element: wrap(<ThemesGallery />) },
      // Follow requests live on the Notifications page now (17 Sep 2026).
      { path: 'requests', element: <Navigate to="/notifications" replace /> },
      { path: 'notifications', element: wrap(<NotificationsView />) },
      { path: 'your-people', element: wrap(<YourPeopleView />) },
      { path: 'import',   element: wrap(<ImportView />) },
      ...(SHOW_WATCH_TOGETHER ? [
        { path: 'together', element: wrap(<WatchTogetherView />) },
        { path: 'together/pick', element: wrap(<WatchTogetherView page="pick" />) },
        { path: 'together/invite', element: wrap(<WatchTogetherView page="invite" />) },
        { path: 'together/with/:usernames', element: wrap(<WatchTogetherView page="with" />) },
        { path: 'together/decide/:username', element: wrap(<WatchTogetherView page="mood" />) },
        { path: 'together/session/:sessionId', element: wrap(<WatchTogetherView page="session" />) },
        { path: 'together/join/:username', element: wrap(<WatchTogetherView page="join" />) },
        { path: 'watch-with/:username/:key', element: wrap(<WatchTogetherLinkPage />) },
        // Collaborative list invites (PLO-525): Premium host, friends join free.
        { path: 'join-list/:key', element: wrap(<ListInvitePage />) },
      ] : []),
    ],
  },

  // 404
  { path: '*', element: wrap(<NotFoundPage />) },
    ],
  },
]);

export default router;
