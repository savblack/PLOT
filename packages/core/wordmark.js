// The plot wordmark as vector outlines: lowercase Gabarito Bold, tracked
// -0.045em, with the l's foot joined to the o (Oct 2026 brand decision).
// The join can't be set with the font, so every surface draws these paths
// instead of live "plot" text. apps/website/favicon.svg holds the same paths.

/** Outline paths in font units (baseline at y=0), in drawing order p, l, o, t. */
export const WORDMARK_PATHS = Object.freeze([
  'M52 190V-489H161L176 -440Q233 -501 323 -501Q389 -501 440.0 -468.5Q491 -436 519.5 -378.0Q548 -320 548 -244Q548 -169 519.0 -111.0Q490 -53 439.0 -20.5Q388 12 322 12Q249 12 198 -25V190ZM295 -125Q341 -125 370.0 -158.5Q399 -192 399 -244Q399 -297 370.0 -330.5Q341 -364 295 -364Q251 -364 221.0 -330.5Q191 -297 191 -245Q191 -192 221.0 -158.5Q251 -125 295 -125Z',
  'M715.0 5Q678.0 5 647.0 -9.5Q616.0 -24 597.0 -56.0Q578.0 -88 578.0 -141V-681H723.0V-193Q723 -132 768 -134Q796 -137 801 -175L880 -80L910 -18Q850 7 715 5Z',
  'M1032.0 12Q955.0 12 897.0 -20.5Q839.0 -53 807.0 -111.0Q775.0 -169 775.0 -244Q775.0 -320 807.0 -378.0Q839.0 -436 897.0 -468.5Q955.0 -501 1032.0 -501Q1108.0 -501 1166.0 -468.5Q1224.0 -436 1256.5 -378.0Q1289.0 -320 1289.0 -244Q1289.0 -169 1256.5 -111.0Q1224.0 -53 1166.0 -20.5Q1108.0 12 1032.0 12ZM1032.0 -130Q1080.0 -130 1110.5 -161.5Q1141.0 -193 1141.0 -245Q1141.0 -296 1110.5 -328.0Q1080.0 -360 1032.0 -360Q983.0 -360 953.0 -328.5Q923.0 -297 923.0 -245Q923.0 -193 953.0 -161.5Q983.0 -130 1032.0 -130Z',
  'M1539.0 8Q1457.0 8 1411.0 -32.0Q1365.0 -72 1365.0 -163V-355H1289.0V-489H1363.0L1393.0 -607H1511.0V-489H1620.0V-355H1511.0V-195Q1511.0 -161 1527.0 -146.5Q1543.0 -132 1569.0 -132Q1584.0 -132 1597.5 -134.5Q1611.0 -137 1620.0 -140V-3Q1602.0 2 1583.0 5.0Q1564.0 8 1539.0 8Z',
]);

/**
 * Per-letter outlines with the horizontal slice each one occupies, for
 * letter-by-letter animation (PlotLoader). Draw each letter in an SVG whose
 * viewBox is its slice, so anything outside is clipped, and lay the slices
 * side by side. The slices don't overlap: the l stops at x=775 and the o's
 * slice also draws the l's foot from there, so the joining piece moves with
 * the o. Overlapping slices would show a darker patch wherever two
 * half-faded letters sit on top of each other.
 */
/** @type {ReadonlyArray<{ letter: string, path: string, x0: number, x1: number }>} */
export const WORDMARK_LETTERS = Object.freeze([
  Object.freeze({ letter: 'p', path: WORDMARK_PATHS[0], x0: 52, x1: 563 }),
  Object.freeze({ letter: 'l', path: WORDMARK_PATHS[1], x0: 563, x1: 775 }),
  Object.freeze({ letter: 'o', path: WORDMARK_PATHS[1] + WORDMARK_PATHS[2], x0: 775, x1: 1289 }),
  Object.freeze({ letter: 't', path: WORDMARK_PATHS[3], x0: 1289, x1: 1620 }),
]);

/** Ink box in font units, shared by every letter slice. */
export const WORDMARK_TOP = -681;
export const WORDMARK_INK_HEIGHT = 871;

/** All four outlines as one path, for single-path renderers (canvas Path2D, react-native-svg). */
export const WORDMARK_PATH = WORDMARK_PATHS.join('');

/** Tight box around the ink: x 52–1620, ascender -681 to descender 190. */
export const WORDMARK_VIEWBOX = '52 -681 1568 871';

/**
 * Size relative to the font size the word used to be set at, so `1em` of
 * font-size gives the same ink as the old live text did.
 */
export const WORDMARK_EM = Object.freeze({
  width: 1.568,
  height: 0.871,
  descent: 0.19,
});

/**
 * Inline SVG markup for HTML strings (website, edge functions, emails that allow SVG).
 * @param {{ fill?: string, className?: string, label?: string | null, style?: string }} [options]
 */
export function wordmarkSvg({ fill = 'currentColor', className = '', label = 'plot', style = '' } = {}) {
  const a11y = label ? `role="img" aria-label="${label}"` : 'aria-hidden="true" focusable="false"';
  const cls = className ? ` class="${className}"` : '';
  const st = style ? ` style="${style}"` : '';
  return `<svg${cls}${st} viewBox="${WORDMARK_VIEWBOX}" ${a11y} fill="${fill}"><path d="${WORDMARK_PATH}"/></svg>`;
}

/**
 * Where the logo goes in a line of copy. The catalog writes the brand
 * lowercase ("Sign out of plot?") where it stands for the logo, so a surface
 * that sets such a line as a heading draws the wordmark in place of that
 * word. Returns the text either side of the first lowercase "plot", or null
 * when the line has none ("Plot" in prose is left alone). `spaceBefore` and
 * `spaceAfter` say whether a word space sat next to it, so the wordmark
 * closes up to punctuation ("plot?", "plot's").
 *
 * Only the standalone word counts: "plot" inside a username, handle, file
 * name or address ("plot-fan", "my_plot", "@plot", "plot.tv") is someone
 * else's text and stays text. A title that interpolates a person's or a
 * list's name should still opt out at the surface (ConfirmModal's
 * `wordmark={false}`, mobile Dialog's `wordmark: false`), because a name can
 * be exactly "plot".
 *
 * @param {string} text
 * @returns {{ before: string, after: string, spaceBefore: boolean, spaceAfter: boolean } | null}
 */
export function splitAtWordmark(text) {
  const match = /(?<![\w@./-])plot(?![\w-]|\.\w)/.exec(typeof text === 'string' ? text : '');
  if (!match) return null;
  const before = text.slice(0, match.index);
  const after = text.slice(match.index + match[0].length);
  return {
    before: before.trimEnd(),
    after: after.trimStart(),
    spaceBefore: /\s$/.test(before),
    spaceAfter: /^\s/.test(after),
  };
}
