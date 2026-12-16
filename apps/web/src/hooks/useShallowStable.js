import { useRef } from 'react';

/**
 * True when two objects have the same keys holding the very same values.
 * @param {Record<string, unknown> | null | undefined} a
 * @param {Record<string, unknown> | null | undefined} b
 */
export function shallowSame(a, b) {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  const keys = Object.keys(a);
  if (keys.length !== Object.keys(b).length) return false;
  return keys.every(key => Object.prototype.hasOwnProperty.call(b, key) && Object.is(a[key], b[key]));
}

/**
 * Hand back the same object for as long as every field in it is unchanged.
 *
 * The data hooks return a fresh `{ items, loading, add, ... }` on every render
 * even when nothing inside moved. Put straight into a context, each of those
 * is a new value, and every reader of the context draws again. This compares
 * every field, every time, so there is no dependency list to get wrong: a
 * field that changes always produces a new object.
 *
 * It only helps when the fields themselves are stable (state, useCallback,
 * useMemo). A hook that builds a function inline gets a new object each
 * render, exactly as without this.
 *
 * Web-only: it exists for App.jsx's context value.
 *
 * @template {Record<string, unknown>} T
 * @param {T} value
 * @returns {T}
 */
export function useShallowStable(value) {
  const held = useRef(value);
  // A ref read and written while rendering, which the lint rule forbids in
  // general. It is safe here because the result depends only on this render's
  // `value`: a render React throws away can at worst leave a newer object with
  // the same fields behind. State would not do: setting it during render loops
  // forever on a hook with one inline function.
  /* eslint-disable react-hooks/refs -- see above */
  if (!shallowSame(held.current, value)) held.current = value;
  return held.current;
  /* eslint-enable react-hooks/refs */
}
