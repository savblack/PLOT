// The hint on Home: the wiring behind AppHintCardView.jsx. Which hint shows is
// @plot/core/appHints.js, from what Home has already loaded (no reads of its
// own beyond the free plan the app already holds). Put away and done are
// remembered on this device only (appHintsKey), like Get set up.
import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  appHintsKey, countAppHintSession, dismissAppHint, importedBeforeSignal, markAppHintDone, parseAppHints, pickAppHint,
  reportHintUsed, serialiseAppHints,
} from '@plot/core/appHints.js';
import { finishingTouchesKey, parseFinishingTouches } from '@plot/core/finishingTouches.js';
import { isPremiumProfile } from '@plot/core/premium.js';
import { canTrack } from '@plot/core/freeType.js';
import { TRIAL_NOTICE_DISMISSED, trialNoticeCanDismiss, trialNoticeDismissKey, trialNoticeStage } from '@plot/core/trialStageB.js';
import { useFreePlan } from '@plot/core/useFreePlan.js';
import { useApp } from '../../hooks/useApp.js';
import { readStorage, writeStorage } from '../../utils/storage.js';
import AppHintCardView from './AppHintCardView.jsx';

// Once per tab: a new session for the first-session rule.
const SESSION_FLAG = 'plot.appHints.session';
function newTabSession() {
  try { return !window.sessionStorage.getItem(SESSION_FLAG); } catch { return false; }
}

/**
 * @param {{
 *   settled: boolean,
 *   titlesCount: number,
 *   mediaCount?: number,
 *   setupShowing: boolean,
 *   alerts: { on: boolean, loading: boolean, turnOn: () => Promise<boolean> },
 * }} props  settled: Home's lists and the alerts choice have loaded.
 *   mediaCount: books, games and anime saved, undefined until Home has read them.
 */
export default function AppHintCard({ settled, titlesCount, mediaCount, setupShowing, alerts }) {
  const { user, profile, watching, history, screenReadOnly, openSearch, openPanel, planAccess } = useApp();
  const navigate = useNavigate();
  const userId = user?.id ?? null;
  const isPremium = profile ? isPremiumProfile(profile) : null;
  // The same arguments as the app's own read (App.jsx), so this shares it.
  const { plan, pending } = useFreePlan({ userId, isPremium });
  const [state, setState] = useState(() => {
    const saved = parseAppHints(userId ? readStorage(appHintsKey(userId)) : null);
    return userId && newTabSession() ? countAppHintSession(saved) : saved;
  });
  useEffect(() => {
    if (!userId || !newTabSession()) return;
    try { window.sessionStorage.setItem(SESSION_FLAG, '1'); } catch { /* private mode: every load is a session */ }
    writeStorage(appHintsKey(userId), serialiseAppHints(state));
    // Once, when the tab's session starts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);
  const save = useCallback((next) => {
    setState(next);
    if (userId) writeStorage(appHintsKey(userId), serialiseAppHints(next));
  }, [userId]);
  const [busy, setBusy] = useState(false);
  const [now] = useState(() => Date.now());

  if (!settled || !userId || pending || isPremium == null) return null;

  // One note at a time: the 14-day note and the read-only line come first.
  const stage = trialNoticeStage(plan, { isPremium: isPremium === true, now });
  const trialNoteShowing = !!stage && !(trialNoticeCanDismiss(stage) && readStorage(trialNoticeDismissKey(userId, stage)) === TRIAL_NOTICE_DISMISSED);
  const touches = parseFinishingTouches(readStorage(finishingTouchesKey(userId)));
  const hint = pickAppHint({
    platform: 'web',
    now,
    isPremium,
    plan,
    titlesCount,
    history: history.entries,
    watchingCount: watching.items.length,
    alertsOn: alerts.loading ? undefined : alerts.on,
    mediaCount,
    access: planAccess,
    importedBefore: importedBeforeSignal({
      importDone: touches?.importDone === true || touches?.traktImportDone === true,
      titlesCount,
      historyCount: history.entries.length,
    }),
    setupShowing,
    readOnly: screenReadOnly,
    otherNotice: trialNoteShowing || screenReadOnly,
  }, state);
  if (!hint) return null;

  // Used or put away, it is today's tip: no other shows until tomorrow (core).
  const used = () => { save(markAppHintDone(state, hint.id, { now: Date.now() })); reportHintUsed(hint.id, 'web'); };
  const onAction = async () => {
    switch (hint.target) {
      case 'themes': navigate('/settings/themes'); used(); break;
      case 'search': openSearch(); used(); break;
      // Import events carry entry `import_page`; app_hint_used says it came from here.
      case 'import': navigate('/import'); used(); break;
      case 'title':
        if (hint.subject) { openPanel(hint.subject.tmdb_id, hint.subject.media_type, 'home_hint'); used(); }
        break;
      // The book-or-game hint opens Search on Books, or on Games when the free
      // plan keeps games and not books (searchKindFromParam reads the address).
      case 'library': navigate(`/search?kind=${canTrack(planAccess, 'book') ? 'book' : 'game'}`); used(); break;
      case 'reminders': {
        setBusy(true);
        const ok = await alerts.turnOn();
        setBusy(false);
        if (ok) used();
        break;
      }
      default: break;
    }
  };
  return <AppHintCardView hint={hint} busy={busy} onAction={onAction} onDismiss={() => save(dismissAppHint(state, hint.id, { now: Date.now() }))} />;
}
