import { useCallback, useEffect, useState } from 'react';
import { supabase } from './supabase.js';
import { reportActionFailure, FAILED_ACTIONS } from './actionFailures.js';
import { readSnapshot, writeSnapshot } from './deviceSnapshot.js';

const SNAPSHOT = 'homeSetupAlerts';

/**
 * Whether a notification_preferences row means alerts were turned on by the
 * person. A missing row is "not yet": episode alerts default to on, but the
 * "Turn on alerts" step on Stage B Home only ticks once they have said yes,
 * here or by turning on push on their phone.
 *
 * @param {{ episode_alerts?: boolean | null, push_enabled?: boolean | null } | null | undefined} row
 * @returns {boolean}
 */
export function alertsChosen(row) {
  if (!row) return false;
  return row.push_enabled === true || row.episode_alerts === true;
}

/**
 * The "Turn on alerts" step of Home's "Get set up" card (homeStageB.js).
 *
 * `turnOn` writes `episode_alerts: true`, the in-app alert for new episodes,
 * and only that column plus the user id. The iPhone app asks for push
 * permission first through its own flow (usePushAlerts) and calls `refresh`.
 * The caller reports home_setup_step_completed when `turnOn` returns true.
 *
 * @param {string | null | undefined} userId
 */
export function useHomeSetupAlerts(userId) {
  const [state, setState] = useState(/** @type {{ userId: string | null, on: boolean }} */ ({ userId: null, on: false }));
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const refresh = useCallback(async () => {
    if (!userId) return;
    const { data, error } = await supabase.from('notification_preferences')
      .select('episode_alerts, push_enabled').eq('user_id', userId).maybeSingle();
    // An unread row is "not yet", never a tick the person did not earn.
    setState({ userId, on: !error && alertsChosen(data) });
    if (!error) writeSnapshot(userId, SNAPSHOT, { on: alertsChosen(data) });
  }, [userId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loads the saved choice for this account
    void refresh();
  }, [refresh]);

  const turnOn = useCallback(async () => {
    if (!userId || busy) return false;
    setBusy(true);
    setFailed(false);
    const { error } = await supabase.from('notification_preferences')
      .upsert({ user_id: userId, episode_alerts: true, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
    setBusy(false);
    if (error) {
      setFailed(true);
      reportActionFailure(FAILED_ACTIONS.HOME_SETUP_ALERTS, error);
      return false;
    }
    setState({ userId, on: true });
    writeSnapshot(userId, SNAPSHOT, { on: true });
    return true;
  }, [userId, busy]);

  // Until this account's row has been read, the answer this device last saw
  // stands in for it (deviceSnapshot.js), so Home is not held for the read.
  const read = state.userId === userId;
  const copy = read ? null : readSnapshot(userId, SNAPSHOT);
  return {
    on: read ? state.on : copy?.on === true,
    loading: !!userId && !read && !copy,
    busy,
    failed,
    turnOn,
    refresh,
  };
}
