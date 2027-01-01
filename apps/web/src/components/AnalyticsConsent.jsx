import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ANALYTICS_CONSENT } from '../copy/analyticsConsent.js';
import { analyticsChoiceState, onAnalyticsChoice, setAnalyticsChoice } from '../lib/analyticsChoice.js';
import './AnalyticsConsent.css';
import './UndoToast.css';

/* The analytics question for people in the EU, the EEA, the UK and
   Switzerland. main.jsx renders this only when the question is open, outside
   the router, so it shows on every page including sign-in. Analytics is off
   until Accept; main.jsx starts it when the answer is saved.

   Same card, wording and cookie as the marketing site
   (apps/website/js/analytics-consent.js), so an answer given on either holds
   on both. The two buttons share one class on purpose: neither answer is the
   easier one to give. No analytics event is sent for either answer.

   On a phone the card would sit on whatever is at the foot of the page (the
   "Sign up" link under the sign-in form, for one). While it is open it
   publishes how much of the screen it takes as --analytics-consent-space, and
   AnalyticsConsent.css ends the pages that much sooner. */

const TOAST_MS = 4000;
const SPACE = '--analytics-consent-space';
// The switch that changes the answer later lives on the marketing site's
// privacy page, next to the full list of what is collected.
const PRIVACY_URL = 'https://theplot.tv/privacy#analytics';

export default function AnalyticsConsent() {
  const [open, setOpen] = useState(() => analyticsChoiceState().needsPrompt);
  const [answer, setAnswer] = useState(null);

  useEffect(() => {
    if (!answer) return undefined;
    const id = setTimeout(() => setAnswer(null), TOAST_MS);
    return () => clearTimeout(id);
  }, [answer]);

  // Answered somewhere else (Settings, another tab, theplot.tv): the card goes.
  useEffect(() => onAnalyticsChoice(state => setOpen(state.needsPrompt)), []);

  const card = useRef(null);
  useLayoutEffect(() => {
    const node = card.current;
    if (!open || answer || !node) return undefined;
    const root = document.documentElement;
    // From the top of the card to the bottom of the screen: the strip of the
    // page nothing else should need.
    const measure = () => {
      const box = node.getBoundingClientRect();
      // No height: the card has stepped aside for a sheet (see the CSS).
      const space = box.height ? window.innerHeight - box.top : 0;
      root.style.setProperty(SPACE, `${Math.max(0, Math.ceil(space))}px`);
    };
    measure();
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
    observer?.observe(node);
    window.addEventListener('resize', measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measure);
      root.style.removeProperty(SPACE);
    };
  }, [open, answer]);

  const choose = (choice) => {
    setAnalyticsChoice(choice);
    setOpen(false);
    setAnswer(choice);
  };

  if (answer) {
    return (
      <div className="undo-toast notice-toast analytics-consent-toast" role="status" aria-live="polite">
        <span className="undo-toast-message">
          {answer === 'allowed' ? ANALYTICS_CONSENT.accepted : ANALYTICS_CONSENT.declined}
        </span>
      </div>
    );
  }
  if (!open) return null;

  return (
    <section className="analytics-consent" ref={card} aria-labelledby="analytics-consent-title">
      <div className="analytics-consent-text">
        <h2 className="analytics-consent-title" id="analytics-consent-title">{ANALYTICS_CONSENT.title}</h2>
        <p className="analytics-consent-body">
          {ANALYTICS_CONSENT.body}
        </p>
      </div>
      <div className="analytics-consent-actions">
        <button type="button" className="analytics-consent-button" onClick={() => choose('allowed')}>
          {ANALYTICS_CONSENT.accept}
        </button>
        <button type="button" className="analytics-consent-button" onClick={() => choose('declined')}>
          {ANALYTICS_CONSENT.decline}
        </button>
        <a className="analytics-consent-link" href={PRIVACY_URL}>{ANALYTICS_CONSENT.privacyLink}</a>
      </div>
    </section>
  );
}
