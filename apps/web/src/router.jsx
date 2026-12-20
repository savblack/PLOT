import { Suspense, lazy } from 'react';
import { createBrowserRouter, Navigate, Outlet, useLocation, useSearchParams } from 'react-router-dom';
import ErrorBoundary from './components/ErrorBoundary.jsx';
import RouteErrorBoundary from './components/RouteErrorBoundary.jsx';
import LoadingSpinner from './components/LoadingSpinner.jsx';
import { SHOW_PRICING_PAGE } from './launchFeatures.js';
import {
  BROWSE_ENABLED, COMMUNITY_PAGE_ENABLED, CUSTOM_LOOKS_ENABLED, FOLLOWS_ENABLED, GUIDE_ENABLED, INSIGHTS_ENABLED,
  MEDIA_CATALOG_ENABLED, NEW_RELEASES_PAGE_ENABLED, PUBLIC_PROFILES_ENABLED, STAGE_B_ENABLED, TALENT_PAGES_ENABLED,
} from '@plot/core/features.js';
import {
  loadDiscoverView, loadTonightView, loadGuideView, loadCalendarView,
  loadInsightsView, loadListPage, loadSearchView, loadSettingsView,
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
const HomeStageB = lazy(() => import('./components/stageB/HomeStageB.jsx'));
const ForYouStageB = lazy(() => import('./components/stageB/ForYouStageB.jsx'));
const LibraryStageB = lazy(() => import('./components/stageB/LibraryStageB.jsx'));
const SettingsStageB = lazy(() => import('./components/stageB/SettingsStageB.jsx'));
const ImportsStageBRoute = lazy(() => import('./components/stageB/ImportsStageBRoute.jsx'));
const NotificationsStageB = lazy(() => import('./components/stageB/NotificationsStageB.jsx'));
const HistoryStageB = lazy(() => import('./components/stageB/HistoryStageB.jsx'));
const InsightsStageB = lazy(() => import('./components/stageB/InsightsStageB.jsx'));
const SmartListStageB = lazy(() => import('./components/stageB/SmartListStageB.jsx'));
const CalendarStageB = lazy(() => import('./components/stageB/CalendarStageB.jsx'));
const NewReleasesView = lazy(() => import('./components/NewReleasesView.jsx'));
const BroadcastRegionSettingsPreview = lazy(() => import('./components/BroadcastRegionSettings.jsx'));
const BroadcastGuidePreview = lazy(() => import('./components/BroadcastGuidePreview.jsx'));
const GuideView   = lazy(loadGuideView);
const CalendarView= lazy(loadCalendarView);
const LibraryView   = lazy(() => import('./components/LibraryView.jsx'));
const MediaItemPage = lazy(() => import('./components/MediaItemPage.jsx'));
const HistoryRedirect = lazy(() => import('./components/LibraryView.jsx').then(m => ({ default: m.HistoryRedirect })));
const InsightsView  = lazy(loadInsightsView);
const ListPage      = lazy(loadListPage);
const SearchView  = lazy(loadSearchView);
const TonightView = lazy(loadTonightView);
const SettingsView= lazy(loadSettingsView);
const ThemesGallery = lazy(() => import('./components/ThemesGallery.jsx'));
const ImportView  = lazy(() => import('./components/ImportView.jsx'));
const NotificationsView = lazy(() => import('./components/NotificationsView.jsx'));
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
const CommunityPage     = lazy(() => import('./pages/CommunityPage.jsx'));
const PublicProfilePage = lazy(() => import('./pages/PublicProfilePage.jsx'));
const PublicProfileStageB = lazy(() => import('./components/stageB/PublicProfileStageB.jsx'));
const ProfileSectionPage = lazy(() => import('./pages/PublicProfilePage.jsx').then(m => ({ default: m.ProfileSectionPage })));
const RootRoute         = lazy(() => import('./pages/RootRoute.jsx'));
// Dev-only page (mounted below under import.meta.env.DEV). Guarding the import keeps it out of the production build.
const DesignSystemPage  = import.meta.env.DEV ? lazy(() => import('./pages/DesignSystemPage.jsx')) : null;
const SavePage          = lazy(() => import('./pages/SavePage.jsx'));
const EmailUnsubscribePage = lazy(() => import('./pages/EmailUnsubscribePage.jsx'));
const NewsletterUnsubscribePage = lazy(() => import('./pages/NewsletterUnsubscribePage.jsx'));
const NewsletterConfirmPage = lazy(() => import('./pages/NewsletterConfirmPage.jsx'));
const TalentPage        = lazy(() => import('./pages/TalentPage.jsx'));
const PlansPage         = lazy(() => import('./pages/PlansPage.jsx'));
const BrowsePage        = lazy(() => import('./pages/BrowsePage.jsx'));

// Home reads its starting filters once, so a new genre link has to remount it.
function HomeRoute() {
  const [params] = useSearchParams();
  // Stage B replaces Home with the new screen (components/stageB/HomeStageB.jsx).
  if (STAGE_B_ENABLED) return <HomeStageB />;
  return <DiscoverView key={params.toString()} />;
}

const wrap = (el) => <Suspense fallback={<LoadingSpinner />}>{el}</Suspense>;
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
  { path: '/community',      element: gated(COMMUNITY_PAGE_ENABLED, <CommunityPage />) },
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
      <ProtectedRoute publicPrefixes={PUBLIC_PROFILES_ENABLED ? ['/u/'] : []}>
        <AppErrorBoundary><App /></AppErrorBoundary>
      </ProtectedRoute>
    ),
    children: [
      { path: 'app',      element: <Navigate to="/home" replace /> },
      // Stage B draws the profile itself (yours and a visitor's); the three sub-pages below are unchanged.
      { path: 'u/:username', element: gated(PUBLIC_PROFILES_ENABLED, STAGE_B_ENABLED ? <PublicProfileStageB /> : <PublicProfilePage />) },
      { path: 'u/:username/history', element: gated(PUBLIC_PROFILES_ENABLED, <ProfileSectionPage section="history" />) },
      { path: 'u/:username/favourites', element: gated(PUBLIC_PROFILES_ENABLED, <ProfileSectionPage section="favourites" />) },
      { path: 'u/:username/lists', element: gated(PUBLIC_PROFILES_ENABLED, <ProfileSectionPage section="lists" />) },
      { path: 'home',     element: wrap(<HomeRoute />) },
      { path: 'new-releases', element: gated(NEW_RELEASES_PAGE_ENABLED, <NewReleasesView />) },
      { path: 'tonight',  element: wrap(<TonightView />) },
      // Hidden while GUIDE_ENABLED is off: an old link or bookmark lands on Home.
      { path: 'guide',    element: GUIDE_ENABLED ? wrap(<GuideView />) : <Navigate to="/home" replace /> },
      // Stage B replaces Calendar with the new screen (components/stageB/CalendarStageB.jsx).
      { path: 'calendar', element: wrap(STAGE_B_ENABLED ? <CalendarStageB /> : <CalendarView />) },
      { path: 'watching', element: <Navigate to="/my-lists" replace /> },
      { path: 'list',     element: <Navigate to="/my-lists" replace /> },
      // History lives inside Library now; its old address keeps working.
      { path: 'history',  element: wrap(STAGE_B_ENABLED ? <HistoryStageB /> : <HistoryRedirect />) },
      // Insights keeps its own switch: Stage B changes how it looks, not whether it is on.
      { path: 'insights', element: gated(INSIGHTS_ENABLED, STAGE_B_ENABLED ? <InsightsStageB /> : <InsightsView />) },
      // Stage B replaces Library with the new screen (components/stageB/LibraryStageB.jsx).
      // A list's own page (/my-lists/:key) is unchanged.
      { path: 'my-lists', element: wrap(STAGE_B_ENABLED ? <LibraryStageB /> : <LibraryView />) },
      { path: 'my-lists/:key', element: wrap(<ListPage />) },
      // A book's, audiobook's, game's, anime's or manga's own page. Sends you Home while books, games and anime are off.
      { path: 'media/:itemId', element: gated(MEDIA_CATALOG_ENABLED, <MediaItemPage />) },
      { path: 'search',   element: wrap(<SearchView />) },
      // For You (issue #1872) arrives with Stage B. Sends you Home until then.
      { path: 'for-you',  element: gated(STAGE_B_ENABLED, <ForYouStageB />) },
      // Stage B gives smart lists a page of their own; live keeps them inside Library.
      { path: 'smart-lists', element: gated(STAGE_B_ENABLED, <SmartListStageB />) },
      { path: 'person/:personId', element: gated(TALENT_PAGES_ENABLED, <TalentPage />) },
      { path: 'browse',   element: gated(BROWSE_ENABLED, <BrowsePage />) },
      { path: 'settings', element: wrap(STAGE_B_ENABLED ? <SettingsStageB /> : <SettingsView />) },
      { path: 'settings/themes', element: gated(CUSTOM_LOOKS_ENABLED, <ThemesGallery />) },
      // Follow requests live on the Notifications page now (17 Sep 2026).
      { path: 'requests', element: <Navigate to={FOLLOWS_ENABLED ? '/notifications' : '/home'} replace /> },
      { path: 'notifications', element: wrap(STAGE_B_ENABLED ? <NotificationsStageB /> : <NotificationsView />) },
      { path: 'your-people', element: gated(FOLLOWS_ENABLED, <YourPeopleView />) },
      { path: 'import',   element: wrap(STAGE_B_ENABLED ? <ImportsStageBRoute /> : <ImportView />) },
    ],
  },

  // 404
  { path: '*', element: wrap(<NotFoundPage />) },
    ],
  },
]);

export default router;
