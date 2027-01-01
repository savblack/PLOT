import { readListItems } from './listReads.js';
import { on, emit, LISTS_CHANGED_EVENT } from './events.js';
import { useState, useEffect, useCallback, useRef } from 'react';
import { readSnapshot, writeSnapshot } from './deviceSnapshot.js';
import { supabase } from './supabase.js';
import { genreIdsFromItem, mediaIdentityRow, tmdbIdFromItem } from './media.js';
import { getConfig } from './config.js';
import { reportActionFailure, reportLoadFailure, FAILED_ACTIONS, FAILED_LOADS } from './actionFailures.js';
import { registerUndo, removalConfirmed, restoreRow, UNDO_ACTIONS } from './undo.js';
import { createCustomListRecord, createdListRevert, deleteCustomListRecord, isListCreationRefusal, isListRenameRefusal, sharedListCreationRefusal, SMART_LIST_PREMIUM_CODE } from './customListCreation.js';
import { LIST_VISIBILITIES, listVisibility, findDuplicateCustomList, listHasTitle, listTitleRow, listItemsWithout, listHoldsOtherTitle } from './customLists.js';
import { matchesTitle } from './userMedia.js';
import { curatedListRows } from './curatedLists.js';
import { isSmartList } from './smartLists.js';

/**
 * @typedef {Object} CreateListOptions
 * @property {import('./undo.js').UndoOption} [undo] offer "List created · Undo"
 *   (`true`), or add it to a batch the caller offers once its own steps are done.
 *   Undo deletes the new list. Shared lists never offer it (customListCreation.js).
 * @property {() => void} [onUndone] after an undo has deleted the list, e.g. to
 *   leave the new list's page.
 */

/**
 * User-created custom lists, plus (with includeShared) the shared lists the
 * user is a member of. Shared lists come from Watch together
 * (supabase/migrations/20260927120000_watch_together_shared_lists.sql): each
 * list gains `role` ('owner' | 'member') and `people` (owner and members),
 * and members edit through RPCs because items stay owned by the list owner.
 *
 * Smart lists (rows with `rules`, Premium) come back apart, as `smartLists`:
 * they hold no titles, so every picker that adds a title reads `lists` and
 * never offers one. `ownedCount` counts both, as the database's cap does.
 * Rules are stored as given: callers clean them with smartLists.js
 * normalizeSmartListRules, which stays out of this hook so the app shell does
 * not load the smart list (and Just Decide) code on every page.
 *
 * @param {string|null|undefined} userId
 * @param {{ includeShared?: boolean }} [options]  Off until the shared lists
 *   migration is live; the web app passes its launch flag.
 * A TMDB number names a movie and an unrelated show, so `isInList` and
 * `removeItem` take the title they mean ({ media_type, title | name } or a
 * media type) as `ref` / `opts.mediaType` + `opts.title`, as the watchlist
 * does (userMedia.js). Left off they match on the number alone. The table is
 * keyed on (list_id, media_type, tmdb_id), so a list can hold a movie and a show
 * that share a number. Only a second copy of the SAME title is refused
 * (`addItem` returns null with `action_failed`).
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
 *   removeItem: (listId: string, tmdbId: number, opts?: { undo?: import('./undo.js').UndoOption, mediaType?: string | null, title?: string | null }) => Promise<any>;
 *   isInList: (listId: string, tmdbId: number, ref?: import('./userMedia.js').TitleRef) => boolean;
 *   createSharedList: (name: string, memberIds: string[], seedPartnerId?: string | null) => Promise<string | null>;
 *   addMember: (listId: string, memberId: string) => Promise<boolean>;
 *   leaveList: (listId: string) => Promise<boolean>;
 *   refresh: () => Promise<void>;
 * }}
 */
/** How many lists have their titles read at once. */
const LIST_READS_AT_ONCE = 8;

export function useCustomLists(userId, { includeShared = false } = {}) {
  // With and without shared lists are different collections, so they keep
  // separate copies on the device (deviceSnapshot.js).
  const snapshotName = includeShared ? 'customLists+shared' : 'customLists';
  // The first render draws from that copy when there is one. The load below
  // still runs at once and replaces it; `loading` is only true without one.
  const [lists,   setLists]   = useState(() => readSnapshot(userId, snapshotName)?.lists ?? []);
  const [smartLists, setSmartLists] = useState(() => readSnapshot(userId, snapshotName)?.smartLists ?? []);
  const [loading, setLoading] = useState(() => !readSnapshot(userId, snapshotName));
  // The account whose rows came from the server, and the one whose device
  // copy the state above started from.
  const loadedFor = useRef(null);
  const shownFor = useRef(readSnapshot(userId, snapshotName) ? userId : null);

  const load = useCallback(async () => {
    if (!userId) { setLoading(false); return; }
    if (loadedFor.current !== userId && shownFor.current !== userId) {
      // The account arrived after the first render (the iPhone app learns it
      // a moment later): put its device copy on screen now.
      const copy = readSnapshot(userId, snapshotName);
      if (copy) { setLists(copy.lists ?? []); setSmartLists(copy.smartLists ?? []); setLoading(false); }
      shownFor.current = userId;
    }
    try {
      const data = [];
      const smart = [];
      for (let offset = 0; ; offset += 1000) {
        const { data: page, error } = await supabase.from('user_custom_lists').select('*')
          .eq('user_id',userId).order('id').range(offset,offset + 999);
        if (error) throw error;
        // A smart list is filled when it opens; it has no rows to read.
        const plain = (page || []).filter(list => list.rules == null);
        smart.push(...(page || []).filter(list => list.rules != null));
        // Each list's titles used to be read one list after another, a round
        // trip apiece: ten lists, ten waits in a row. They are independent
        // reads, so a handful go out together.
        for (let i = 0; i < plain.length; i += LIST_READS_AT_ONCE) {
          data.push(...await Promise.all(plain.slice(i, i + LIST_READS_AT_ONCE).map(async list => (
            { ...list, items: await readListItems({ userId, listId: list.id, custom: true }) }
          ))));
        }
        if (!page || page.length < 1000) break;
      }
      data.sort((a,b) => String(a.created_at || '').localeCompare(String(b.created_at || '')));
      // Your own lists are tagged as owned; shared lists you're a member of
      // (Watch together) are added when the caller asks for them.
      let all = data.map(l => ({ ...l, role: 'owner', people: [] }));
      if (includeShared) all = await withSharedLists(userId, all);
      setLists(all);
      smart.sort((a,b) => String(a.created_at || '').localeCompare(String(b.created_at || '')));
      setSmartLists(smart.map(l => ({ ...l, role: 'owner', people: [] })));
      loadedFor.current = userId;
    } catch (error) {
      // Retain the last complete collection on a failed page.
      reportLoadFailure(FAILED_LOADS.CUSTOM_LISTS, error);
    }
    setLoading(false);
  }, [userId, includeShared, snapshotName]);

  // eslint-disable-next-line react-hooks/set-state-in-effect -- loading is delegated to the stable loader callback
  useEffect(() => { load(); }, [load]);
  useEffect(() => on(LISTS_CHANGED_EVENT, load), [load]);

  // Keep the device copy in step with the server's rows and every change
  // since, once this account's rows have actually been read.
  useEffect(() => {
    if (userId && loadedFor.current === userId) writeSnapshot(userId, snapshotName, { lists, smartLists });
  }, [userId, snapshotName, lists, smartLists]);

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
      // The 1,000-list ceiling and a refused name are refusals with their own
      // message (customListCreationError), so the caller shows it instead of a retry.
      if (isListCreationRefusal(error)) throw error;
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
      .upsert(rows, { onConflict: 'list_id,media_type,tmdb_id', ignoreDuplicates: !!existing }).select();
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
      const kept = (l.items || []).filter(i => !data.some(d => matchesTitle(i, d.tmdb_id, d)));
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
      // Gates, not failures: premium_gate_hit covers them. The 1,000-list
      // ceiling and a refused name are refusals with their own message
      // (customListCreationError).
      if (isListCreationRefusal(error, { smart: true })) throw error;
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

  const isShared = useCallback((listId) => {
    const list = lists.find(l => l.id === listId);
    return !!list && (list.role === 'member' || list.people?.length > 0);
  }, [lists]);

  const renameList = useCallback(async (listId, name) => {
    if (!userId || !name?.trim()) return null;
    if (isShared(listId)) {
      const { error } = await supabase.rpc('rename_shared_list', { p_list: listId, p_name: name.trim() });
      if (error) {
        // A refused name has its own message (customListRenameError), not a retry.
        if (isListRenameRefusal(error)) throw error;
        console.error('Failed to rename shared list', error);
        return null;
      }
      setLists(prev => prev.map(l => l.id === listId ? { ...l, name: name.trim() } : l));
      return { id: listId, name: name.trim() };
    }
    const { data, error } = await supabase
      .from('user_custom_lists')
      .update({ name: name.trim() })
      .eq('id', listId)
      .eq('user_id', userId)
      .select()
      .single();
    if (error) {
      // A name the screening trigger refused is not a fault: the caller shows
      // its message (customListRenameError) and it is not action_failed.
      if (isListRenameRefusal(error)) throw error;
      console.error('Failed to rename custom list', error);
      reportActionFailure(FAILED_ACTIONS.CUSTOM_LIST_RENAME, error, { list_id: listId });
      return null;
    }
    if (data) {
      setLists(prev => prev.map(l => l.id === listId ? { ...l, name: data.name } : l));
      setSmartLists(prev => prev.map(l => l.id === listId ? { ...l, name: data.name } : l));
    }
    return data;
  }, [userId, isShared]);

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

    if (isShared(listId)) {
      const { error } = await supabase.rpc('add_shared_list_item', {
        p_list: listId, p_tmdb_id: tmdbId, p_media_type: row.media_type, p_title: row.title,
        p_poster_path: row.poster_path ?? null, p_genre_ids: genreIdsFromItem(item),
      });
      if (error) { console.error('Failed to add shared list item', error); return null; }
      // The RPC doesn't return the row; a stable local id keeps list keys unique until the next load.
      const added = { ...row, id: `added-${listId}-${tmdbId}`, list_id: listId, genre_ids: genreIdsFromItem(item), added_by: userId, added_at: new Date().toISOString() };
      setLists(prev => prev.map(l => l.id === listId ? { ...l, items: [added, ...listItemsWithout(l, tmdbId, row)] } : l));
      getConfig().onCustomListItemChange?.({ list_id: listId, tmdb_id: tmdbId, media_type: row.media_type, action: 'added' });
      return added;
    }

    const { data, error } = await supabase
      .from('user_custom_list_items')
      .upsert({
        list_id:     listId,
        user_id:     userId,
        ...row,
        genre_ids:   genreIdsFromItem(item),
      }, { onConflict: 'list_id,media_type,tmdb_id' })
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
          ? { ...l, items: [data, ...listItemsWithout(l, tmdbId, row)] }
          : l
      ));
      getConfig().onCustomListItemChange?.({
        list_id: listId, tmdb_id: tmdbId, media_type: row.media_type, action: 'added',
      });
    }
    return data ?? null;
  }, [userId, isShared, lists, smartLists]);

  // opts.undo: see useWatchlist.removeFromList. opts.mediaType and opts.title
  // say which title the number means (a movie and a show can share one); left
  // off, the number alone decides.
  const removeItem = useCallback(async (listId, tmdbId, opts) => {
    if (!userId) return false;
    const list = lists.find(l => l.id === listId);
    const ref = { media_type: opts?.mediaType, title: opts?.title };
    // The list holds this number only as the other type: not this title, so
    // there is nothing to remove, and deleting by number would take the wrong one.
    if (listHoldsOtherTitle(list, tmdbId, ref)) return false;
    if (!(await removalConfirmed(opts?.undo))) return false;
    const removed = listTitleRow(list, tmdbId, ref);
    // A movie and a show can share a number on one list, so the delete names
    // the type of the row found. Nothing found (list not loaded): by number.
    const type = removed?.media_type;
    let removal;
    if (isShared(listId)) {
      removal = await supabase.rpc('remove_shared_list_item', {
        p_list: listId, p_tmdb_id: Number(tmdbId), ...(type ? { p_media_type: type } : {}),
      });
    } else {
      let q = supabase.from('user_custom_list_items')
        .delete()
        .eq('list_id', listId)
        .eq('user_id', userId)
        .eq('tmdb_id', Number(tmdbId));
      if (type) q = q.eq('media_type', type);
      removal = await q;
    }
    const { error } = removal;
    if (error) {
      console.error('Failed to remove custom list item', error);
      reportActionFailure(FAILED_ACTIONS.LIST_ITEM_REMOVE, error, {
        list_id: listId, tmdb_id: Number(tmdbId), media_type: removed?.media_type,
      });
      return false;
    }
    setLists(prev => prev.map(l =>
      l.id === listId
        ? { ...l, items: listItemsWithout(l, tmdbId, ref) }
        : l
    ));
    getConfig().onCustomListItemChange?.({
      list_id: listId, tmdb_id: Number(tmdbId), media_type: removed?.media_type, action: 'removed',
    });
    if (removed) {
      registerUndo(opts?.undo, {
        action: UNDO_ACTIONS.LIST_ITEM_REMOVE,
        title: removed.title,
        meta: { listName: list?.name },
        revert: async () => {
          await restoreRow('user_custom_list_items', { ...removed, list_id: listId, user_id: userId });
          emit(LISTS_CHANGED_EVENT);
        },
      });
    }
    return true;
  }, [userId, lists, isShared]);

  const isInList = useCallback((listId, tmdbId, ref) => {
    return listHasTitle(lists.find(l => l.id === listId), tmdbId, ref);
  }, [lists]);

  const createSharedList = useCallback(async (name, memberIds, seedPartnerId = null) => {
    if (!userId || !name?.trim() || !memberIds?.length) return null;
    const { data, error } = await supabase.rpc('create_shared_list', { p_name: name.trim(), p_members: memberIds, p_seed_partner: seedPartnerId });
    if (error) {
      // The cap, the 1,000-list ceiling and a refused name come back raw from
      // the RPC; rethrow them as createList does, for customListCreationError.
      const refusal = sharedListCreationRefusal(error);
      if (refusal) throw refusal;
      console.error('Failed to create shared list', error);
      return null;
    }
    await load();
    getConfig().onCustomListChange?.({ list_id: data, action: 'created' });
    return data;
  }, [userId, load]);

  const addMember = useCallback(async (listId, memberId) => {
    const { error } = await supabase.rpc('add_shared_list_member', { p_list: listId, p_user: memberId });
    if (error) { console.error('Failed to add list member', error); return false; }
    await load();
    return true;
  }, [load]);

  const leaveList = useCallback(async (listId) => {
    const { error } = await supabase.rpc('leave_shared_list', { p_list: listId });
    if (error) { console.error('Failed to leave shared list', error); return false; }
    setLists(prev => prev.filter(l => l.id !== listId));
    return true;
  }, []);

  const ownedCount = lists.filter(l => l.role !== 'member').length + smartLists.length;

  return { lists, smartLists, ownedCount, loading, createList, createSmartList, copyCuratedList, updateSmartList, setSmartListDigest, deleteList, renameList, setListVisibility, addItem, removeItem, isInList, createSharedList, addMember, leaveList, refresh: load };
}

/**
 * Add the lists the user is a member of, and everyone on each shared list.
 * Errors are ignored so lists still load if the shared lists migration isn't
 * live yet.
 *
 * @param {string} userId
 * @param {any[]} owned
 */
async function withSharedLists(userId, owned) {
  const { data: memberships, error } = await supabase
    .from('user_custom_list_members').select('list_id').eq('user_id', userId);
  if (error) return owned;
  const memberIds = (memberships || []).map(m => m.list_id);
  let memberLists = [];
  if (memberIds.length) {
    // The items table has two foreign keys to the lists table (list_id, and
    // list_id + user_id since 20260918030000). An embed that does not name one
    // is refused by the API (PGRST201) and comes back with no data, which is
    // how lists shared with you never showed. Name the key.
    const { data } = await supabase
      .from('user_custom_lists')
      .select('*, items:user_custom_list_items!user_custom_list_items_list_id_fkey(*)')
      .in('id', memberIds)
      .order('created_at', { ascending: true });
    memberLists = (data || []).map(l => ({ ...l, role: 'member', people: [] }));
  }
  const all = [...owned, ...memberLists];
  if (!all.length) return all;
  const { data: people } = await supabase.rpc('list_shared_list_people', { p_lists: all.map(l => l.id) });
  const byList = new Map();
  for (const p of people || []) byList.set(p.list_id, [...(byList.get(p.list_id) || []), p]);
  return all.map(l => ({ ...l, people: byList.get(l.id) || [] }));
}
