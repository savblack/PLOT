import { useRef, useState } from 'react';
import { useEscapeToClose } from '../hooks/useEscapeToClose.js';

/**
 * Generic "···" trigger + dropdown, for a small set of row/header actions.
 * Mirrors the per-list menu in MyListsView's CustomListsSection (same
 * trigger, same panel look) so every overflow menu in the app behaves the
 * same way.
 */
export default function KebabMenu({ ariaLabel = 'Open menu', items, trigger = '···', buttonClassName = 'list-options-btn' }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const triggerRef = useRef(null);
  useEscapeToClose(open, () => setOpen(false), { rootRef, getTrigger: () => triggerRef.current });

  return (
    <div className="kebab-menu" ref={rootRef}>
      <button
        ref={triggerRef}
        type="button"
        className={buttonClassName}
        onClick={() => setOpen(o => !o)}
        aria-label={ariaLabel}
        aria-expanded={open}
      >
        {trigger}
      </button>
      {open && (
        <>
          <div style={{ position: 'fixed', inset: 0, zIndex: 99 }} onClick={() => setOpen(false)} />
          <div className="kebab-menu-panel">
            {items.map(item => item.disabled ? (
              <span key={item.label} className="kebab-menu-item kebab-menu-item--disabled">{item.label}</span>
            ) : (
              <button
                key={item.label}
                type="button"
                className={`kebab-menu-item${item.danger ? ' kebab-menu-item--danger' : ''}`}
                // Items with `checked` are one choice from a set (a list's visibility).
                {...(item.checked === undefined ? {} : { role: 'menuitemradio', 'aria-checked': item.checked })}
                title={item.hint}
                onClick={() => { item.onClick(); setOpen(false); }}
              >
                {item.label}
                {item.checked && <span aria-hidden="true" className="kebab-menu-check"> ✓</span>}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
