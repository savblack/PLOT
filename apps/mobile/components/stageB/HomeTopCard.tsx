/**
 * The one card at the top of Stage B Home: an import (running, done, or
 * stopped), a new member's first week of Premium, "How was [title]?" for
 * something just finished, Finishing touches, or Rate Plot. Which of them shows, and when, is decided in @plot/core
 * (homeTopCards.js, with each card's own rule in importJobs.js,
 * premiumFirstWeek.js, finishingTouches.js and ratePlot.js); the words are in
 * @plot/core/copy. This file reads the phone's side of it (AsyncStorage, the
 * import jobs) and draws the answer.
 *
 * These four cards were on the older Home only, so nobody saw them once Stage
 * B was switched on (18 Dec 2026). They are back here, one at a time, each
 * with a way to close it that stays closed.
 *
 * Plain rows and buttons, no sheet of its own: every row opens a screen the
 * app already has. Rate Plot opens the App Store's review page. The system
 * rating prompt (expo-store-review) is not installed; adding it needs a new
 * build.
 *
 * "How was [title]?" (Savannah, 22 Dec 2026: back from the older Home, with
 * a better layout): the poster, the question, when it was watched, five large
 * stars and Not now. Which title is @plot/core/ratePrompt.js
 * (rateTitleCardEntry: finished in the last three days, not rated, not a
 * did-not-finish, never while their free plan keeps another kind of media).
 * A star saves through useHistory's updateEntry, the save every rating uses,
 * so rating_set fires as usual; the card then says what was saved and offers
 * Undo for a few seconds, which puts the rating back to none. Not now stops
 * asking about that title on this phone (lib/ratePrompt.ts, the same list the
 * older card used), and both cancel the next-morning reminder for it.
 *
 * Tips (Savannah, 23 Dec 2026): one helpful hint at a time ("Make Plot
 * yours", search, import, rate something, reminders...). Which one is
 * @plot/core/appHints.js pickAppHint, the same rule as web; the words are
 * @plot/core/copy/appHints.js. Put away and done are remembered on this phone
 * (lib/appHints.ts). The card is Apple glass with a pale tint (GlassSurface).
 */
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { ActivityIndicator, Image, Linking, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import {
  homeTopCard, importCardHiddenKey, importCardJob, importCardView, reportHomeCardAction,
  type HomeTopCardId,
} from '@plot/core/homeTopCards.js';
import { importJobFinished, importJobsReportedKey, noteImportJobReported, reportImportJob, useImportJobs } from '@plot/core/importJobs.js';
import { finishingTouchesCard, firstWatchlistShow, type FinishingTouchId, type FinishingTouchesState } from '@plot/core/finishingTouches.js';
import {
  premiumFirstWeekCardSteps, premiumFirstWeekVisible,
  type PremiumFirstWeekCardId, type PremiumFirstWeekState,
} from '@plot/core/premiumFirstWeek.js';
import {
  APP_STORE_REVIEW_URL, dismissRatePlot, noteRatePlotOpened, noteRatePlotShown, ratePlotDue, ratePlotSessionTrouble,
  subscribeRatePlotTrouble, type RatePlotState,
} from '@plot/core/ratePlot.js';
import { isPremiumProfile } from '@plot/core/premium.js';
import { oncePerSession } from '@plot/core/oncePerSession.js';
import { IMPORT_JOBS } from '@plot/core/copy/importJobs.js';
import { FINISHING_TOUCHES } from '@plot/core/copy/finishingTouches.js';
import { PREMIUM_FIRST_WEEK } from '@plot/core/copy/premiumFirstWeek.js';
import { RATE_PLOT } from '@plot/core/copy/ratePlot.js';
import { RATE_PROMPT } from '@plot/core/copy/ratePrompt.js';
import { UNDO } from '@plot/core/copy/undo.js';
import { UNDO_WINDOW_MS } from '@plot/core/undo.js';
import { daysSinceWatched, rateTitleCardEntry, watchedAgoLabel } from '@plot/core/ratePrompt.js';
import { ratingToStars } from '@plot/core/ratings.js';
import { useUserArtwork } from '@plot/core/useUserArtwork.js';
import { COMMON } from '@plot/core/copy/common.js';
import { readStorage, removeStorage, writeStorage } from '../../lib/storage';
import { closeFinishingTouches, markImportDone, readFinishingTouches } from '../../lib/finishingTouches';
import { closePremiumFirstWeek, notePremiumPlan } from '../../lib/premiumFirstWeek';
import { readRatePlot, updateRatePlot } from '../../lib/ratePlot';
import { cancelRateReminder, dismissRatePrompt, readDismissedRatePrompts } from '../../lib/ratePrompt';
import { track, EVENTS } from '../../lib/analytics';
import { Palette, fontFamily, fontSize, posterUrl, radii, spacing } from '../../lib/tokens';
import { useTheme } from '../../contexts/ThemeContext';
import { useAppData } from '../../contexts/AppDataContext';
import { useMediaPanel } from '../../contexts/MediaPanelContext';
import Button, { TextLink } from '../Button';
import Icon from '../Icon';
import ImportSourceIcon from '../ImportSourceIcon';
import Stars from '../Stars';
import GlassSurface, { type GlassTint } from '../GlassSurface';
import {
  dismissAppHint, importedBeforeSignal, markAppHintDone, pickAppHint, reportHintUsed,
  type AppHint, type AppHintId, type AppHintsState,
} from '@plot/core/appHints.js';
import { APP_HINTS } from '@plot/core/copy/appHints.js';
import { canTrack } from '@plot/core/freeType.js';
import { updateAppHints, useAppHintsState } from '../../lib/appHints';

/** A history row, as far as the rating card reads it. */
type RateEntry = { tmdb_id: number; media_type: string; title?: string; poster_path?: string | null; watched_at?: string | null };

type Job = {
  id: string; source: string; status: string; imported: number;
};
/** A value read from the phone's storage for one account. `null` until the read lands. */
type Stored<T> = { userId: string; value: T } | null;

/** Where each row leads. Screens the app already has. */
const IMPORTS = '/(app)/settings?section=connections';
const LIBRARY = '/(app)/my-lists';
const THEMES = '/(app)/themes';
const SEARCH = '/(app)/search';

/**
 * The tint in a tip's glass: the pale pink accent for every tip, in Light and
 * Dark (Savannah, 23 Dec 2026: no sage for tips).
 */
const HINT_TINT: GlassTint = 'accent';

const FIRST_WEEK_ROUTES: Record<PremiumFirstWeekCardId, string> = {
  theme: '/(app)/themes',
  appIcon: '/(app)/app-icon',
  smartList: '/(app)/smart-lists',
};

/**
 * @param settled    Home's lists and alerts choice have loaded.
 * @param setupDone  "Get set up" is finished.
 * @param titlesCount titles saved, being watched or logged.
 * @param alertsOn   Home's alerts choice, undefined while it loads (the tips' reminders hint).
 * @param setupShowing "Get set up" is on the page.
 * @param turnOnAlerts Home's own alerts switch-on (asks for notifications first); true when it worked.
 * @param describe   the typed-sentence search, when this phone can run it (Apple Intelligence) and Home can open it.
 * @returns `ready`: the card's own reads are back (false means "not known
 *   yet", not "no card"). `opensPage`: Home should open on its page, not the
 *   full-screen Up next cards. `node`: the card, or null.
 */
export function useHomeTopCard({ settled, setupDone, titlesCount, alertsOn, setupShowing, turnOnAlerts, describe, mediaCount }: {
  settled: boolean; setupDone: boolean; titlesCount: number;
  /** Books, audiobooks and games saved (homeMediaCount), undefined until Home has read them. */
  mediaCount: number | undefined;
  alertsOn: boolean | undefined; setupShowing: boolean;
  turnOnAlerts: () => Promise<boolean>;
  describe: (() => void) | null;
}): {
  ready: boolean; opensPage: boolean; node: ReactNode;
} {
  const router = useRouter();
  const { open: openPanel } = useMediaPanel();
  const { userId, user, profile, watchlist, watching, history, screenReadOnly, planAccess, freePlan, freePlanPending } = useAppData();
  const hintState = useAppHintsState(userId);
  const [hintNow] = useState(() => Date.now());
  const [hintBusy, setHintBusy] = useState(false);
  const imports = useImportJobs(userId);

  /* ── What this phone remembers ── */
  const [hiddenImport, setHiddenImport] = useState<Stored<string | null>>(null);
  const [touches, setTouches] = useState<Stored<FinishingTouchesState | null>>(null);
  const [week, setWeek] = useState<Stored<PremiumFirstWeekState | null>>(null);
  const [rate, setRate] = useState<Stored<RatePlotState>>(null);
  const [rateDismissed, setRateDismissed] = useState<Stored<Set<string>>>(null);
  // The title just rated, while its Undo is offered.
  const [justRated, setJustRated] = useState<{ entry: RateEntry; value: number } | null>(null);
  const [rateBusy, setRateBusy] = useState(false);
  const [rateFailed, setRateFailed] = useState(false);
  // null while the profile is loading: neither plan has been seen yet.
  const isPremium = profile ? isPremiumProfile(profile) : null;
  const createdAt: string | null = user?.created_at ?? null;

  useEffect(() => {
    if (!userId) return undefined;
    let alive = true;
    void readStorage(importCardHiddenKey(userId)).then(value => { if (alive) setHiddenImport({ userId, value }); });
    void readFinishingTouches(userId).then(value => { if (alive) setTouches({ userId, value }); });
    void readRatePlot(userId).then(value => { if (alive) setRate({ userId, value }); });
    void readDismissedRatePrompts(userId).then(value => { if (alive) setRateDismissed({ userId, value }); });
    return () => { alive = false; };
  }, [userId]);

  useEffect(() => {
    if (!userId || isPremium === null) return undefined;
    let alive = true;
    void notePremiumPlan(userId, { isPremium, accountCreatedAt: createdAt }).then(({ state, started }) => {
      // Counted once, when the week really starts.
      if (started) track(EVENTS.PREMIUM_FIRST_WEEK_STARTED);
      if (alive) setWeek({ userId, value: state });
    });
    return () => { alive = false; };
  }, [userId, isPremium, createdAt]);

  const mine = <T,>(stored: Stored<T>): stored is { userId: string; value: T } => !!stored && stored.userId === userId;
  const sessionTrouble = useSyncExternalStore(subscribeRatePlotTrouble, ratePlotSessionTrouble);

  /* ── Each card's own answer ── */
  const job: Job | null = mine(hiddenImport) ? importCardJob(imports, { hiddenRunningId: hiddenImport.value }) : null;
  const weekSteps = useMemo(() => premiumFirstWeekCardSteps(), []);
  const weekDue = mine(week) && weekSteps.length > 0 && premiumFirstWeekVisible(week.value, { isPremium: isPremium === true });

  const show = useMemo(() => firstWatchlistShow(watchlist.items), [watchlist.items]);
  const touchesState = mine(touches) ? touches.value : null;
  const touchesCard = useMemo(() => {
    // Most of these steps save or import movies and TV, which is refused when
    // their free plan keeps Books, Games or Anime. The card is not for them.
    if (!settled || screenReadOnly) return null;
    return finishingTouchesCard({
      state: touchesState,
      setupDone,
      signals: {
        savedCount: watchlist.items?.length ?? 0,
        followingCount: 0,
        peopleCount: 0,
        importDone: !!touchesState?.importDone,
        traktImportDone: !!touchesState?.traktImportDone,
        progressDone: (watching.items?.length ?? 0) > 0
          || (history.entries ?? []).some((entry: { media_type?: string }) => entry?.media_type === 'tv'),
        showProgress: !!show,
        // Follows and person alerts are switched off (features.js); their steps stay off the card.
        showFriends: false,
        showPeople: false,
      },
    });
  }, [settled, screenReadOnly, touchesState, setupDone, watchlist.items, watching.items, history.entries, show]);

  const rateEntry: RateEntry | null = useMemo(
    () => (rateDismissed && rateDismissed.userId === userId
      ? rateTitleCardEntry(history.entries ?? [], { readOnly: !!screenReadOnly, dismissed: rateDismissed.value })
      : null),
    [history.entries, screenReadOnly, rateDismissed, userId],
  );

  // The tip: nothing while the plan or Premium is still loading, as on web.
  const hint: AppHint | null = useMemo(() => {
    if (!settled || !hintState || freePlanPending || isPremium === null) return null;
    // The typed-sentence hint only where that search can run on this phone;
    // left out for now, not saved as done.
    const state: AppHintsState = describe ? hintState : markAppHintDone(hintState, 'describe-search');
    return pickAppHint({
      platform: 'ios',
      now: hintNow,
      isPremium,
      plan: freePlan,
      titlesCount,
      history: history.entries ?? [],
      watchingCount: watching.items?.length ?? 0,
      alertsOn,
      mediaCount,
      access: planAccess,
      importedBefore: importedBeforeSignal({
        importDone: touchesState?.importDone === true || touchesState?.traktImportDone === true,
        titlesCount,
        historyCount: (history.entries ?? []).length,
      }),
      setupShowing,
      readOnly: !!screenReadOnly,
      otherNotice: !!screenReadOnly,
    }, state);
  }, [settled, hintState, freePlanPending, isPremium, describe, hintNow, freePlan, titlesCount, history.entries, watching.items, alertsOn, touchesState, setupShowing, screenReadOnly, planAccess, mediaCount]);

  const rateDue = mine(rate) && ratePlotDue({ state: rate.value, accountCreatedAt: createdAt, titlesCount, setupDone, sessionTrouble });

  const ready = settled && !imports.loading && mine(hiddenImport) && mine(touches) && mine(rate) && mine(rateDismissed) && !!hintState && (mine(week) || isPremium === null);
  const card = homeTopCard({
    ready,
    due: { import: !!job, premiumFirstWeek: weekDue, rateTitle: !!rateEntry || !!justRated, hint: !!hint, finishingTouches: !!touchesCard, ratePlot: rateDue },
  });
  const cardId: HomeTopCardId | null = card?.id ?? null;

  /* ── Things that happen because a card is on screen ── */

  // A finished import seen for the first time on this phone: counted once
  // (import_completed or import_failed), and it ticks Finishing touches.
  const noted = useRef<string | null>(null);
  useEffect(() => {
    if (!userId || !job || !importJobFinished(job) || noted.current === job.id) return;
    noted.current = job.id;
    const key = importJobsReportedKey(userId);
    void readStorage(key).then(async raw => {
      const reported = noteImportJobReported(raw, job.id);
      if (!reported.fresh) return;
      if (await writeStorage(key, reported.value)) reportImportJob(job);
    });
    void removeStorage(importCardHiddenKey(userId));
    if (job.imported > 0) {
      void markImportDone(userId, job.source, job.imported).then(next => { if (next) setTouches({ userId, value: next }); });
    }
  }, [userId, job]);

  // Called by a card when it is really drawn. Home can be on the full-screen
  // Up next cards with a card waiting on the page behind them; nothing is
  // counted, and Rate Plot's clock does not start, until the card is seen.
  const rateShown = useCallback(() => {
    if (!userId) return;
    void updateRatePlot(userId, state => noteRatePlotShown(state)).then(value => setRate({ userId, value }));
  }, [userId]);
  // The two checklists keep the "seen" counts they have always sent.
  const touchesDone = touchesCard?.doneCount ?? 0;
  const touchesTotal = touchesCard?.total ?? 0;
  const touchesShown = useCallback(() => {
    oncePerSession('finishing_touches_viewed', () => track(EVENTS.FINISHING_TOUCHES_VIEWED, { done_count: touchesDone, total: touchesTotal }));
  }, [touchesDone, touchesTotal]);
  const weekShown = useCallback(() => {
    oncePerSession('premium_first_week_viewed', () => track(EVENTS.PREMIUM_FIRST_WEEK_VIEWED, { total: weekSteps.length }));
  }, [weekSteps.length]);

  /* ── What the buttons do ── */
  const go = useCallback((href: string) => router.push(href as Href), [router]);

  const closeImport = useCallback(async (state: string) => {
    if (!userId || !job) return;
    reportHomeCardAction(track, { card: 'import', action: 'dismissed', state });
    if (importJobFinished(job)) { await imports.dismiss(job.id); return; }
    // Still running: there is nothing to see off yet, so this phone just stops showing it.
    await writeStorage(importCardHiddenKey(userId), job.id);
    setHiddenImport({ userId, value: job.id });
  }, [userId, job, imports]);

  const openImport = useCallback((state: string, action: 'library' | 'review' | 'retry') => {
    if (!job) return;
    reportHomeCardAction(track, { card: 'import', action: 'opened', state });
    // Finish matching leaves the card until the matching is done. The other two see it off.
    if (action !== 'review') void imports.dismiss(job.id);
    go(action === 'library' ? LIBRARY : IMPORTS);
  }, [job, imports, go]);

  const openTouch = useCallback((step: FinishingTouchId) => {
    reportHomeCardAction(track, { card: 'finishingTouches', action: 'opened', step });
    if (step === 'watchlist') go('/(app)/search');
    else if (step === 'progress' && show) openPanel(show.id, 'tv');
    else go(IMPORTS);
  }, [go, openPanel, show]);

  const closeTouches = useCallback(async () => {
    if (!userId) return;
    reportHomeCardAction(track, { card: 'finishingTouches', action: 'dismissed' });
    setTouches({ userId, value: await closeFinishingTouches(userId) });
  }, [userId]);

  const openWeek = useCallback((step: PremiumFirstWeekCardId) => {
    reportHomeCardAction(track, { card: 'premiumFirstWeek', action: 'opened', step });
    go(FIRST_WEEK_ROUTES[step]);
  }, [go]);

  const closeWeek = useCallback(async () => {
    if (!userId) return;
    reportHomeCardAction(track, { card: 'premiumFirstWeek', action: 'dismissed' });
    setWeek({ userId, value: await closePremiumFirstWeek(userId) });
  }, [userId]);

  const openStore = useCallback(async () => {
    if (!userId) return;
    try {
      await Linking.openURL(APP_STORE_REVIEW_URL);
    } catch {
      // The App Store did not open (no store on this device). Nothing is
      // recorded, so the card is still there to try again.
      return;
    }
    reportHomeCardAction(track, { card: 'ratePlot', action: 'opened' });
    setRate({ userId, value: await updateRatePlot(userId, noteRatePlotOpened) });
  }, [userId]);

  // The Undo after a star goes after a few seconds, as the undo toast does.
  useEffect(() => {
    if (!justRated) return undefined;
    const timer = setTimeout(() => setJustRated(null), UNDO_WINDOW_MS);
    return () => clearTimeout(timer);
  }, [justRated]);

  const rateTitle = useCallback(async (entry: RateEntry, value: number) => {
    if (rateBusy) return;
    const mediaType = entry.media_type === 'tv' ? 'tv' : 'movie';
    setRateBusy(true);
    setRateFailed(false);
    // Only the rating: the note and the watched date stay as they are.
    const ok = !!await history.updateEntry(entry.tmdb_id, { rating: value }, mediaType);
    setRateBusy(false);
    if (!ok) { setRateFailed(true); return; }
    setJustRated({ entry, value });
    void cancelRateReminder({ tmdbId: entry.tmdb_id, mediaType });
  }, [rateBusy, history]);

  const undoRating = useCallback(async () => {
    if (!justRated || rateBusy) return;
    const { entry } = justRated;
    setRateBusy(true);
    const ok = !!await history.updateEntry(entry.tmdb_id, { rating: null }, entry.media_type === 'tv' ? 'tv' : 'movie');
    setRateBusy(false);
    setJustRated(null);
    if (!ok) setRateFailed(true);
  }, [justRated, rateBusy, history]);

  const notNowRating = useCallback(async (entry: RateEntry) => {
    if (!userId) return;
    reportHomeCardAction(track, { card: 'rateTitle', action: 'dismissed' });
    setRateFailed(false);
    setRateDismissed({ userId, value: await dismissRatePrompt(userId, entry) });
    void cancelRateReminder({ tmdbId: entry.tmdb_id, mediaType: entry.media_type === 'tv' ? 'tv' : 'movie' });
  }, [userId]);

  const closeRate = useCallback(async () => {
    if (!userId) return;
    reportHomeCardAction(track, { card: 'ratePlot', action: 'dismissed' });
    setRate({ userId, value: await updateRatePlot(userId, dismissRatePlot) });
  }, [userId]);

  const dismissHint = useCallback((id: AppHintId) => {
    if (!userId) return;
    void updateAppHints(userId, state => dismissAppHint(state, id, { now: Date.now() })).catch(() => {});
  }, [userId]);

  // Counted once the action has worked: the screen opened, or the alerts save went through.
  // Putting a tip away or using it is today's tip: no other until tomorrow (core restDay).
  const hintUsed = useCallback((id: AppHintId) => {
    if (!userId) return;
    void updateAppHints(userId, state => markAppHintDone(state, id, { now: Date.now() })).catch(() => {});
    reportHintUsed(id, 'ios');
  }, [userId]);

  const openHint = useCallback(async (h: AppHint) => {
    switch (h.target) {
      case 'themes': go(THEMES); hintUsed(h.id); break;
      case 'search': go(SEARCH); hintUsed(h.id); break;
      case 'describe': if (describe) { describe(); hintUsed(h.id); } break;
      case 'import': go(IMPORTS); hintUsed(h.id); break;
      case 'title':
        if (h.subject) { openPanel(h.subject.tmdb_id, h.subject.media_type === 'tv' ? 'tv' : 'movie'); hintUsed(h.id); }
        break;
      // Search opens on Books, or on Games when the free plan keeps games and not books (as on web).
      case 'library': go(`${SEARCH}?kind=${canTrack(planAccess, 'book') ? 'book' : 'game'}`); hintUsed(h.id); break;
      case 'reminders': {
        if (hintBusy) return;
        setHintBusy(true);
        const ok = await turnOnAlerts().catch(() => false);
        setHintBusy(false);
        if (ok) hintUsed(h.id);
        break;
      }
      default: break;
    }
  }, [go, hintUsed, describe, openPanel, hintBusy, turnOnAlerts, planAccess]);

  let node: ReactNode = null;
  if (cardId === 'import' && job) {
    node = <ImportCard job={job} queued={job.id === imports.current?.id ? imports.queued : []} onOpen={openImport} onCancel={() => { void imports.cancel(job.id); }} onClose={state => { void closeImport(state); }} />;
  } else if (cardId === 'premiumFirstWeek') {
    node = (
      <ListCard
        title={PREMIUM_FIRST_WEEK.card.title}
        sub={PREMIUM_FIRST_WEEK.card.sub}
        onShown={weekShown}
        onClose={() => { void closeWeek(); }}
        rows={weekSteps.map(id => ({
          id,
          title: id === 'smartList' ? PREMIUM_FIRST_WEEK.steps.smartList.title : PREMIUM_FIRST_WEEK.card.steps[id].title,
          sub: PREMIUM_FIRST_WEEK.card.steps[id].sub,
          onPress: () => openWeek(id),
        }))}
      />
    );
  } else if (cardId === 'rateTitle' && (justRated || rateEntry)) {
    const entry = (justRated?.entry ?? rateEntry) as RateEntry;
    node = (
      <RateTitleCard
        entry={entry}
        rated={justRated?.value ?? null}
        busy={rateBusy}
        failed={rateFailed}
        onOpen={() => openPanel(entry.tmdb_id, entry.media_type === 'tv' ? 'tv' : 'movie')}
        onRate={value => { void rateTitle(entry, value); }}
        onUndo={() => { void undoRating(); }}
        onNotNow={() => { void notNowRating(entry); }}
      />
    );
  } else if (cardId === 'hint' && hint) {
    node = <HintCard hint={hint} busy={hintBusy} onAction={() => { void openHint(hint); }} onDismiss={() => dismissHint(hint.id)} />;
  } else if (cardId === 'finishingTouches' && touchesCard) {
    const T = FINISHING_TOUCHES;
    node = (
      <ListCard
        title={T.title}
        sub={T.card.left(touchesCard.steps.length)}
        onShown={touchesShown}
        onClose={() => { void closeTouches(); }}
        rows={touchesCard.steps.map(id => ({
          id,
          title: id === 'watchlist' ? T.card.steps.watchlist.title : id === 'progress' ? T.card.steps.progress.title(show?.title ?? '') : T.steps.import.title,
          sub: id === 'watchlist' ? T.card.steps.watchlist.sub : id === 'progress' ? T.card.steps.progress.sub : T.card.steps.import.sub,
          onPress: () => openTouch(id),
        }))}
      />
    );
  } else if (cardId === 'ratePlot') {
    node = <RateCard onShown={rateShown} onRate={() => { void openStore(); }} onClose={() => { void closeRate(); }} />;
  }

  return { ready, opensPage: !!card?.opensPage, node };
}

type Styles = ReturnType<typeof makeStyles>;

/** The X in a card's corner. A 44pt target around a 16pt glyph. */
function CloseButton({ onPress, styles, colors }: { onPress: () => void; styles: Styles; colors: Palette }) {
  return (
    <TouchableOpacity style={styles.close} onPress={onPress} accessibilityRole="button" accessibilityLabel={COMMON.dismiss} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
      <Icon name="close" size={16} color={colors.textSecondary} />
    </TouchableOpacity>
  );
}

/** A title, a line under it, and rows that each open something. */
function ListCard({ title, sub, rows, onShown, onClose }: {
  title: string; sub: string; onShown: () => void; onClose: () => void;
  rows: { id: string; title: string; sub: string; onPress: () => void }[];
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  useEffect(() => { onShown(); }, [onShown]);
  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <View style={styles.headText}>
          <Text style={styles.title} accessibilityRole="header">{title}</Text>
          <Text style={styles.sub}>{sub}</Text>
        </View>
        <CloseButton onPress={onClose} styles={styles} colors={colors} />
      </View>
      <View>
        {rows.map((row, i) => (
          <TouchableOpacity key={row.id} style={[styles.row, i > 0 && styles.rowEdge]} activeOpacity={0.75} onPress={row.onPress} accessibilityRole="button">
            <View style={styles.rowText}>
              <Text style={styles.rowTitle}>{row.title}</Text>
              <Text style={styles.rowSub}>{row.sub}</Text>
            </View>
            <Icon name="chevronRight" size={18} color={colors.textMuted} />
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );
}

/**
 * A tip: Apple glass with a pale tint, the hint's title and line, one compact
 * action (never wraps) and an X to put it away. Full width of Home's column.
 */
function HintCard({ hint, busy, onAction, onDismiss }: { hint: AppHint; busy: boolean; onAction: () => void; onDismiss: () => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const copy = APP_HINTS.hints[hint.id];
  const body = typeof copy.body === 'function' ? copy.body(hint.subject?.title ?? '') : copy.body;
  return (
    <GlassSurface tint={HINT_TINT} radius={20} style={styles.hint}>
      <View style={styles.head}>
        <View style={styles.headText}>
          <Text style={styles.hintTitle} accessibilityRole="header">{copy.title}</Text>
          <Text style={styles.hintBody}>{body}</Text>
        </View>
        <TouchableOpacity style={styles.close} onPress={onDismiss} accessibilityRole="button" accessibilityLabel={APP_HINTS.dismiss(copy.title)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
          <Icon name="close" size={16} color={colors.textSecondary} />
        </TouchableOpacity>
      </View>
      <Button variant="primary" size="sm" label={copy.action} busy={busy} onPress={onAction} />
    </GlassSurface>
  );
}

function ImportCard({ job, queued, onOpen, onCancel, onClose }: {
  job: Job; queued: { source: string }[];
  onOpen: (state: string, action: 'library' | 'review' | 'retry') => void;
  onCancel: () => void;
  onClose: (state: string) => void;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const view = importCardView(job, queued);
  const C = IMPORT_JOBS.topCard;
  const cta = view.action === 'library' ? C.libraryCta : view.action === 'review' ? IMPORT_JOBS.card.reviewCta : IMPORT_JOBS.card.retryCta;
  const { action } = view;
  return (
    <View style={styles.card} accessibilityLiveRegion="polite">
      <View style={styles.head}>
        <ImportSourceIcon id={job.source === 'trakt-export' ? 'trakt' : job.source} name={job.source} size={32} />
        <View style={styles.headText}>
          <Text style={styles.title} accessibilityRole="header">{view.title}</Text>
          {view.line ? <Text style={[styles.sub, styles.figures]}>{view.line}</Text> : null}
        </View>
        <CloseButton onPress={() => onClose(view.state)} styles={styles} colors={colors} />
      </View>
      {view.state === 'running' ? (
        view.progress ? (
          <View
            style={styles.bar}
            accessible
            accessibilityRole="progressbar"
            accessibilityLabel={IMPORT_JOBS.card.progressLabel}
            accessibilityValue={{ min: 0, max: view.progress.total, now: view.progress.done, text: C.progress(view.progress.done, view.progress.total) }}
          >
            <View style={[styles.barFill, { width: `${view.progress.fraction * 100}%` }]} />
          </View>
        ) : (
          // No count from the import yet: a spinner, never a made-up bar.
          <ActivityIndicator style={styles.spinner} color={colors.textSecondary} accessibilityLabel={C.working} />
        )
      ) : null}
      {view.note ? <Text style={styles.note}>{view.note}</Text> : null}
      <View style={styles.actions}>
        {action ? <Button variant={view.state === 'failed' ? 'secondary' : 'primary'} size="sm" label={cta} onPress={() => onOpen(view.state, action)} /> : null}
        {view.state === 'running' ? <TextLink quiet label={IMPORT_JOBS.card.cancel} onPress={onCancel} /> : null}
      </View>
    </View>
  );
}

function RateCard({ onShown, onRate, onClose }: { onShown: () => void; onRate: () => void; onClose: () => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  useEffect(() => { onShown(); }, [onShown]);
  return (
    <View style={styles.card}>
      <View style={styles.headText}>
        <Text style={styles.title} accessibilityRole="header">{RATE_PLOT.title}</Text>
        <Text style={styles.sub}>{RATE_PLOT.body}</Text>
      </View>
      <View style={styles.actions}>
        <Button variant="primary" size="sm" label={RATE_PLOT.cta} onPress={onRate} />
        <TextLink quiet label={RATE_PLOT.notNow} onPress={onClose} />
      </View>
    </View>
  );
}

/** "How was [title]?": the poster, the question, when, five stars, Not now. After a star, what was saved and Undo. */
function RateTitleCard({ entry, rated, busy, failed, onOpen, onRate, onUndo, onNotNow }: {
  entry: RateEntry; rated: number | null; busy: boolean; failed: boolean;
  onOpen: () => void; onRate: (value: number) => void; onUndo: () => void; onNotNow: () => void;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const art = useUserArtwork();
  const mediaType = entry.media_type === 'tv' ? 'tv' : 'movie';
  const title = entry.title ?? '';
  const img = posterUrl(art.path(mediaType, entry.tmdb_id, 'poster') || entry.poster_path, 'w154');
  const when = watchedAgoLabel(daysSinceWatched(entry) ?? 0);
  return (
    <View style={styles.card} accessibilityLiveRegion="polite">
      <View style={styles.head}>
        <TouchableOpacity style={styles.ratePoster} activeOpacity={0.85} onPress={onOpen} accessibilityRole="button" accessibilityLabel={title}>
          {img ? <Image source={{ uri: img }} style={StyleSheet.absoluteFill} resizeMode="cover" /> : null}
        </TouchableOpacity>
        <View style={styles.headText}>
          {rated != null ? (
            <Text style={styles.title} accessibilityRole="header">{RATE_PROMPT.cardRated(ratingToStars(rated), title)}</Text>
          ) : (
            <>
              <Text style={styles.title} accessibilityRole="header" numberOfLines={2}>{RATE_PROMPT.question(title)}</Text>
              <Text style={styles.sub}>{RATE_PROMPT.cardHint(when)}</Text>
            </>
          )}
        </View>
      </View>
      {rated == null ? (
        <Stars value={0} disabled={busy} label={RATE_PROMPT.question(title)} onPick={onRate} starWidth={48} size={34} />
      ) : null}
      {failed ? <Text style={styles.error} accessibilityRole="alert">{RATE_PROMPT.cardError}</Text> : null}
      <View style={styles.actions}>
        {rated != null
          ? <TextLink quiet label={UNDO.button} accessibilityLabel={RATE_PROMPT.cardUndoLabel(title)} onPress={onUndo} disabled={busy} />
          : <TextLink quiet label={RATE_PROMPT.dismiss} accessibilityLabel={RATE_PROMPT.dismissLabel(title)} onPress={onNotNow} disabled={busy} />}
      </View>
    </View>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  // The same card as "Get set up" below it: a hairline, the surface, no shadow.
  card: { gap: spacing.md, paddingVertical: spacing.lg, paddingHorizontal: spacing.lg, borderWidth: 1, borderColor: colors.border, borderRadius: 24, backgroundColor: colors.surface },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  headText: { flex: 1, minWidth: 0, gap: 4 },
  title: { fontFamily: fontFamily.displaySemi, fontSize: fontSize.lg, lineHeight: 22, letterSpacing: -0.2, color: colors.textPrimary },
  sub: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.sm, lineHeight: 18, color: colors.textSecondary },
  figures: { fontVariant: ['tabular-nums'] },
  note: { fontFamily: fontFamily.sans, fontSize: fontSize.sm, lineHeight: 18, color: colors.textMuted },
  close: { width: 28, height: 28, marginTop: -4, marginRight: -4, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 44, paddingVertical: spacing.md },
  rowEdge: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  rowText: { flex: 1, minWidth: 0, gap: 2 },
  rowTitle: { fontFamily: fontFamily.sansBold, fontSize: fontSize.md, lineHeight: 20, color: colors.textPrimary },
  rowSub: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.sm, lineHeight: 18, color: colors.textMuted },
  bar: { height: 6, borderRadius: radii.pill, backgroundColor: colors.surfaceSunken, overflow: 'hidden' },
  barFill: { height: '100%', borderRadius: radii.pill, backgroundColor: colors.accent },
  spinner: { alignSelf: 'flex-start' },
  actions: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg, flexWrap: 'wrap' },
  ratePoster: { width: 56, aspectRatio: 2 / 3, borderRadius: radii.sm, overflow: 'hidden', backgroundColor: colors.surfaceSunken },
  hint: { gap: spacing.md, paddingVertical: spacing.md + 2, paddingHorizontal: spacing.lg },
  hintTitle: { fontFamily: fontFamily.sansBold, fontSize: fontSize.md, lineHeight: 20, color: colors.textPrimary },
  hintBody: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.sm, lineHeight: 18, color: colors.textSecondary },
  error: { fontFamily: fontFamily.sans, fontSize: fontSize.sm, lineHeight: 18, color: colors.danger },
});
