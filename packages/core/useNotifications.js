import { useState, useEffect, useCallback, useMemo } from 'react';
import { supabase } from './supabase.js';
import { HIDDEN_NOTIFICATION_TYPES } from './features.js';
import { isPersonAlertId } from './personAlerts.js';
import { markPersonAlertRead, usePersonAlertRows } from './usePersonAlerts.js';

// Rows about a hidden feature (a follow, a person alert) are neither counted
// nor listed while its switch is off (features.js). They stay in the table.
const HIDDEN_TYPES_FILTER = `(${HIDDEN_NOTIFICATION_TYPES.join(',')})`;

/**
 * In-app notifications for the signed-in user: accepted follow requests, new
 * follow requests, and new followers. `unread` drives the header bell badge;
 * `list` is the enriched feed (with actor info) for the notifications page.
 *
 * Person alerts are worked out on the device (usePersonAlerts.js) and never
 * stored in the table, so they are merged in here: listed with the rest,
 * counted in `unread`, and marked read on the device.
 */
export function useNotifications(userId) {
  const [serverList, setList] = useState([]);
  const [serverUnread, setUnread] = useState(0);
  const deviceRows = usePersonAlertRows(userId);
  const list = useMemo(
    () => (deviceRows.length
      ? [...serverList, ...deviceRows].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
      : serverList),
    [serverList, deviceRows],
  );
  const unread = serverUnread + deviceRows.filter(n => !n.read_at).length;
  const [loading, setLoading] = useState(false);

  const refreshCount = useCallback(async () => {
    if (!userId) { setUnread(0); return; }
    let query = supabase.from('notifications')
      .select('id', { count: 'exact', head: true }).is('read_at', null);
    if (HIDDEN_NOTIFICATION_TYPES.length) query = query.not('type', 'in', HIDDEN_TYPES_FILTER);
    const { count } = await query;
    setUnread(count || 0);
  }, [userId]);

  const refreshList = useCallback(async () => {
    if (!userId) { setList([]); return; }
    setLoading(true);
    const { data } = await supabase.rpc('list_notifications');
    setList((data || []).filter(n => !HIDDEN_NOTIFICATION_TYPES.includes(n.type)));
    setLoading(false);
  }, [userId]);

  // eslint-disable-next-line react-hooks/set-state-in-effect -- load the unread count when the signed-in user changes
  useEffect(() => { refreshCount(); }, [refreshCount]);

  // Mark everything read (call when the notifications view is opened).
  const markAllRead = useCallback(async () => {
    if (!userId) return;
    void markPersonAlertRead(userId);
    await supabase.from('notifications').update({ read_at: new Date().toISOString() }).is('read_at', null);
    setUnread(0);
    setList(l => l.map(n => ({ ...n, read_at: n.read_at || new Date().toISOString() })));
  }, [userId]);

  // Mark one notification read (Stage B: opening a row clears that row; the
  // rest wait for "Mark all read"). Sends read_at only, and only for a row
  // that is still unread, so a second tap writes nothing.
  /** @param {string} id */
  const markRead = useCallback(async (id) => {
    if (!userId || !id) return;
    if (isPersonAlertId(id)) { await markPersonAlertRead(userId, id); return; }
    const readAt = new Date().toISOString();
    const { error } = await supabase.from('notifications').update({ read_at: readAt }).eq('id', id).is('read_at', null);
    if (error) return;
    setList(l => {
      const row = l.find(n => n.id === id);
      if (row && !row.read_at) setUnread(count => Math.max(0, count - 1));
      return l.map(n => (n.id === id ? { ...n, read_at: n.read_at || readAt } : n));
    });
  }, [userId]);

  return { list, unread, loading, refreshList, refreshCount, markAllRead, markRead };
}
