import { readListItems } from './listReads.js';
import { on, emit, LISTS_CHANGED_EVENT } from './events.js';
import { useState, useEffect, useCallback } from 'react';
import { supabase } from './supabase.js';
import { genreIdsFromItem, mediaIdentityRow, tmdbIdFromItem } from './media.js';
import { getConfig } from './config.js';
import { reportActionFailure, reportLoadFailure, FAILED_ACTIONS, FAILED_LOADS } from './actionFailures.js';
import { registerUndo, restoreRow, UNDO_ACTIONS } from './undo.js';
import { createCustomListRecord, createdListRevert, deleteCustomListRecord, CUSTOM_LIST_LIMIT_CODE, SMART_LIST_PREMIUM_CODE } from './customListCreation.js';
import { LIST_VISIBILITIES, listVisibility, findDuplicateCustomList } from './customLists.js';
import { curatedListRows } from './curatedLists.js';
import { isSmartList } from './smartLists.js';

/**
 * @typedef {Object} CreateListOptions
 * @property {import('./undo.js').UndoOption} [undo] offer "List created · Undo"
 *   (`true`), or add it to a batch the caller offers once its own steps are done.
 *   Undo deletes the new list.
 * @property {() => void} [onUndone] after an undo has deleted the list, e.g. to
 *   leave the new list's page.
 */

/**
 * User-created custom lists.
 *
 * Smart lists (rows with `rules`, Premium) come back apart, as `smartLists`:
 * they hold no titles, so every picker that adds a title reads `lists` and
 * never offers one. `ownedCount` counts both, as the database's cap does.
 * Rules are stored as given: callers clean them with smartLists.js
 * normalizeSmartListRules, which stays out of this hook so the app shell does
 * not load the smart list (and Just Decide) code on every page.
 *
 * @param {string|null|undefined} userId
 * @returns {{
 *   lists: any[];
 *   smartLists: any[];
 *   ownedCount: number;
 *   loading: boolean;
 *   createList: (name: string, opts?: CreateListOptions) => Promise<any>;
 *   createSmartList: (name: string, rules: import('./smartLists.js').SmartListRules, opts?: CreateListOptions) => Promise<any>;
 *   updateSmartList: (listId: string, rules: import('./smartLists.js').SmartListRules) => Promise<any>;
 *   setSmartListDigest: (listId: string, enabled: boolean) => Promise<boolean>;
 *   copyCuratedList: (curated: import('./curatedLists.js').CuratedList, opts?: CreateListOptions) => Promise<{ list: any, existing: boolean } | null>;
 *   deleteList: (listId: string) => Promise<any>;
 *   renameList: (listId: string, name: string) => Promise<any>;
 *   setListVisibility: (listId: string, visibility: import('./customLists.js').ListVisibility) => Promise<any>;
 *   addItem: (listId: string, item: any) => Promise<any>;
 *   removeItem: (listId: string, tmdbId: number, opts?: { undo?: import('./undo.js').UndoOption }) => Promise<any>;
 *   isInList: (listId: string, tmdbId: number) => boolean;
 *   refresh: () => Promise<void>;
 * }}
 */
export function useCustomLists(userId) {
  const [lists,   setLists]   = useState([]);
  const [smartLists, setSmartLists] = useState([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!userId) { setLoading(false); return; }
    try {
      const data = [];
      const smart = [];
      for (let offset = 0; ; offset += 1000) {
        const { data: page, error } = await supabase.from('user_custom_lists').select('*')
          .eq('user_id',userId).order('id').range(offset,offset + 999);
        if (error) throw error;
        for (const list of page || []) {
          // A smart list is filled when it opens; it has no rows to read.
          if (list.rules != null) { smart.push(list); continue; }
          data.push({ ...list, items: await readListItems({ userId, listId: list.id, custom: true }) });
        }
        if (!page || page.length < 1000) break;
      }
      data.sort((a,b) => String(a.created_at || '').localeCompare(String(b.created_at || '')));
      setLists(data);
      smart.sort((a,b) => String(a.created_at || '').localeCompare(String(b.created_at || '')));
      setSmartLists(smart);
    } catch (error) {
      // Retain the last complete collection on a failed page.
      reportLoadFailure(FAILED_LOADS.CUSTOM_LISTS, error);
    }
    setLoading(false);
  }, [userId]);

  // eslint-disable-next-line react-hooks/set-state-in-effect -- loading is delegated to the stable loader callback
  useEffect(() => { load(); }, [load]);
  useEffect(() => on(LISTS_CHANGED_EVENT, load), [load]);

  // Undo for a list this hook just created: delete it, drop it here, and let
  // every other instance reload.
  const offerCreatedUndo = useCallback((list, { smart = false, undo, onUndone } = {}) => {
    registerUndo(undo, {
      action: smart ? UNDO_ACTIONS.SMART_LIST_CREATE : UNDO_ACTIONS.LIST_CREATE,
      title: list.name,
      meta: { listName: list.name },
      revert: createdListRevert({
        client: supabase, userId, listId: list.id,
        onReverted: () => {
          setLists(prev => prev.filter(l => l.id !== list.id));
          setSmartLists(prev => prev.filter(l => l.id !== list.id));
          emit(LISTS_CHANGED_EVENT);
          onUndone?.();
        },
      }),
    });
  }, [userId]);

  const createList = useCallback(async (name, opts) => {
    if (!userId || !name?.trim()) return null;
    let data;
    try {
      data = await createCustomListRecord(supabase, userId, name);
    } catch (error) {
      // The Free cap is a gate, not a failure: premium_gate_hit covers it.
      if (error.code === CUSTOM_LIST_LIMIT_CODE) throw error;
      console.error('Failed to create custom list', error);
      reportActionFailure(FAILED_ACTIONS.CUSTOM_LIST_CREATE, error);
      return null;
    }
    if (data) {
      setLists(prev => [...prev, { ...data, items: [] }]);
      getConfig().onCustomListChange?.({ list_id: data.id, action: 'created' });
      offerCreatedUndo(data, { undo: opts?.undo, onUndone: opts?.onUndone });
    }
    return data;
  }, [userId, offerCreatedUndo]);

  /**
   * Save a list Plot curated as the viewer's own: a new custom list named for
   * it, filled in one write. A list the viewer already has under that name
   * gets the missing titles instead of a second copy. Throws the Free cap's
   * error (createList) so the caller can open the upgrade sheet.
   */
  const copyCuratedList = useCallback(async (curated, opts) => {
    if (!userId) return null;
    const existing = findDuplicateCustomList(lists, curated.title);
    const list = existing || await createList(curated.title, opts);
    if (!list) return null;
    const rows = curatedListRows(curated, list.id, userId);
    const { data, error } = await supabase.from('user_custom_list_items')
      .upsert(rows, { onConflict: 'list_id,tmdb_id', ignoreDuplicates: !!existing }).select();
    if (error) {
      console.error('Failed to save curated list', error);
      reportActionFailure(FAILED_ACTIONS.LIST_ITEM_ADD, error, { list_id: list.id, curated_list: curated.id });
      // A half-filled copy is worse than none: take back the list we just made.
      if (!existing) await deleteCustomListRecord(supabase, userId, list.id).catch(() => {});
      emit(LISTS_CHANGED_EVENT);
      return null;
    }
    setLists(prev => prev.map(l => {
      if (l.id !== list.id) return l;
      const kept = (l.items || []).filter(i => !data.some(d => d.tmdb_id === i.tmdb_id));
      return { ...l, items: [...data, ...kept] };
    }));
    getConfig().onCustomListItemChange?.({ list_id: list.id, action: 'added', count: data.length });
    return { list, existing: !!existing };
  }, [userId, lists, createList]);

  const createSmartList = useCallback(async (name, rules, opts) => {
    if (!userId || !name?.trim() || !rules) return null;
    let data;
    try {
      data = await createCustomListRecord(supabase, userId, name, { rules });
    } catch (error) {
      // Gates, not failures: premium_gate_hit covers them.
      if (error.code === CUSTOM_LIST_LIMIT_CODE || error.code === SMART_LIST_PREMIUM_CODE) throw error;
      console.error('Failed to create smart list', error);
      reportActionFailure(FAILED_ACTIONS.CUSTOM_LIST_CREATE, error);
      return null;
    }
    if (data) {
      setSmartLists(prev => [...prev, { ...data, role: 'owner', people: [] }]);
      // Shapes of the rules only, never the genre ids themselves.
      getConfig().onCustomListChange?.({ list_id: data.id, action: 'created', smart: {
        smart: true, source: rules.source, media_type: rules.mediaType,
        genre_count: rules.genreIds?.length ?? 0, only_services: !!rules.onlyServices,
      } });
      offerCreatedUndo(data, { smart: true, undo: opts?.undo, onUndone: opts?.onUndone });
    }
    return data;
  }, [userId, offerCreatedUndo]);

  const updateSmartList = useCallback(async (listId, rules) => {
    if (!userId || !rules) return null;
    const { data, error } = await supabase
      .from('user_custom_lists')
      .update({ rules })
      .eq('id', listId)
      .eq('user_id', userId)
      .select()
      .single();
    if (error) {
      if (error.message === SMART_LIST_PREMIUM_CODE) throw Object.assign(new Error(SMART_LIST_PREMIUM_CODE), { code: SMART_LIST_PREMIUM_CODE });
      console.error('Failed to update smart list', error);
      reportActionFailure(FAILED_ACTIONS.SMART_LIST_UPDATE, error, { list_id: listId });
      return null;
    }
    if (data) setSmartLists(prev => prev.map(l => l.id === listId ? { ...l, rules: data.rules } : l));
    return data;
  }, [userId]);

  /** Whether a smart list is in the weekly roll-up (smart-list-digest). */
  const setSmartListDigest = useCallback(async (listId, enabled) => {
    if (!userId) return false;
    const { error } = await supabase
      .from('user_custom_lists')
      .update({ digest_enabled: !!enabled })
      .eq('id', listId)
      .eq('user_id', userId);
    if (error) {
      console.error('Failed to update smart list roll-up', error);
      reportActionFailure(FAILED_ACTIONS.SMART_LIST_UPDATE, error, { list_id: listId });
      return false;
    }
    setSmartLists(prev => prev.map(l => l.id === listId ? { ...l, digest_enabled: !!enabled } : l));
    return true;
  }, [userId]);

  const deleteList = useCallback(async (listId) => {
    if (!userId) return false;
    let error = null;
    try { await deleteCustomListRecord(supabase, userId, listId); } catch (failure) { error = failure; }
    if (error) {
      console.error('Failed to delete custom list', error);
      reportActionFailure(FAILED_ACTIONS.CUSTOM_LIST_DELETE, error, { list_id: listId });
      return false;
    }
    setLists(prev => prev.filter(l => l.id !== listId));
    setSmartLists(prev => prev.filter(l => l.id !== listId));
    getConfig().onCustomListChange?.({ list_id: listId, action: 'deleted' });
    return true;
  }, [userId]);

  const renameList = useCallback(async (listId, name) => {
    if (!userId || !name?.trim()) return null;
    const { data, error } = await supabase
      .from('user_custom_lists')
      .update({ name: name.trim() })
      .eq('id', listId)
      .eq('user_id', userId)
      .select()
      .single();
    if (error) {
      console.error('Failed to rename custom list', error);
      reportActionFailure(FAILED_ACTIONS.CUSTOM_LIST_RENAME, error, { list_id: listId });
      return null;
    }
    if (data) {
      setLists(prev => prev.map(l => l.id === listId ? { ...l, name: data.name } : l));
      setSmartLists(prev => prev.map(l => l.id === listId ? { ...l, name: data.name } : l));
    }
    return data;
  }, [userId]);

  /** @param {string} listId @param {import('./customLists.js').ListVisibility} visibility */
  const setListVisibility = useCallback(async (listId, visibility) => {
    if (!userId || !LIST_VISIBILITIES.includes(visibility)) return null;
    const { data, error } = await supabase
      .from('user_custom_lists')
      .update({ visibility })
      .eq('id', listId)
      .eq('user_id', userId)
      .select()
      .single();
    if (error) {
      console.error('Failed to update custom list visibility', error);
      reportActionFailure(FAILED_ACTIONS.CUSTOM_LIST_VISIBILITY, error, { list_id: listId });
      return null;
    }
    if (data) {
      // The DB trigger keeps is_public in step; take both back from the row.
      setLists(prev => prev.map(l => l.id === listId ? { ...l, visibility: data.visibility, is_public: data.is_public } : l));
      getConfig().onCustomListVisibility?.({ list_id: listId, visibility: listVisibility(data), is_public: !!data.is_public });
    }
    return data;
  }, [userId]);

  const addItem = useCallback(async (listId, item) => {
    if (!userId) return null;
    // A smart list stores rules, not titles. The insert is refused with
    // smart_list_has_no_items, so do not send it.
    if (smartLists.some(l => l.id === listId) || isSmartList(lists.find(l => l.id === listId))) return null;
    const tmdbId = tmdbIdFromItem(item);
    if (!tmdbId) return null;
    const row = mediaIdentityRow(item);
    if (!row) return null;

    const { data, error } = await supabase
      .from('user_custom_list_items')
      .upsert({
        list_id:     listId,
        user_id:     userId,
        ...row,
        genre_ids:   genreIdsFromItem(item),
      }, { onConflict: 'list_id,tmdb_id' })
      .select()
      .single();
    if (error) {
      if (error.message === 'smart_list_has_no_items') return null;
      console.error('Failed to add custom list item', error);
      reportActionFailure(FAILED_ACTIONS.LIST_ITEM_ADD, error, {
        list_id: listId, tmdb_id: tmdbId, media_type: row.media_type,
      });
      return null;
    }
    if (data) {
      setLists(prev => prev.map(l =>
        l.id === listId
          ? { ...l, items: [data, ...(l.items || []).filter(i => i.tmdb_id !== tmdbId)] }
          : l
      ));
      getConfig().onCustomListItemChange?.({
        list_id: listId, tmdb_id: tmdbId, media_type: row.media_type, action: 'added',
      });
    }
    return data ?? null;
  }, [userId, lists, smartLists]);

  // opts.undo: see useWatchlist.removeFromList.
  const removeItem = useCallback(async (listId, tmdbId, opts) => {
    if (!userId) return false;
    const { error } = await supabase.from('user_custom_list_items')
      .delete()
      .eq('list_id', listId)
      .eq('user_id', userId)
      .eq('tmdb_id', Number(tmdbId));
    if (error) {
      console.error('Failed to remove custom list item', error);
      reportActionFailure(FAILED_ACTIONS.LIST_ITEM_REMOVE, error, {
        list_id: listId, tmdb_id: Number(tmdbId),
        media_type: lists.find(l => l.id === listId)?.items?.find(i => i.tmdb_id === Number(tmdbId))?.media_type,
      });
      return false;
    }
    const removed = lists.find(l => l.id === listId)?.items?.find(i => i.tmdb_id === Number(tmdbId));
    setLists(prev => prev.map(l =>
      l.id === listId
        ? { ...l, items: (l.items || []).filter(i => i.tmdb_id !== Number(tmdbId)) }
        : l
    ));
    getConfig().onCustomListItemChange?.({
      list_id: listId, tmdb_id: Number(tmdbId), media_type: removed?.media_type, action: 'removed',
    });
    if (removed) {
      registerUndo(opts?.undo, {
        action: UNDO_ACTIONS.LIST_ITEM_REMOVE,
        title: removed.title,
        meta: { listName: lists.find(l => l.id === listId)?.name },
        revert: async () => {
          await restoreRow('user_custom_list_items', { ...removed, list_id: listId, user_id: userId });
          emit(LISTS_CHANGED_EVENT);
        },
      });
    }
    return true;
  }, [userId, lists]);

  const isInList = useCallback((listId, tmdbId) => {
    const list = lists.find(l => l.id === listId);
    return list?.items?.some(i => i.tmdb_id === Number(tmdbId)) ?? false;
  }, [lists]);

  const ownedCount = lists.length + smartLists.length;

  return { lists, smartLists, ownedCount, loading, createList, createSmartList, copyCuratedList, updateSmartList, setSmartListDigest, deleteList, renameList, setListVisibility, addItem, removeItem, isInList, refresh: load };
}
