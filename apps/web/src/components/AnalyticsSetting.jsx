import { useEffect, useState } from 'react';
import { ANALYTICS_CONSENT } from '../copy/analyticsConsent.js';
import { analyticsChoiceState, onAnalyticsChoice, setAnalyticsChoice } from '../lib/analyticsChoice.js';
import { SettingsSwitch } from './SettingsPage.jsx';

/* Settings › Privacy: turn analytics on or off in this browser. The same
   answer, in the same cookie, as the question card (AnalyticsConsent.jsx) and
   the "Analytics preferences" box on theplot.tv/privacy, so a change made in
   any of the three holds in all of them.

   No analytics event is sent for either answer, as on the card: counting a
   no would be the thing it asks not to do. */
export default function AnalyticsSetting() {
  const [on, setOn] = useState(() => analyticsChoiceState().enabled);
  // Follow an answer given somewhere else: the card, or another tab.
  useEffect(() => onAnalyticsChoice(state => setOn(state.enabled)), []);

  return (
    <div className="settings-row" style={{ cursor: 'default' }}>
      <div className="settings-row-left" style={{ flex: 1, minWidth: 0 }}>
        <div>
          <div className="settings-row-label">{ANALYTICS_CONSENT.preferences}</div>
          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.12rem' }}>
            {on ? ANALYTICS_CONSENT.onStatus : ANALYTICS_CONSENT.offStatus}
          </div>
        </div>
      </div>
      <div className="settings-inline-actions" style={{ flexShrink: 0 }}>
        <SettingsSwitch label={ANALYTICS_CONSENT.preferences} checked={on} onChange={() => setAnalyticsChoice(on ? 'declined' : 'allowed')} saves />
      </div>
    </div>
  );
}
