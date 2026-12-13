import { useEffect, useState } from 'react';
import { ANALYTICS_CONSENT } from '../copy/analyticsConsent.js';
import { analyticsChoiceState, setAnalyticsChoice } from '../lib/analyticsChoice.js';
import './AnalyticsConsent.css';
import './UndoToast.css';

/* The analytics question for people in the EU, the EEA, the UK and
   Switzerland. main.jsx renders this only when the question is open, outside
   the router, so it shows on every page including sign-in. Analytics is off
   until Allow; main.jsx starts it when the answer is saved.

   Same card, wording and cookie as the marketing site
   (apps/website/js/analytics-consent.js), so an answer given on either holds
   on both. The two buttons share one class on purpose: neither answer is the
   easier one to give. No analytics event is sent for either answer.

   The layout is one attribute: data-layout="card" is the corner card,
   data-layout="bar" the slim full-width bar. */

const TOAST_MS = 4000;
const LAYOUT = 'card';
// The switch that changes the answer later lives on the marketing site's
// privacy page, next to the full list of what is collected.
const WHAT_WE_COLLECT_URL = 'https://theplot.tv/privacy#analytics';

export default function AnalyticsConsent() {
  const [open, setOpen] = useState(() => analyticsChoiceState().needsPrompt);
  const [answer, setAnswer] = useState(null);

  useEffect(() => {
    if (!answer) return undefined;
    const id = setTimeout(() => setAnswer(null), TOAST_MS);
    return () => clearTimeout(id);
  }, [answer]);

  const choose = (choice) => {
    setAnalyticsChoice(choice);
    setOpen(false);
    setAnswer(choice);
  };

  if (answer) {
    return (
      <div className="undo-toast notice-toast analytics-consent-toast" role="status" aria-live="polite">
        <span className="undo-toast-message">
          {answer === 'allowed' ? ANALYTICS_CONSENT.allowed : ANALYTICS_CONSENT.declined}
        </span>
      </div>
    );
  }
  if (!open) return null;

  return (
    <section className="analytics-consent" data-layout={LAYOUT} aria-labelledby="analytics-consent-title">
      <div className="analytics-consent-text">
        <h2 className="analytics-consent-title" id="analytics-consent-title">{ANALYTICS_CONSENT.title}</h2>
        <p className="analytics-consent-body">
          <span className="analytics-consent-why">{ANALYTICS_CONSENT.bodyWhy} </span>
          <span>{ANALYTICS_CONSENT.bodyOff}</span>
        </p>
      </div>
      <div className="analytics-consent-actions">
        <button type="button" className="analytics-consent-button" onClick={() => choose('allowed')}>
          {ANALYTICS_CONSENT.allow}
        </button>
        <button type="button" className="analytics-consent-button" onClick={() => choose('declined')}>
          {ANALYTICS_CONSENT.decline}
        </button>
        <a className="analytics-consent-link" href={WHAT_WE_COLLECT_URL}>{ANALYTICS_CONSENT.whatWeCollect}</a>
      </div>
    </section>
  );
}
