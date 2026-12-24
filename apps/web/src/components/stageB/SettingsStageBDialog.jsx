// The pop-up the Stage B paywall and Delete account are drawn in (Figma
// "UpgradeSheet" and "ConfirmModal"): a card over a scrim, with no header bar
// of its own. `sheet` rises from the bottom edge on a phone and is a centred
// card from 1024px; `modal` is a centred card at every width.
//
// Focus moves in when it opens and back when it closes, Tab stays inside,
// and Escape or a click on the scrim closes it (not while `busy`).
import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import './SettingsStageBDialog.css';

const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])';

/**
 * @param {{
 *   variant?: 'sheet' | 'modal',
 *   labelledBy: string,
 *   describedBy?: string,
 *   onClose: () => void,
 *   busy?: boolean,
 *   zIndex?: number,
 *   returnFocusRef?: { current: HTMLElement | null },
 *   className?: string,
 *   children: import('react').ReactNode,
 * }} props  returnFocusRef: where focus goes on close when the element that
 *   had it is gone.
 */
export default function SettingsStageBDialog({ variant = 'modal', labelledBy, describedBy, onClose, busy = false, zIndex = 2000, returnFocusRef, className = '', children }) {
  const surfaceRef = useRef(null);
  // Who had focus as the dialog began to open, read on the first render: an
  // autofocused field inside takes focus before the open effect runs, and
  // focus would then go back to the page body on close (WCAG 2.4.3).
  const openerRef = useRef(typeof document === 'undefined' ? null : document.activeElement);
  // The latest handlers, so the open effect runs once per opening and a
  // parent re-render does not pull focus back to the start.
  const live = useRef({ onClose, busy, returnFocusRef });
  useEffect(() => { live.current = { onClose, busy, returnFocusRef }; });

  useEffect(() => {
    const surface = surfaceRef.current;
    const opener = surface?.contains(document.activeElement) ? openerRef.current : document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    if (!surfaceRef.current?.contains(document.activeElement)) surfaceRef.current?.focus();

    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        if (event.defaultPrevented) return;
        // Stopped here, so a panel underneath with its own Escape stays open.
        event.stopPropagation();
        event.preventDefault();
        if (!live.current.busy) live.current.onClose();
        return;
      }
      if (event.key !== 'Tab') return;
      const focusable = surfaceRef.current?.querySelectorAll(FOCUSABLE);
      if (!focusable?.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const inside = [...focusable].includes(document.activeElement);
      if (event.shiftKey && (!inside || document.activeElement === first)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (!inside || document.activeElement === last)) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('keydown', onKeyDown, true);
      document.body.style.overflow = previousOverflow;
      // Still on the page: React's development double run of this effect, not
      // a close, so focus stays where it is.
      if (surface?.isConnected) return;
      const usable = opener && opener !== document.body && opener.isConnected;
      (usable ? opener : live.current.returnFocusRef?.current)?.focus?.();
    };
  }, []);

  return createPortal(
    <div
      className={`st-dlg-scrim st-dlg-scrim--${variant}`}
      style={{ zIndex }}
      onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) onClose(); }}
    >
      <section
        ref={surfaceRef}
        className={`st-dlg st-dlg--${variant}${className ? ` ${className}` : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        aria-describedby={describedBy}
        tabIndex={-1}
      >
        {children}
      </section>
    </div>,
    document.body,
  );
}
