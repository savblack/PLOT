/**
 * The button system, shared by web and iPhone (Savannah, 24 Dec 2026: "the
 * buttons are all different colours, shapes and styles and I don't want this
 * to ever happen in my app").
 *
 * Five variants, two sizes, one pill shape. The rules (which variant for
 * which action, one primary per screen, never full width, never wrapping) are
 * in docs/design/shared-design-system.md under "Buttons". Web draws these
 * with the .btn family in apps/web/src/styles/app.css (or
 * apps/web/src/components/Button.jsx); iPhone with
 * apps/mobile/components/Button.tsx. `pnpm run buttons:check` fails the build
 * when a screen hand-rolls a button instead.
 */

/**
 * @typedef {'primary' | 'secondary' | 'outline' | 'text' | 'danger'} ButtonVariant
 *   primary    the pink fill with charcoal text. The one main action of a
 *              screen, sheet or dialog (Save, Sync now, Subscribe). At most one.
 *   secondary  the deeper cream with charcoal text. Every other action.
 *   outline    a 1px line and no fill. Only for on/off actions in a row
 *              (Follow, alerts, a saved toggle).
 *   text       no fill, no line, no underline. Low-emphasis actions beside or
 *              under another button: Cancel, Not now, Import full history.
 *   danger     the deeper cream with the danger red text. Remove, delete,
 *              sign out, and the confirming button of an "are you sure?".
 */

/**
 * @typedef {'regular' | 'compact'} ButtonSize
 *   regular  the default.
 *   compact  inside rows, cards and dense toolbars.
 */

/** @type {readonly ButtonVariant[]} */
export const BUTTON_VARIANTS = Object.freeze(['primary', 'secondary', 'outline', 'text', 'danger']);

/** @type {readonly ButtonSize[]} */
export const BUTTON_SIZES = Object.freeze(['regular', 'compact']);

/**
 * The web class list for a variant and size: `btn btn-<variant>` plus
 * `btn-sm` when compact. An unknown variant falls back to secondary rather
 * than drawing an unstyled button.
 *
 * @param {{ variant?: ButtonVariant, size?: ButtonSize, className?: string }} [options]
 * @returns {string}
 */
export function buttonClassName({ variant = 'secondary', size = 'regular', className = '' } = {}) {
  const v = BUTTON_VARIANTS.includes(variant) ? variant : 'secondary';
  return ['btn', `btn-${v}`, size === 'compact' ? 'btn-sm' : '', className].filter(Boolean).join(' ');
}
