import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@plot/core/supabase.js';
import { readSnapshot, writeSnapshot } from '@plot/core/deviceSnapshot.js';
import { localDateStr } from '../utils/date.js';

const SNAPSHOT = 'reminders';

export function useReminders(userId) {
  // The first render draws from the copy kept on the device, when there is
  // one (core deviceSnapshot.js). The load below still runs at once and
  // replaces it; `loading` is only true when there is no copy.
  const [reminders, setReminders] = useState(() => readSnapshot(userId, SNAPSHOT) ?? []);
  const [loading,   setLoading]   = useState(() => !readSnapshot(userId, SNAPSHOT));

  /* ── Load all reminders for this user ── */
  const load = useCallback(async () => {
    if (!userId) { setLoading(false); return; }
    const { data, error } = await supabase
      .from('reminders')
      .select('*')
      .eq('user_id', userId)
      .gte('air_date', localDateStr())   // only load upcoming reminders
      .order('air_date', { ascending: true })
      .limit(200);
    if (error) console.error('[useReminders] load failed:', error);
    setReminders(data || []);
    // A later add or remove is picked up by the next load; it only moves the
    // first paint of the next open.
    if (!error) writeSnapshot(userId, SNAPSHOT, data || []);
    setLoading(false);
  }, [userId]);

  // eslint-disable-next-line react-hooks/set-state-in-effect -- loading is delegated to the stable loader callback
  useEffect(() => { load(); }, [load]);

  /* ── Check membership by TVMaze episode id ── */
  const hasReminder = useCallback(
    (tvmazeEpId) => reminders.some(r => r.tvmaze_ep_id === tvmazeEpId),
    [reminders]
  );

  /* ── Add a reminder.
     prog shape: { id, showName, channelName, airtime, runtime, airDate }
     where airDate is YYYY-MM-DD (the EPG date being viewed) ── */
  const addReminder = useCallback(async (prog) => {
    if (!userId) return;
    const row = {
      user_id:      userId,
      tvmaze_ep_id: prog.id,
      show_name:    prog.showName,
      network_name: prog.channelName || null,
      air_date:     prog.airDate,
      air_time:     prog.airtime   || null,
      runtime:      prog.runtime   || null,
    };
    const { data, error } = await supabase
      .from('reminders')
      .insert(row)
      .select()
      .single();
    if (error) { console.error('[useReminders] insert failed:', error); return; }
    if (data) setReminders(prev => [...prev, data]);
    return data;
  }, [userId]);

  /* ── Remove a reminder ── */
  const removeReminder = useCallback(async (tvmazeEpId) => {
    if (!userId) return;
    const { error } = await supabase
      .from('reminders')
      .delete()
      .eq('user_id', userId)
      .eq('tvmaze_ep_id', tvmazeEpId);
    if (error) { console.error('[useReminders] delete failed:', error); return; }
    setReminders(prev => prev.filter(r => r.tvmaze_ep_id !== tvmazeEpId));
  }, [userId]);

  /* ── Toggle reminder for a programme ── */
  const toggleReminder = useCallback(async (prog) => {
    if (hasReminder(prog.id)) await removeReminder(prog.id);
    else                      await addReminder(prog);
  }, [hasReminder, addReminder, removeReminder]);

  return { reminders, loading, hasReminder, addReminder, removeReminder, toggleReminder };
}
