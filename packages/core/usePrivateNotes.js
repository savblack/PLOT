import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from './supabase.js';
import { loadPrivateNotes, privateNoteKey, savePrivateNote } from './privateNotes.js';
import { PRIVATE_NOTES } from './copy/privateNotes.js';
import { getConfig } from './config.js';
import { FAILED_ACTIONS, reportActionFailure } from './actionFailures.js';

/**
 * The private_note_saved payload: what happened and how long the note is
 * (review_written's buckets), never its words.
 * @param {{ id: number, type: string, text?: string|null }} input
 */
export function privateNoteEventPayload({ id, type, text }) {
  const note = typeof text === 'string' ? text.trim() : '';
  if (!note) return { tmdb_id: Number(id), media_type: type, action: 'deleted' };
  return { tmdb_id: Number(id), media_type: type, action: 'saved', length: note.length < 80 ? 'short' : note.length < 400 ? 'medium' : 'long' };
}

/** @param {string|null|undefined} userId */
export function usePrivateNotes(userId) {
  const [state, setState] = useState({ owner: null, rows: {}, loading: true, error: '' });
  const generation = useRef(0);
  const reload = useCallback(async () => {
    const request = ++generation.current;
    setState({ owner: userId, rows: {}, loading: !!userId, error: '' });
    if (!userId) return false;
    try {
      const rows = await loadPrivateNotes(supabase, userId);
      if (request !== generation.current) return false;
      setState({ owner: userId, rows, loading: false, error: '' });
      return true;
    } catch {
      if (request === generation.current) setState({ owner: userId, rows: {}, loading: false, error: PRIVATE_NOTES.loadError });
      return false;
    }
  }, [userId]);
  useEffect(() => {
    const counter = generation;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reset account-scoped state before the asynchronous fetch, like other core data hooks
    reload();
    return () => { counter.current++; };
  }, [reload]);
  const save = useCallback(async (input) => {
    if (!userId) throw new Error(PRIVATE_NOTES.saveError);
    const request = generation.current;
    let row;
    try {
      row = await savePrivateNote(supabase, { ...input, userId });
    } catch (e) {
      // A note another device changed first is a conflict the editor handles,
      // not a failed save. A note refused before it was sent has no database error.
      if (!e?.conflict) {
        reportActionFailure(FAILED_ACTIONS.PRIVATE_NOTE_SAVE, e?.cause ?? null, {
          tmdb_id: Number(input.id), media_type: input.type, ...(e?.cause ? {} : { kind: 'client_state' }),
        });
      }
      throw e;
    }
    try { getConfig().onPrivateNote?.(privateNoteEventPayload(input)); } catch { /* analytics is best-effort */ }
    if (request === generation.current) setState(prev => ({ ...prev, rows: { ...prev.rows, [privateNoteKey(input.id, input.type)]: row } }));
    return row;
  }, [userId]);
  const owned = state.owner === userId;
  return { rows: owned ? state.rows : {}, loading: !owned || state.loading, error: owned ? state.error : '', reload, save };
}
