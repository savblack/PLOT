/**
 * The analytics answer on this device: whether the person said yes or no, and
 * whether they still have to be asked.
 *
 * The rules are shared with the web app in @plot/core/analyticsConsent.js: a
 * device whose time zone is in the EU, the EEA, the UK or Switzerland sends
 * nothing until the person allows it; everyone else is on unless they turn it
 * off. Web keeps the answer in a cookie. Here it is one AsyncStorage key, so
 * it belongs to the device, survives sign-out, and is gone if the app is
 * deleted (when the question is asked again).
 *
 * lib/analytics.ts listens here and starts or stops PostHog. The first-open
 * sheet (components/AnalyticsConsentSheet.tsx) and the Settings switch both
 * write through setAnalyticsChoice().
 */
import { useEffect, useState } from 'react';
import { analyticsDecision, deviceTimeZone } from '@plot/core/analyticsConsent.js';
import { readStorage, writeStorage } from './storage';

const STORAGE_KEY = 'plot.analytics.choice';

export type AnalyticsChoice = 'allowed' | 'declined';
export type AnalyticsChoiceState = {
  /** The stored answer has been read. Until then nothing is decided. */
  loaded: boolean;
  /** Analytics may run. */
  enabled: boolean;
  /** Nobody has answered and this region needs a yes first. */
  needsPrompt: boolean;
};

let choice: AnalyticsChoice | null = null;
let loaded = false;
let loading: Promise<AnalyticsChoiceState> | null = null;
const listeners = new Set<(state: AnalyticsChoiceState) => void>();

export function analyticsChoiceState(): AnalyticsChoiceState {
  // Off until the stored answer is read, so nothing can start early.
  if (!loaded) return { loaded: false, enabled: false, needsPrompt: false };
  return { loaded: true, ...analyticsDecision({ choice, timeZone: deviceTimeZone() }) };
}

function notify() {
  const state = analyticsChoiceState();
  listeners.forEach((fn) => { try { fn(state); } catch { /* a listener must not block the answer */ } });
}

/** Read the stored answer once. Safe to call from anywhere, any number of times. */
export function loadAnalyticsChoice(): Promise<AnalyticsChoiceState> {
  loading ??= readStorage(STORAGE_KEY).then((stored) => {
    // An answer given while the read was in flight wins over what was stored.
    if (!loaded) {
      choice = stored === 'allowed' || stored === 'declined' ? stored : null;
      loaded = true;
      notify();
    }
    return analyticsChoiceState();
  });
  return loading;
}

/** Save the person's answer and tell lib/analytics.ts and any open screen. */
export async function setAnalyticsChoice(next: AnalyticsChoice): Promise<void> {
  choice = next;
  loaded = true;
  notify();
  await writeStorage(STORAGE_KEY, next);
}

export function onAnalyticsChoice(fn: (state: AnalyticsChoiceState) => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

/** The current answer, kept up to date, for the sheet and the Settings switch. */
export function useAnalyticsChoice(): AnalyticsChoiceState {
  const [state, setState] = useState(analyticsChoiceState);
  useEffect(() => {
    const off = onAnalyticsChoice(setState);
    void loadAnalyticsChoice().then(setState);
    return off;
  }, []);
  return state;
}
