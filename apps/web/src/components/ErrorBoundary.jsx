import { Component } from 'react';
import { captureException } from '../lib/analytics.js';
import { isChunkError, recentlyReloaded, markChunkReload } from '../utils/chunkError.js';
import PlotLogo from './PlotLogo.jsx';

// Web-only recovery: translators/extensions can change React-owned DOM nodes.
// Native rendering has no insertBefore/removeChild DOM operations to recover.
function isDomMutationError(error) {
  if (error?.name !== 'NotFoundError') return false;
  const detail = `${error.message || ''}\n${error.stack || ''}`;
  return /insertBefore|removeChild/.test(detail)
    || error.message === 'The object can not be found here.';
}

// Centered, minimal error design in the person's own theme (Light or Dark).
// It was always dark until 24 Dec 2026. The fallbacks are the Dark values, for
// a crash so early that the theme tokens never loaded.
const styles = `
  .plot-error-page {
    min-height: 100vh;
    min-height: 100dvh;
    width: 100%;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    text-align: center;
    gap: 1.5rem;
    padding: 2rem;
    background: var(--bg, #0c0c0c);
    color: var(--text-primary, #f0efe8);
    font-family: var(--font-sans, 'DM Sans', system-ui, sans-serif);
  }

  .plot-error-logo-image {
    font-size: 2.4rem;
    display: block;
  }

  .plot-error-number {
    font-family: 'Gabarito', 'DM Sans', system-ui, sans-serif;
    font-size: clamp(4rem, 18vw, 8rem);
    font-weight: 400;
    line-height: 0.9;
    letter-spacing: -0.04em;
  }

  .plot-error-title {
    font-size: 1.35rem;
    font-weight: 300;
    line-height: 1.3;
    margin: 0;
  }

  .plot-error-body {
    font-size: 0.95rem;
    font-weight: 300;
    color: var(--text-secondary, #a8a69c);
    max-width: 26rem;
    line-height: 1.5;
    margin: 0;
  }

  .plot-error-actions {
    display: flex;
    gap: 0.75rem;
    align-items: center;
    justify-content: center;
    flex-wrap: wrap;
    margin-top: 0.5rem;
  }

  .plot-error-btn-primary {
    background: var(--text-primary, #f0efe8);
    color: var(--bg, #0c0c0c);
    border: none;
    padding: 0.7rem 1.5rem;
    font-family: 'DM Sans', system-ui, sans-serif;
    font-size: 0.95rem;
    font-weight: 500;
    cursor: pointer;
    border-radius: 9999px;
    transition: opacity 0.2s, transform 0.2s;
    white-space: nowrap;
  }
  .plot-error-btn-primary:hover {
    opacity: 0.85;
    transform: translateY(-1px);
  }

  .plot-error-btn-secondary {
    background: transparent;
    color: var(--text-primary, #f0efe8);
    border: 1px solid var(--border-strong, rgba(240, 239, 232, 0.25));
    padding: 0.7rem 1.5rem;
    font-family: 'DM Sans', system-ui, sans-serif;
    font-size: 0.95rem;
    font-weight: 400;
    cursor: pointer;
    border-radius: 9999px;
    transition: border-color 0.2s, transform 0.2s;
    white-space: nowrap;
  }
  .plot-error-btn-secondary:hover {
    border-color: var(--text-secondary, rgba(240, 239, 232, 0.5));
    transform: translateY(-1px);
  }
`;

function ErrorScreen({ code, title, body, primaryLabel, primaryAction, ghostLabel, ghostAction }) {
  return (
    <>
      <style>{styles}</style>
      <div className="plot-error-page">
        <PlotLogo className="plot-error-logo-image" />
        <div className="plot-error-number">{code}</div>
        <h1 className="plot-error-title">{title}</h1>
        <p className="plot-error-body">{body}</p>
        <div className="plot-error-actions">
          <button className="plot-error-btn-primary" onClick={primaryAction}>{primaryLabel}</button>
          {ghostLabel && (
            <button className="plot-error-btn-secondary" onClick={ghostAction}>{ghostLabel}</button>
          )}
        </div>
      </div>
    </>
  );
}

// Generic "something went wrong" screen for unexpected runtime crashes.
// A render crash is NOT a 404 — give it its own honest messaging + a reload.
function CrashScreen() {
  return (
    <ErrorScreen
      code="Oops"
      title="That scene didn't quite load."
      body="An unexpected error interrupted things. A quick reload usually gets you back on track."
      primaryLabel="Reload"
      primaryAction={() => { window.location.reload(); }}
      ghostLabel="Go home"
      ghostAction={() => { window.location.href = '/'; }}
    />
  );
}

export default class ErrorBoundary extends Component {
  state = { hasError: false, error: null };
  domRecoveryAttempted = false;

  static getDerivedStateFromError(error) {
    // Keep this lifecycle pure. React may invoke it more than once while
    // recovering a render, so spending the reload budget here can count one
    // stale chunk twice and incorrectly strand the visitor on CrashScreen.
    return { hasError: true, error };
  }

  componentDidCatch(error, info) {
    if (isChunkError(error)) {
      // componentDidCatch runs after the failed render is committed, making it
      // the safe single place to spend one reload attempt.
      if (!recentlyReloaded()) {
        markChunkReload();
        window.location.reload();
      }
      return;
    }
    console.error('Plot error:', error, info);
    captureException(error, { extra: info });
    if (isDomMutationError(error) && !this.domRecoveryAttempted) {
      // The failed subtree has committed as null, so this mounts fresh nodes.
      // Spend the attempt before mounting, including if recovery itself fails.
      this.domRecoveryAttempted = true;
      this.setState({ hasError: false, error: null });
    }
  }

  componentDidUpdate(prevProps) {
    // This boundary wraps the persistent app shell. A crash in one child route
    // must not poison every later route until the whole tab is reloaded.
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, error: null });
    }
  }

  render() {
    if (this.state.hasError) {
      if (isDomMutationError(this.state.error) && !this.domRecoveryAttempted) return null;
      // Hide the failed frame while componentDidCatch starts the guarded
      // refresh. If the budget is already exhausted, surface the honest error
      // screen instead of creating a reload loop.
      if (isChunkError(this.state.error) && !recentlyReloaded()) return null;
      return <CrashScreen />;
    }
    return this.props.children;
  }
}

export { ErrorScreen, CrashScreen };
