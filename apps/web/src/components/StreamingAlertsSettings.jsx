// Settings, first screen: where to manage streaming alerts. One switch for the
// whole thing and the films someone has muted, each with a way to turn it back
// on. Free for everyone: the alerts are automatic for films on the watchlist,
// so there is nothing to opt in to, only this to opt out of.
// Logic: @plot/core/useStreamingAlerts.js.
//
// Mobile: StreamingAlertsSettings in apps/mobile/app/(app)/settings.tsx (same hooks and copy).
import { useState } from 'react';
import { useStreamingAlertsSwitch, useMutedFilms } from '@plot/core/useStreamingAlerts.js';
import { STREAMING_ALERTS } from '@plot/core/copy/streamingAlerts.js';
import { SettingsSwitch, SettingsTextAction } from './SettingsPage.jsx';

const S = STREAMING_ALERTS.settings;

// The switch row only, as an .st-row: SettingsStageB draws it in the Alerts
// card on the first Settings screen, with the episode switches, as on iPhone
// (Savannah, 29 and 30 Dec 2026).
export default function StreamingAlertsSettings({ userId }) {
  const all = useStreamingAlertsSwitch(userId);
  if (!userId || all.loading) return null;
  return <>
    <div className="st-row st-row--switch">
      <span className="st-row-main">
        <span className="st-row-label">{S.switchLabel}</span>
        <span className="st-row-note">{S.switchHint}</span>
      </span>
      <SettingsSwitch label={S.switchLabel} checked={all.on} disabled={all.busy} onChange={() => all.setOn(!all.on)} saves />
    </div>
    {all.error && <div className="st-row st-row--text"><span className="st-row-note" role="alert">{STREAMING_ALERTS.error}</span></div>}
  </>;
}

// The films someone has muted, in a card of their own under Alerts.
export function MutedFilmsSettings({ userId }) {
  const { films, loading, unmute } = useMutedFilms(userId);
  const [busy, setBusy] = useState(false);
  if (!userId || loading || films.length === 0) return null;
  const turnOn = async (id) => { setBusy(true); await unmute(id); setBusy(false); };
  return (
    <section className="st-group" aria-labelledby="st-group-muted">
      <h2 id="st-group-muted" className="st-group-title">{S.muted}</h2>
      <div className="st-card">
        {films.map(f => (
          <div key={f.tmdb_id} className="st-row st-row--text">
            <span className="st-row-label">{f.title}</span>
            <SettingsTextAction onClick={() => turnOn(f.tmdb_id)} disabled={busy} label={S.unmuteLabel(f.title)}>{S.unmute}</SettingsTextAction>
          </div>
        ))}
      </div>
    </section>
  );
}
