// Injects the mobile (Expo) environment into the shared core. Import this FIRST
// at the app root (app/_layout.tsx) — before any core data call runs.
// Web does the equivalent in src/main.jsx. Core reads these via getConfig().
import 'react-native-url-polyfill/auto';
import { AppState, Platform } from 'react-native';
import Constants from 'expo-constants';
import { configure } from '@plot/core/config.js';
import { notifyPendingWatchQueued } from '@plot/core/watchQueued.js';
import { onUpgradeSheetGateHit, onUpgradeSheetGateViewed } from '@plot/core/upgradeSheet.js';
import { premiumTrialPromptTriggerForImport, requestPremiumTrialPrompt } from '@plot/core/premiumTrialPrompt.js';
import { secureSessionStorage } from './secureStorage';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { initAnalytics, track, EVENTS } from './analytics';
import { FOR_YOU } from '@plot/core/copy/forYou.js';
import { confirmDone, tapDone } from './feedback';

initAnalytics();
onUpgradeSheetGateHit((feature) => track(EVENTS.PREMIUM_GATE_HIT, { feature }));
onUpgradeSheetGateViewed((feature, surface) => track(EVENTS.PREMIUM_GATE_VIEWED, { feature, surface }));

configure({
  // Which app and device feedback comes from (core/clientContext.js). The
  // model is not sent: phone or tablet, the iOS version and the app version.
  clientInfo: () => ({
    platform: 'ios' as const,
    deviceClass: Platform.OS === 'ios' && Platform.isPad ? 'tablet' as const : 'phone' as const,
    os: `${Platform.OS === 'ios' && Platform.isPad ? 'iPadOS' : 'iOS'} ${Platform.Version}`,
    appVersion: Constants.expoConfig?.version ?? null,
  }),
  // Whether the app is on screen. Core has no document to ask on the phone;
  // with this it stops polling import jobs in the background and re-reads
  // history when the app is reopened (@plot/core/appVisibility.js).
  appVisibility: {
    // 'active' is on screen. Before the first report the state can be unknown,
    // which counts as on screen: the app is being opened.
    isVisible: () => AppState.currentState !== 'background' && AppState.currentState !== 'inactive',
    subscribe: (listener) => {
      const subscription = AppState.addEventListener('change', listener);
      return () => subscription.remove();
    },
  },
  trackingJobsEnabled: process.env.EXPO_PUBLIC_TRACKING_JOBS_ENABLED === 'true',
  importEventsEnabled: process.env.EXPO_PUBLIC_IMPORT_EVENTS_ENABLED === 'true',
  // Same pair as web's VITE_IMPORT_* and the import-worker's IMPORT_*: keep
  // all three surfaces in step, or a file reads one way here and another in
  // the background worker.
  importAnnotationsEnabled: process.env.EXPO_PUBLIC_IMPORT_ANNOTATIONS_ENABLED === 'true',
  // On unless set to 'false', the same rule as web and the import-worker.
  tvTimeImportEnabled: process.env.EXPO_PUBLIC_TVTIME_IMPORT_ENABLED !== 'false',
  supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL ?? '',
  supabaseAnonKey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '',
  tmdbProxyUrl: process.env.EXPO_PUBLIC_TMDB_PROXY_URL ?? '',
  criticScoreUrl: `${process.env.EXPO_PUBLIC_SUPABASE_URL ?? ''}/functions/v1/critic-score`,
  traktClientId: process.env.EXPO_PUBLIC_TRAKT_CLIENT_ID ?? '',
  simklClientId: process.env.EXPO_PUBLIC_SIMKL_CLIENT_ID ?? '',
  isDev: typeof __DEV__ !== 'undefined' ? __DEV__ : false,
  // Analytics seams: core fires these from the one canonical spot for each
  // action, whatever surface triggered it, so mobile gets the same engagement
  // events as web without instrumenting every screen. Same wiring as the web
  // app's src/main.jsx — see packages/core/config.js for the payloads.
  onWatchlistSave: ({ tmdb_id, media_type, source }) => {
    track(EVENTS.WATCHLIST_SAVED, { tmdb_id, media_type, source, already_saved: false });
    if (source === 'onboarding') return;
    // Every new save says so, from the one place they all pass through. For You
    // has its own "Saved · Undo" line on the card, and a status move names the
    // move instead (TitleStageB.tsx).
    if (source !== 'for_you' && source !== 'title_status') confirmDone(FOR_YOU.savedToast);
    // For You shows its own line, so it gets the tap alone.
    else if (source === 'for_you') tapDone();
    notifyPendingWatchQueued({ tmdb_id, media_type, source });
  },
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
  onCustomListChange: ({ list_id, action }) =>
    track(action === 'created' ? EVENTS.CUSTOM_LIST_CREATED : EVENTS.CUSTOM_LIST_DELETED, { list_id }),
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
  // A title opened from the Matches in Search (core searchMatches.js). Never the words typed.
  onSearchMatchOpened: (payload) => track(EVENTS.SEARCH_MATCH_OPENED, payload),
  onEpisodeSearch: (payload) => track(EVENTS.EPISODE_SEARCH_RESULT_OPENED, payload),
  onAwardsShown: (payload) => track(EVENTS.TITLE_AWARDS_SHOWN, payload),
  // The Tonight picker: one seam, five names, same shape as onWatchProgress.
  onTonightPicker: ({ action, ...props }) => {
    const name = {
      drawn:               EVENTS.TONIGHT_PICKS_DRAWN,
      opened:              EVENTS.TONIGHT_PICK_OPENED,
      search_saved:        EVENTS.TONIGHT_SEARCH_SAVED,
      saved_search_opened: EVENTS.TONIGHT_SAVED_SEARCH_OPENED,
      // A Describe search (iPhone only; web counts nothing).
      described:           EVENTS.TONIGHT_REQUEST_DESCRIBED,
    }[action];
    if (name) track(name, props);
  },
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
  onDeleteAccountFailed: (payload: { reason: string; status?: number }) => track(EVENTS.ACCOUNT_DELETE_FAILED, payload),
  // The last copy of this person's library, kept on the phone so screens draw
  // at once on the next open (core deviceSnapshot.js). AsyncStorage cannot
  // answer on a first render, so the root layout reads the copies into memory
  // before any screen draws (hydrateSnapshots in app/_layout.tsx) and removes
  // them on sign-out.
  snapshotStorage: {
    getItem: (key: string) => AsyncStorage.getItem(key),
    setItem: (key: string, value: string) => AsyncStorage.setItem(key, value),
    removeItem: (key: string) => AsyncStorage.removeItem(key),
    keys: async () => [...await AsyncStorage.getAllKeys()],
  },
  // The storage seam: mobile persists the Supabase session encrypted, key held
  // in the Keychain/Keystore via SecureStore (see lib/secureStorage.ts).
  supabaseClientOptions: {
    auth: {
      storage: secureSessionStorage,
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
    },
  },
});
