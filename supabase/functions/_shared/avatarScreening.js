// The decisions screen-avatar makes, kept pure so they are tested without a
// network (avatarScreening.test.ts).

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The image-checking model. Free, and the only one that reads images. */
export const MODERATION_MODEL = 'omni-moderation-latest';

/**
 * The categories that take a profile photo down.
 *
 * Not `violence`: this is a film app, and a still of someone holding a gun is
 * an ordinary profile photo. `violence/graphic` (gore) is the one that goes.
 * The model does not judge hate symbols or a person's age from an image
 * (`hate` and `sexual/minors` are text only), so those rest on Report.
 */
export const REMOVAL_CATEGORIES = [
  'sexual',
  'violence/graphic',
  'self-harm',
  'self-harm/intent',
  'self-harm/instructions',
];

/**
 * Whose photo is this? Photos live at `<user id>/<file>` in the avatars
 * bucket, and the bucket's policies only let a person write inside their own
 * folder. Null for anything else, which is then left alone.
 * @param {unknown} name the object's `name` column
 * @returns {string | null}
 */
export function avatarOwnerFromPath(name) {
  if (typeof name !== 'string') return null;
  const parts = name.split('/');
  if (parts.length !== 2 || !parts[1]) return null;
  return UUID.test(parts[0]) ? parts[0].toLowerCase() : null;
}

/**
 * Read a moderation response.
 * @param {unknown} response the JSON body from POST /v1/moderations
 * @returns {{ ok: true, remove: boolean, categories: string[] } | { ok: false }}
 *   `ok: false` means the answer could not be read; the photo stays, because a
 *   broken check must not take photos down.
 */
export function avatarVerdict(response) {
  const result = /** @type {any} */ (response)?.results?.[0];
  const flags = result?.categories;
  if (!flags || typeof flags !== 'object') return { ok: false };
  const categories = REMOVAL_CATEGORIES.filter((key) => flags[key] === true);
  return { ok: true, remove: categories.length > 0, categories };
}

/**
 * The request body for one image.
 * @param {string} dataUrl `data:image/jpeg;base64,...`
 */
export function moderationRequest(dataUrl) {
  return { model: MODERATION_MODEL, input: [{ type: 'image_url', image_url: { url: dataUrl } }] };
}

/**
 * Bytes to base64, in chunks: spreading a few megabytes into one
 * String.fromCharCode call overflows the stack.
 * @param {Uint8Array} bytes
 */
export function bytesToBase64(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}
