import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { edgeFunctionUrl } from '@plot/core/functions.js';
import { EMAIL_UNSUBSCRIBE as U } from '@plot/core/copy/emailUnsubscribe.js';
// A public page opened straight from an email: it does not go through the app
// shell, so it loads the shared button styles itself (as PlansPage does). It
// reuses the digest page's layout.
import '../styles/app.css';
import './NewsletterUnsubscribePage.css';

/**
 * /email/unsubscribe?e=...&t=...
 *
 * Where the Unsubscribe link in the lifecycle emails (the welcome, then tips
 * over the first month) lands. The link is signed
 * (supabase/functions/_shared/emailUnsubscribe.js); the page asks once, then
 * POSTs to email-preferences, which checks the signature and turns off "Tips
 * and updates" (profiles.lifecycle_emails, the same switch as Settings).
 * Logged-out, no session needed. A GET never unsubscribes anyone (mail
 * scanners and link previews open links), only the button does.
 *
 * The digest has its own page: /newsletter/unsubscribe.
 */
export default function EmailUnsubscribePage() {
  const [params] = useSearchParams();
  const e = params.get('e');
  const t = params.get('t');
  const url = e && t ? edgeFunctionUrl('email-preferences', { e, t }) : null;
  // ask | working | done | invalid | error
  const [phase, setPhase] = useState(url ? 'ask' : 'invalid');

  const confirm = async () => {
    setPhase('working');
    try {
      const res = await fetch(url, { method: 'POST' });
      setPhase(res.ok ? 'done' : res.status === 404 ? 'invalid' : 'error');
    } catch {
      setPhase('error');
    }
  };

  const copy = {
    ask: [U.title, U.body],
    working: [U.title, U.body],
    done: [U.doneTitle, U.doneBody],
    invalid: [U.invalidTitle, U.invalidBody],
    error: [U.errorTitle, U.errorBody],
  }[phase];

  return (
    <main className="news-unsub">
      <div className="news-unsub-card">
        <h1 className="news-unsub-title">{copy[0]}</h1>
        <p className="news-unsub-body">{copy[1]}</p>
        {(phase === 'ask' || phase === 'working' || phase === 'error') && (
          <button type="button" className="btn btn-primary" onClick={confirm} disabled={phase === 'working'}>
            {phase === 'working' ? U.working : U.button}
          </button>
        )}
        {(phase === 'done' || phase === 'invalid' || phase === 'error') && (
          <p className="news-unsub-link"><Link to="/">{U.home}</Link></p>
        )}
      </div>
    </main>
  );
}
