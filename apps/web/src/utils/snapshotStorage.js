import { readStorage, writeStorage, removeStorage } from './storage.js';

/* Where the web app keeps the last copy of a person's library, so a screen
   can draw before its fetch returns (core deviceSnapshot.js). localStorage
   answers at once, which is what lets a hook read its copy on first render.
   `setItem` returns false when the browser refuses (storage full, private
   mode); core then drops that copy rather than keep an older one. Signing
   out removes every copy (utils/sessionCache.js clearCachedSession). */
export const snapshotStorage = {
  getItem: (key) => readStorage(key),
  setItem: (key, value) => writeStorage(key, value),
  removeItem: (key) => removeStorage(key),
  keys: () => {
    try { return Object.keys(window.localStorage); } catch { return []; }
  },
};
