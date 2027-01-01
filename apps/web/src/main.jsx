import { StrictMode, Suspense, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import { configure } from '@plot/core/config.js';
import { parseUserAgent } from '@plot/core/clientContext.js';
import { notifyPendingWatchQueued } from '@plot/core/watchQueued.js';
import { captureAttribution, currentArticleAttribution, currentCampaignAttribution } from './utils/attribution.js';
import { PENDING_PICKS_SOURCE } from './utils/pendingPicks.js';
import { analyticsAllowed } from './utils/analyticsHost.js';
import { isAutomatedBrowser, isSaveBotFingerprint } from './utils/saveBotFingerprint.js';
import { isChunkError, markChunkReload, recentlyReloaded } from './utils/chunkError.js';
import { snapshotStorage } from './utils/snapshotStorage.js';
import { redactSensitiveUrl } from './utils/redactUrl.js';
import { isOpaqueBrowserException } from './utils/opaqueException.js';
import { track, EVENTS, _setAnalyticsBlocked, _setPostHogClient } from './lib/analytics.js';
import { analyticsChoiceState, onAnalyticsChoice } from './lib/analyticsChoice.js';
import { startHumanWebVitalsCapture } from './lib/webVitals.js';
import { premiumTrialPromptTriggerForImport, requestPremiumTrialPrompt } from '@plot/core/premiumTrialPrompt.js';

// Inject web env into the shared core before anything renders or fetches.
// Core modules read these via getConfig() — never import.meta.env directly.
configure({
  // Which app and device feedback comes from (core/clientContext.js). The
  // User-Agent is reduced to family names here and never stored whole.
  clientInfo: () => ({
    platform: 'web',
    ...parseUserAgent(navigator.userAgent, { maxTouchPoints: navigator.maxTouchPoints }),
  }),
  trackingJobsEnabled: import.meta.env.VITE_TRACKING_JOBS_ENABLED === 'true',
  importEventsEnabled: import.meta.env.VITE_IMPORT_EVENTS_ENABLED === 'true',
  importAnnotationsEnabled: import.meta.env.VITE_IMPORT_ANNOTATIONS_ENABLED === 'true',
  // On unless set to 'false'. Still needs importEventsEnabled; keep in step with
  // mobile's EXPO_PUBLIC_TVTIME_IMPORT_ENABLED and the import-worker's TVTIME_IMPORT_ENABLED.
  tvTimeImportEnabled: import.meta.env.VITE_TVTIME_IMPORT_ENABLED !== 'false',
  supabaseUrl: import.meta.env.VITE_SUPABASE_URL,
  supabaseAnonKey: import.meta.env.VITE_SUPABASE_ANON_KEY,
  tmdbProxyUrl: import.meta.env.VITE_TMDB_PROXY_URL,
  criticScoreUrl: `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/critic-score`,
  traktClientId: import.meta.env.VITE_TRAKT_CLIENT_ID,
  simklClientId: import.meta.env.VITE_SIMKL_CLIENT_ID,
  isDev: import.meta.env.DEV,
  // The last copy of this person's library, kept in this browser so pages
  // draw at once on the next visit (core deviceSnapshot.js).
  snapshotStorage,
  // PKCE instead of Supabase's default implicit flow. Implicit returns the
  // session in the URL fragment (`#access_token=…&refresh_token=…`), which puts
  // a long-lived refresh token into the address bar, browser history, and every
  // analytics tool watching the page. PKCE returns a single-use `?code=` bound
  // to a verifier held in this browser's localStorage, so the URL carries
  // nothing reusable. utils/authCallback.js already handles the `code` branch.
  //
  // Safe only because the email templates now link to /auth/callback with
  // `?token_hash=…&type=…` rather than {{ .ConfirmationURL }}: token_hash goes
  // through verifyOtp, which needs no verifier, so opening a magic link or a
  // password reset on a different device than the one that requested it still
  // works. Reverting the templates without reverting this breaks that.
  supabaseClientOptions: { auth: { flowType: 'pkce' } },
  affiliate: {
    amazonTags: {
      AU: import.meta.env.VITE_AMZ_TAG_AU,
      US: import.meta.env.VITE_AMZ_TAG_US,
      GB: import.meta.env.VITE_AMZ_TAG_GB,
    },
    appleToken: import.meta.env.VITE_APPLE_AT_TOKEN,
  },
  // Analytics seam: core fires this once per genuinely new watchlist add (any
  // surface). Previously only the /save deep link emitted watchlist_saved; now
  // every in-app save does too, and a first save counts as activation.
  onWatchlistSave: ({ tmdb_id, media_type, source }) => {
    track(EVENTS.WATCHLIST_SAVED, { tmdb_id, media_type, source, already_saved: false });
    // Tell the app shell about any non-onboarding save so it can open the title
    // panel straight away, where the foot bar already asks "Watched it?". The
    // titles picked on the theplot.tv homepage arrive several at once, like
    // onboarding's, so they get their one toast and no panel either.
    if (source === 'onboarding' || source === PENDING_PICKS_SOURCE) return;
    notifyPendingWatchQueued({ tmdb_id, media_type, source });
  },
  // Engagement seams — core fires these from the single canonical spot for each
  // action (any surface), so we never double-count or miss a surface. See
  // packages/core/config.js for the payload contracts.
  onWatchlistRemove: ({ tmdb_id, media_type, source }) =>
    track(EVENTS.WATCHLIST_REMOVED, { tmdb_id, media_type, source }),
  onWatched: ({ tmdb_id, media_type }) =>
    track(EVENTS.MARKED_WATCHED, { tmdb_id, media_type }),
  onRating: ({ tmdb_id, media_type, value }) =>
    track(EVENTS.RATING_SET, { tmdb_id, media_type, value }),
  onFollow: ({ target_user_id, following }) =>
    track(following ? EVENTS.USER_FOLLOWED : EVENTS.USER_UNFOLLOWED, { target_user_id }),
  onPersonFollow: ({ tmdb_person_id }) =>
    track(EVENTS.PERSON_FOLLOWED, { tmdb_person_id }),
  onCustomListChange: ({ list_id, action, smart }) =>
    track(action === 'created' ? EVENTS.CUSTOM_LIST_CREATED : EVENTS.CUSTOM_LIST_DELETED, { list_id, ...smart }),
  onCustomListItemChange: ({ list_id, tmdb_id, media_type, action }) =>
    track(action === 'added' ? EVENTS.LIST_ITEM_ADDED : EVENTS.LIST_ITEM_REMOVED,
      { list_id, tmdb_id, media_type }),
  onCustomListVisibility: ({ list_id, visibility, is_public }) =>
    track(EVENTS.LIST_VISIBILITY_CHANGED, { list_id, visibility, is_public }),
  onNewsSave: ({ saved, ...post }) =>
    track(saved ? EVENTS.NEWS_POST_SAVED : EVENTS.NEWS_POST_UNSAVED, post),
  onFavourite: ({ tmdb_id, media_type, favourited }) =>
    track(favourited ? EVENTS.FAVOURITE_ADDED : EVENTS.FAVOURITE_REMOVED, { tmdb_id, media_type }),
  onFollowRequestDecision: ({ target_user_id, approved }) =>
    track(approved ? EVENTS.FOLLOW_REQUEST_APPROVED : EVENTS.FOLLOW_REQUEST_DECLINED, { target_user_id }),
  onBlock: ({ blocked }) =>
    track(blocked ? EVENTS.USER_BLOCKED : EVENTS.USER_UNBLOCKED, {}),
  onReport: ({ reason, surface }) =>
    track(EVENTS.USER_REPORTED, { reason, surface }),
  onHistoryRemove: ({ tmdb_id, media_type }) =>
    track(EVENTS.HISTORY_ENTRY_REMOVED, { tmdb_id, media_type }),
  // One seam, four names: core reports where in a series the user moved, and
  // the action decides which event that is. Keeps the episode grind separate
  // from the bulk "mark the season watched" action in the funnels.
  onWatchProgress: ({ tmdb_id, action, season, episode, source }) => {
    const name = {
      started:   EVENTS.WATCHING_STARTED,
      stopped:   EVENTS.WATCHING_STOPPED,
      episode:   EVENTS.EPISODE_WATCHED,
      season:    EVENTS.SEASON_WATCHED,
      completed: EVENTS.SERIES_COMPLETED,
      episode_undone: EVENTS.EPISODE_UNWATCHED,
      season_undone:  EVENTS.SEASON_UNWATCHED,
    }[action];
    // started/stopped carry no season or episode; drop the keys rather than
    // sending nulls, so the PostHog property only exists where it means something.
    if (name) track(name, { tmdb_id, ...(season != null ? { season } : {}), ...(episode != null ? { episode } : {}), ...(source ? { source } : {}) });
  },
  onProfileUpdate: ({ fields }) => track(EVENTS.PROFILE_UPDATED, { fields }),
  // Failed writes, from the same canonical sites as the seams above. The
  // payload is already PII-free (codes and field names, never the message).
  onActionFailed: (payload) => track(EVENTS.ACTION_FAILED, payload),
  onMediaItemSave: (payload) => track(EVENTS.MEDIA_ITEM_SAVED, payload),
  onMediaItemUpdate: (payload) => track(EVENTS.MEDIA_ITEM_UPDATED, payload),
  onAlsoAsOpen: (payload) => track(EVENTS.ALSO_AS_OPENED, payload),
  onFreeTypeChosen: (payload) => track(EVENTS.FREE_TYPE_CHOSEN, payload),
  onAppHintUsed: (payload) => track(EVENTS.APP_HINT_USED, payload),
  onLoadFailed: (payload) => track(EVENTS.LOAD_FAILED, payload),
  onRecentSearchOpened: () => track(EVENTS.RECENT_SEARCH_OPENED, {}),
  onRecentSearchesCleared: () => track(EVENTS.RECENT_SEARCHES_CLEARED, {}),
  onEpisodeSearch: (payload) => track(EVENTS.EPISODE_SEARCH_RESULT_OPENED, payload),
  onAwardsShown: (payload) => track(EVENTS.TITLE_AWARDS_SHOWN, payload),
  // No onTonightPicker: Describe search (the counted one) is iPhone only since
  // 22 Dec 2026, so the web app fires none of the tonight_* events. The
  // matches Search draws for a typed request have their own, one event.
  onSearchMatchOpened: (payload) => track(EVENTS.SEARCH_MATCH_OPENED, payload),
  onReview: (payload) => track(EVENTS.REVIEW_WRITTEN, payload),
  onPrivateNote: (payload) => track(EVENTS.PRIVATE_NOTE_SAVED, payload),
  onImport: ({ stage, ...props }) => {
    const name = {
      selected: EVENTS.IMPORT_SOURCE_SELECTED,
      started: EVENTS.IMPORT_STARTED,
      completed: EVENTS.IMPORT_COMPLETED,
      failed: EVENTS.IMPORT_FAILED,
      export_opened: EVENTS.LETTERBOXD_EXPORT_OPENED,
      abandoned: EVENTS.LETTERBOXD_IMPORT_ABANDONED,
    }[stage];
    if (name) track(name, props);
    // A Trakt import that saved titles is one of the trial prompt's two moments.
    const trialTrigger = stage === 'completed' ? premiumTrialPromptTriggerForImport(props) : null;
    if (trialTrigger) requestPremiumTrialPrompt(trialTrigger);
  },
  // The undo toast reversed a removal. Never a committed action.
  onUndo: (payload) => track(EVENTS.ACTION_UNDONE, payload),
  onArtworkChange: (payload) => track(EVENTS.ARTWORK_CHANGED, payload),
  onLifecycleEmailsChange: (payload) => track(EVENTS.LIFECYCLE_EMAILS_CHANGED, payload),
  // Account-delete lifecycle (reliability gate).
  onDeleteAccountStarted: () => track(EVENTS.ACCOUNT_DELETE_STARTED, {}),
  onDeleteAccountFailed: (payload) => track(EVENTS.ACCOUNT_DELETE_FAILED, payload),
});

// Whether this visitor's own answer lets analytics run. Someone who said no
// (the plot_dnt cookie, shared with theplot.tv, or one visit with ?dnt=1) gets
// none. Someone whose device looks like it is in the EU, the EEA, the UK or
// Switzerland gets none until they press Allow on the card below. Everyone
// else is on. Rules: @plot/core/analyticsConsent.js.
let analyticsChoice = analyticsChoiceState();

// analyticsAllowed() keeps localhost, preview builds and CI out of the one
// production project. Gating the TOKEN means posthog-js is never imported
// off-production: no cookie, session or replay starts there.
const posthogProjectToken = analyticsAllowed() && import.meta.env.VITE_PUBLIC_POSTHOG_PROJECT_TOKEN;
// Read at call time, not once: the answer can arrive after the page loaded.
const posthogToken = () => (analyticsChoice.enabled ? posthogProjectToken : false);
// While the answer is no, or not given yet, analytics calls are dropped, not
// queued. What someone did before saying yes is not sent after they say yes.
_setAnalyticsBlocked(!analyticsChoice.enabled);

// Read the acquisition attribution the marketing site forwarded onto this link
// (utm_*, click ids, referrer, src) and attach it to every event + the person,
// so signup / activation stay traceable to their source. First-touch wins.
const attribution = captureAttribution();
const currentArticle = currentArticleAttribution();
// This visit's utm_* and click ids, read before a sign-in redirect replaces
// the URL. Session scope only, so an older first-touch source stays on first_*.
const currentCampaign = currentCampaignAttribution();

// posthog-js is the single largest chunk in the app (113 KB gzip, bigger than
// React), so it waits until the route graph below has arrived. Until 2026-11-12
// it was imported here at startup, in parallel with the route chunks, and on a
// slow phone connection the two shared the bandwidth: production /signup at
// 0.8 Mbps had PostHog done at 1.9 s while 1 KB route chunks dragged to 7.5 s
// and nothing painted until 9.6 s (issue 1596). Nothing breaks in the gap:
// every analytics call in lib/analytics.js queues until _setPostHogClient()
// hands it the real client below. The cost is a visitor who leaves before the
// first page even renders is not recorded at all.
//
// Project-level automatic Web Vitals capture stays off because the marketing
// site receives mostly scraper traffic. The app opts in only after a trusted
// human interaction, so real app performance remains measurable without
// reopening that ingestion problem. Started now, not with PostHog: it only
// listens for the first interaction, and its events queue like any other.
if (posthogToken()) startHumanWebVitalsCapture();

let posthogStarted = false;
function startPostHog() {
  const token = posthogToken();
  if (!token || posthogStarted) return;
  posthogStarted = true;
  import('posthog-js').then(({ default: posthog }) => {
    posthog.init(token, {
      // Default to the managed reverse proxy rather than to posthog-js's own
      // us.i.posthog.com, which ad blockers target. The deployed value comes
      // from the Cloudflare Pages dashboard, outside this repo, so without a
      // default here an unset variable reports direct with nothing in the repo
      // to show it. That is the shape of what happened when the proxy landed in
      // 88d52b7 (2026-07-28): every hardcoded init moved, but the Pages variable
      // kept its pre-proxy value, leaving the app the only surface still
      // reporting direct until 2026-09-06. The four snippet surfaces hardcode
      // this same host. Note a stale explicit value still beats this default.
      api_host: import.meta.env.VITE_PUBLIC_POSTHOG_HOST || 'https://a.theplot.tv',
      // Required alongside a reverse-proxy api_host so PostHog's own links
      // (e.g. session replay URLs) still point back at the real dashboard.
      ui_host: 'https://us.posthog.com',
      defaults: '2026-01-30',
      // Capture in-app navigation. This is an SPA (react-router createBrowserRouter),
      // so there are no full page loads after boot — 'history_change' fires a single
      // $pageview on each History API navigation. Set explicitly (not left to
      // `defaults`) so route tracking survives any future change to the defaults key.
      capture_pageview: 'history_change',
      // Autocapture clicks / inputs / form submits as a backstop under the curated
      // events in lib/analytics.js — so surfaces we didn't hand-instrument still
      // produce data. Explicit for the same reason as capture_pageview above.
      autocapture: true,
      // Share the anonymous id across theplot.tv ↔ app.theplot.tv so the
      // landing → signup funnel is one funnel. Must match website/js/config.js.
      persistence: 'localStorage+cookie',
      cross_subdomain_cookie: true,
      // Auto-report unhandled errors + promise rejections to PostHog Error Tracking,
      // not just the ones our ErrorBoundaries catch. Turn on Error Tracking in the
      // PostHog project for these to show up.
      //
      // Off in dev: there is one PostHog project, so a localhost HMR error or a
      // half-written component lands in the same Error Tracking inbox as real
      // production failures, and the inbox is what triage reads.
      capture_exceptions: !import.meta.env.DEV,
      // Never send the URL fragment to PostHog. /auth/callback receives Supabase's
      // implicit-flow session as `#access_token=…&refresh_token=…`, and $current_url
      // is window.location.href verbatim, so the fragment was landing in captured
      // events and session recordings. The access token expires in an hour; the
      // refresh token alongside it does not, and can be exchanged for new sessions
      // indefinitely using only the public anon key.
      //
      // posthog-js turns this on by default only from `defaults: '2026-06-25'`
      // onward, and we pin '2026-01-30' above, so it has to be set explicitly.
      // Bumping `defaults` instead would silently change unrelated behaviour.
      disable_capture_url_hashes: true,
      // disable_capture_url_hashes only drops the *fragment*. Since the move to
      // PKCE the callback carries its credential in the query instead —
      // `?code=…` for OAuth, `?token_hash=…` for email links — so those still
      // reach $current_url untouched. Both are single-use and short-lived, which
      // is why this is defence in depth rather than the fix, but there's no
      // reason to ship credentials to analytics at all. Scrub the URL-ish
      // properties on every event before it leaves the browser.
      before_send: (event) => {
        const props = event?.properties;
        // Drop only the October 2026 direct /save fingerprint. Check the route
        // for each event so a real visitor continuing to signup is still counted.
        if (isSaveBotFingerprint({
          hostname: window.location.hostname,
          pathname: props?.$pathname || window.location.pathname,
          userAgent: navigator.userAgent,
          referrer: document.referrer,
          screenWidth: window.screen?.width,
          screenHeight: window.screen?.height,
        })) return null;
        // Browsers that report themselves as automated never count as a /save
        // visit, or as a signup-form visit after /save redirects them there.
        // Same per-event route check as above.
        if (isAutomatedBrowser({
          pathname: props?.$pathname || window.location.pathname,
          userAgent: navigator.userAgent,
          webdriver: navigator.webdriver,
          languageCount: navigator.languages?.length,
        })) return null;
        // An exception the browser masked to "Script error." carries no
        // message, filename or stack, so it can only ever be closed, never
        // diagnosed. Drop it rather than let it open an Error Tracking issue.
        // Turnstile.jsx sets crossOrigin so its own errors arrive intact; this
        // is the backstop for the next third-party script.
        if (event?.event === '$exception' && isOpaqueBrowserException(props?.$exception_list)) {
          return null;
        }
        if (props) {
          for (const key of ['$current_url', '$referrer', '$session_entry_url', '$pathname']) {
            if (typeof props[key] === 'string') props[key] = redactSensitiveUrl(props[key]);
          }
        }
        return event;
      },
      session_recording: {
        // Replays must never show what someone typed: the review editor, the
        // private note editor and the auth form are all inputs. Text content
        // stays visible so a replay is still debuggable.
        maskAllInputs: true,
        // Applies to captured network requests, not the replay's page URL
        // (posthog-recorder.js runs it over request/response headers). Inert
        // unless network capture is enabled — kept so that turning it on later
        // can't start recording the Supabase auth calls with their tokens.
        maskCapturedNetworkRequestFn: (request) => {
          // Private note bodies must never enter replay network recordings.
          if (/\/(private_title_notes|rpc\/save_private_title_note|export-user-data)(?:[?/#]|$)/.test(request?.name || '')) return null;
          if (request?.name) request.name = redactSensitiveUrl(request.name);
          return request;
        },
      },
    });
    posthog.register({ platform: 'web' });
    if (Object.keys(attribution).length > 0) {
      // Register under first_* names, not the raw utm_* ones. Super properties
      // are merged over PostHog's own per-event URL properties, so registering
      // a raw `utm_source` stamps this person's FIRST-touch source onto every
      // event, overwriting the campaign the event actually happened under. The
      // two answer different questions and both are worth keeping.
      const firstTouch = Object.fromEntries(
        Object.entries(attribution).map(([k, v]) => [`first_${k}`, v]),
      );
      posthog.register(firstTouch);
      // Person properties stay unprefixed: $set_once means first write wins, so
      // these are already first-touch by construction and are what the
      // acquisition cohorts break down on.
      posthog.setPersonProperties(undefined, attribution);
    }
    // First touch remains immutable above. This session-scoped property names
    // the What’s On article being acted on now, even for a returning visitor
    // whose original acquisition source came from somewhere else.
    if (Object.keys(currentArticle).length > 0) {
      posthog.register_for_session(currentArticle);
    }
    if (Object.keys(currentCampaign).length > 0) {
      posthog.register_for_session(currentCampaign);
    }
    _setPostHogClient(posthog);
  });
}

// The question itself, for the visitors who have to be asked. Its own chunk,
// so nobody else downloads it. Outside the router: it shows on every page.
// Not in the small window Plot opens to connect an account
// (hooks/useImportStart.js names it plot-trakt): it shows one message and
// closes. The question waits in the page that opened it.
const inConnectPopup = Boolean(window.opener) && window.name.startsWith('plot-');
const AnalyticsConsent = analyticsChoice.needsPrompt && !inConnectPopup
  ? lazy(() => import('./components/AnalyticsConsent.jsx'))
  : null;

// Keep every external stylesheet and the route graph off the browser's
// render-blocking path. index.html has the tiny styles needed for its wordmark;
// Vite resolves these imports only after the app CSS is ready, preventing an
// unstyled app flash when React replaces that initial document content.
Promise.all([
  import('./index.css'),
  import('react-router-dom'),
  import('./router.jsx'),
])
  .then(([, { RouterProvider }, { default: router }]) => {
    const mount = () => createRoot(document.getElementById('root')).render(
      <StrictMode>
        <RouterProvider router={router} />
        {AnalyticsConsent && <Suspense fallback={null}><AnalyticsConsent /></Suspense>}
      </StrictMode>,
    );
    if (document.getElementById('root')) mount();
    else document.addEventListener('DOMContentLoaded', mount, { once: true });
    startPostHog();
    // Kill switches read PostHog flags with a fixed id, not the visitor's, so
    // they run even when analytics is off for this visitor. Production hosts only:
    // previews and localhost keep their launch settings.
    if (analyticsAllowed()) {
      import('./lib/killSwitches.js').then(({ startKillSwitches }) => startKillSwitches({
        router,
        host: import.meta.env.VITE_PUBLIC_POSTHOG_HOST || 'https://a.theplot.tv',
        token: import.meta.env.VITE_PUBLIC_POSTHOG_PROJECT_TOKEN,
      })).catch(() => { /* a switch failing must never break start-up */ });
    }
  })
  .catch((error) => {
    if (isChunkError(error) && !recentlyReloaded()) {
      markChunkReload();
      window.location.reload();
      return;
    }
    console.error('Plot startup error:', error);
    window.__plotShowStartupFallback?.();
    // A broken start is exactly what Error Tracking should see.
    startPostHog();
  });

// Start the Supabase SDK while the router is still downloading. Every route
// reads the session, but until now this download began only once the router
// chunk had arrived and run (utils/loadSupabase.js starts it on evaluation),
// one round trip later than it had to. RootRoute, the page / opens, waited
// the same way. Started after the imports above so they keep their place in
// the queue. A failed fetch is ignored: the real import retries it.
import('@plot/core/supabase.js').catch(() => {});
if (window.location.pathname === '/') import('./pages/RootRoute.jsx').catch(() => {});

// The visitor's answer changed: the question card, the switch in Settings, or
// an answer given in another tab or on theplot.tv (lib/analyticsChoice.js
// reads the cookie again when this tab is looked at). A yes starts everything
// that was held back. A no after analytics had started stops the running
// client (_setAnalyticsBlocked in lib/analytics.js).
onAnalyticsChoice((next) => {
  analyticsChoice = next;
  _setAnalyticsBlocked(!next.enabled);
  if (!next.enabled || !posthogToken()) return;
  startHumanWebVitalsCapture();
  startPostHog();
});
