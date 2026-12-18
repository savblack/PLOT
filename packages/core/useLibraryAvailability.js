// "Only on my services" on the one-page Library (Figma "Proposal / Library +
// Profile · Option 1"). Where a title streams is not stored with it:
// list_items.provider_ids is a snapshot from save time and often empty
// (see tonightPicker.js), and shows in progress carry none. So this looks each
// title up live, through the same cached details call the picker uses.
//
// One lookup per title, so it is rationed: turning the switch on looks up
// LIBRARY_AVAILABILITY_BATCH titles, in the order the page shows them, and the
// page offers "Check more" for the next batch. A title looked up once is not
// looked up again this session.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { loadPickProviders } from './tonightPicker.js';

/** Titles looked up per press. */
export const LIBRARY_AVAILABILITY_BATCH = 40;
const AT_ONCE = 4;

/**
 * Is this title streaming on one of the person's services in their region?
 * False when it cannot be read: an unknown title is not shown as available.
 * @param {{ tmdbId: number, mediaType: 'movie' | 'tv' }} item
 * @param {{ region: string, providerIds: number[], load?: typeof loadPickProviders }} ctx
 * @returns {Promise<boolean>}
 */
export async function isOnMyServices(item, { region, providerIds, load = loadPickProviders }) {
  if (!providerIds.length) return false;
  const providers = await Promise.resolve(load({ id: item.tmdbId, media_type: item.mediaType }, { region, providerIds })).catch(() => null);
  return !!providers?.some(p => providerIds.includes(p.id));
}

/**
 * The next titles to look up: those with no answer yet, up to what is left of
 * the allowance.
 * @template {{ key: string }} T
 * @param {T[]} items @param {Map<string, boolean>} known @param {number} allowance @param {number} spent
 * @returns {T[]}
 */
export function nextToCheck(items, known, allowance, spent) {
  return items.filter(item => !known.has(item.key)).slice(0, Math.max(0, allowance - spent));
}

/**
 * @param {{
 *   enabled: boolean,
 *   items: Array<{ key: string, tmdbId: number, mediaType: 'movie' | 'tv' }>,
 *   region: string,
 *   providerIds: number[],
 *   load?: typeof loadPickProviders,
 * }} input  `items` from libraryServiceCandidates.
 * @returns {{ available: Set<string>, checked: number, total: number, checking: boolean, hasMore: boolean, more: () => void }}
 */
export function useLibraryAvailability({ enabled, items, region, providerIds, load }) {
  // Answers are for one region and one set of services.
  const scope = `${region}|${[...providerIds].sort((a, b) => a - b).join(',')}`;
  const [state, setState] = useState(/** @type {{ scope: string, known: Map<string, boolean> }} */ ({ scope, known: new Map() }));
  const known = useMemo(() => (state.scope === scope ? state.known : new Map()), [state, scope]);
  const [allowance, setAllowance] = useState(0);
  const spent = useRef(0);
  const [running, setRunning] = useState(false);
  const runningRef = useRef(false);
  const live = useRef(true);
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);

  // Each time the switch goes on, one batch is allowed.
  const wasEnabled = useRef(false);
  useEffect(() => {
    if (enabled && !wasEnabled.current) setAllowance(spent.current + LIBRARY_AVAILABILITY_BATCH);
    wasEnabled.current = enabled;
  }, [enabled]);

  useEffect(() => {
    if (!enabled || runningRef.current) return;
    const batch = nextToCheck(items, known, allowance, spent.current);
    if (!batch.length) return;
    runningRef.current = true;
    setRunning(true);
    spent.current += batch.length;
    (async () => {
      for (let i = 0; i < batch.length; i += AT_ONCE) {
        const group = batch.slice(i, i + AT_ONCE);
        const answers = await Promise.all(group.map(item => isOnMyServices(item, { region, providerIds, load })));
        if (!live.current) return;
        setState(prev => {
          const next = new Map(prev.scope === scope ? prev.known : []);
          group.forEach((item, n) => next.set(item.key, answers[n]));
          return { scope, known: next };
        });
      }
    })().finally(() => {
      runningRef.current = false;
      if (live.current) setRunning(false);
    });
    // providerIds is captured through scope; load is a stable module function.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, items, known, allowance, scope, running]);

  const more = useCallback(() => setAllowance(spent.current + LIBRARY_AVAILABILITY_BATCH), []);
  const available = useMemo(() => new Set(items.filter(item => known.get(item.key)).map(item => item.key)), [items, known]);
  const checked = useMemo(() => items.filter(item => known.has(item.key)).length, [items, known]);
  return {
    available,
    checked,
    total: items.length,
    checking: enabled && running,
    hasMore: enabled && !running && checked < items.length,
    more,
  };
}
