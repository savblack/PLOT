import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { COMMON } from '../copy/common.js';
import { CONFIRM_MODAL } from '../copy/confirmModal.js';
import { splitAtWordmark } from '@plot/core/wordmark.js';
import PlotLogo from './PlotLogo.jsx';

/**
 * ConfirmModal — replaces window.confirm() with a styled, accessible modal.
 * Works in web (via createPortal) and can be adapted for React Native (swap
 * createPortal for Modal from react-native).
 *
 * Usage:
 *   const [confirm, setConfirm] = useState(null);
 *   // trigger: setConfirm({ message: '…', onConfirm: () => doThing() })
 *   {confirm && <ConfirmModal {...confirm} onClose={() => setConfirm(null)} />}
 *
 * A title that names the brand lowercase ("Sign out of plot?") draws the logo
 * in place of that word, as mobile's Dialog does. The logo is hidden from
 * screen readers and the dialog is named by the title string itself, so it
 * is still announced as the exact sentence ("plot?", not "plot ?").
 */
function brandTitle(title, parts) {
  if (!parts) return title;
  return (
    <>
      {parts.before}{parts.spaceBefore ? ' ' : ''}
      <PlotLogo inherit aria-hidden="true" />
      {parts.spaceAfter ? ' ' : ''}{parts.after}
    </>
  );
}

/**
 * `secondaryLabel` with `onSecondary` turns Cancel into a second way forward
 * (the sign-up pop-up's "Open Prime Video"). Escape and a click outside still
 * only close. `onSecondary` runs inside the click, so it may open a tab.
 */
export default function ConfirmModal({ title, message, confirmLabel = COMMON.confirm, danger = false, onConfirm, onClose, confirmPhrase = null, informational = false, secondaryLabel = null, onSecondary = null }) {
  const cancelRef = useRef(null);
  const confirmRef = useRef(null);
  const restoreFocusRef = useRef(null);
  const [submitting, setSubmitting] = useState(false);
  const [typedPhrase, setTypedPhrase] = useState('');
  const [error, setError] = useState(null);
  const titleId = useId();
  const messageId = useId();
  const phraseId = useId();
  const brandParts = splitAtWordmark(title);
  const phraseMatches = !confirmPhrase || typedPhrase.trim().toLowerCase() === confirmPhrase.toLowerCase();

  useEffect(() => {
    restoreFocusRef.current = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    (informational ? confirmRef : cancelRef).current?.focus();

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        if (!submitting) onClose();
        return;
      }
      if (event.key !== 'Tab') return;

      const focusables = [cancelRef.current, confirmRef.current].filter(Boolean);
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];

      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = previousOverflow;
      restoreFocusRef.current?.focus?.();
    };
  }, [onClose, submitting, informational]);

  const handleConfirm = async () => {
    if (submitting || !phraseMatches) return;

    try {
      setSubmitting(true);
      setError(null);
      const result = onConfirm ? await onConfirm(typedPhrase) : true;
      if (result !== false) onClose();
    } catch (err) {
      // Keep the modal open with a visible error. A throw here was otherwise an
      // unhandled rejection with nothing on screen, so users clicked again and again.
      console.error('[confirm] onConfirm failed:', err);
      setError(CONFIRM_MODAL.failed);
    } finally {
      setSubmitting(false);
    }
  };

  const modal = (
    <>
      {/* Overlay */}
      <div
        onClick={() => { if (!submitting) onClose(); }}
        style={{
          position: 'fixed', inset: 0, zIndex: 2000,
          background: 'rgba(0,0,0,0.5)',
          backdropFilter: 'blur(4px)',
          WebkitBackdropFilter: 'blur(4px)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          padding: '1rem',
          animation: 'confirmFadeIn 0.15s ease',
        }}
      >
        {/* Card */}
        <div
          role="dialog"
          aria-modal="true"
          aria-label={brandParts ? title : undefined}
          aria-labelledby={title && !brandParts ? titleId : undefined}
          aria-describedby={messageId}
          onClick={e => e.stopPropagation()}
          style={{
            background: 'var(--surface)',
            border: '1px solid var(--border)',
            borderRadius: 'var(--radius-lg)',
            padding: '1.5rem',
            width: '100%',
            maxWidth: '360px',
            boxShadow: 'var(--shadow-overlay)',
            animation: 'confirmSlideUp 0.18s var(--ease)',
          }}
        >
          {title && (
            <p id={titleId} style={{
              fontFamily: 'var(--font-display)',
              fontSize: '1.15rem',
              fontWeight: 700,
              color: 'var(--text-primary)',
              marginBottom: '0.5rem',
              lineHeight: 1.25,
            }}>
              {brandTitle(title, brandParts)}
            </p>
          )}
          <p id={messageId} style={{
            fontSize: '0.875rem',
            color: 'var(--text-secondary)',
            lineHeight: 1.6,
            marginBottom: '1.5rem',
          }}>
            {message}
          </p>
          {confirmPhrase && (
            <div style={{ marginBottom: '1.25rem' }}>
              <label htmlFor={phraseId} style={{ display: 'block', fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: '0.4rem' }}>
                {CONFIRM_MODAL.typeToConfirm(confirmPhrase)}
              </label>
              <input
                id={phraseId}
                type="text"
                autoComplete="off"
                value={typedPhrase}
                onChange={e => setTypedPhrase(e.target.value)}
                disabled={submitting}
                style={{
                  width: '100%',
                  boxSizing: 'border-box',
                  background: 'var(--surface-inset, transparent)',
                  border: '1px solid var(--border-control)',
                  borderRadius: 'var(--radius-md, 8px)',
                  padding: '0.55rem 0.7rem',
                  fontSize: '0.85rem',
                  fontFamily: 'var(--font-sans)',
                  color: 'var(--text-primary)',
                }}
              />
            </div>
          )}
          {error && (
            <p role="alert" style={{
              fontSize: '0.8rem',
              color: 'var(--danger)',
              lineHeight: 1.5,
              marginBottom: '1rem',
            }}>
              {error}
            </p>
          )}
          <div style={{ display: 'flex', gap: '0.625rem', justifyContent: 'flex-end' }}>
            {!informational && <button
              ref={cancelRef}
              onClick={secondaryLabel && onSecondary ? () => { onSecondary(); onClose(); } : onClose}
              disabled={submitting}
              style={{
                background: 'transparent',
                border: '1px solid var(--border-strong)',
                borderRadius: '9999px',
                padding: '0.55rem 1.1rem',
                fontSize: '0.8rem',
                fontWeight: 500,
                fontFamily: 'var(--font-sans)',
                color: 'var(--text-secondary)',
                cursor: 'pointer',
                transition: 'border-color 0.15s, color 0.15s',
                whiteSpace: 'nowrap',
              }}
            >
              {secondaryLabel && onSecondary ? secondaryLabel : COMMON.cancel}
            </button>}
            <button
              ref={confirmRef}
              onClick={handleConfirm}
              disabled={submitting || !phraseMatches}
              style={{
                // The danger red is the theme's own. --bg is the text on it: danger is
                // deep on a light theme and pale on a dark one, so the page ground
                // reads against it either way.
                background: danger ? 'var(--danger)' : 'var(--accent-fill)',
                border: 'none',
                borderRadius: '9999px',
                padding: '0.55rem 1.1rem',
                fontSize: '0.8rem',
                fontWeight: 600,
                fontFamily: 'var(--font-sans)',
                color: danger ? 'var(--bg)' : 'var(--on-accent-fill)',
                cursor: phraseMatches ? 'pointer' : 'not-allowed',
                opacity: phraseMatches ? 1 : 0.5,
                transition: 'opacity 0.15s',
              }}
            >
              {submitting ? CONFIRM_MODAL.working : confirmLabel}
            </button>
          </div>
        </div>
      </div>
      <style>{`
        @keyframes confirmFadeIn  { from { opacity: 0; } to { opacity: 1; } }
        @keyframes confirmSlideUp { from { transform: translateY(12px); opacity: 0; } to { transform: translateY(0); opacity: 1; } }
      `}</style>
    </>
  );

  // createPortal keeps it on web; swap for <Modal> from react-native when porting
  return typeof document !== 'undefined'
    ? createPortal(modal, document.body)
    : modal;
}
