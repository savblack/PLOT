import { findTitle, hasTitle, heldOnlyAsOtherType, withoutTitle } from './userMedia.js';

export function normalizeCustomListName(name) {
  return String(name || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

export function findDuplicateCustomList(lists, name, excludeId = null) {
  const normalizedName = normalizeCustomListName(name);
  if (!normalizedName) return null;

  return (lists || []).find((list) => (
    list.id !== excludeId && normalizeCustomListName(list.name) === normalizedName
  )) || null;
}

/**
 * Who can read a custom list. Mirrors `public.can_view_custom_list` in
 * supabase/migrations/20260926090000_unified_profile_visibility.sql, which is
 * the enforcement; these only decide what the UI offers and says.
 *   private    owner only
 *   followers  owner and accepted followers
 *   public     whoever can see the profile, so a private profile caps it at followers
 *   link       anyone with the link; never shown on the profile or in the sitemap
 * @typedef {'private' | 'followers' | 'public' | 'link'} ListVisibility
 */

/** @type {ListVisibility[]} In the order the picker shows them. */
export const LIST_VISIBILITIES = ['private', 'followers', 'public', 'link'];

/**
 * A list's visibility. Rows written before the column existed (or by a client
 * that only knows is_public) fall back to the old boolean.
 * @param {{ visibility?: string | null, is_public?: boolean | null } | null | undefined} list
 * @returns {ListVisibility}
 */
export function listVisibility(list) {
  const v = list?.visibility;
  if (v && LIST_VISIBILITIES.includes(/** @type {ListVisibility} */ (v))) return /** @type {ListVisibility} */ (v);
  return list?.is_public ? 'public' : 'private';
}

/**
 * A share link opens for people outside the owner's followers. The share page
 * reads as a logged-out visitor, so a 'public' list only opens there when the
 * owner's profile is public too; on a private profile only 'link' does.
 * @param {ListVisibility} visibility
 * @param {boolean} profileIsPublic The OWNER's profile.is_public.
 */
export function isListShareable(visibility, profileIsPublic) {
  return visibility === 'link' || (visibility === 'public' && !!profileIsPublic);
}

/** Appears as a rail on the owner's profile (for those allowed to read it).
 * @param {ListVisibility} visibility */
export function showsOnProfile(visibility) {
  return visibility === 'public' || visibility === 'followers';
}

/* A TMDB number names a movie and an unrelated show, so every question a list
   asks about one of its titles is (media type, number), through the same
   helpers the watchlist uses (userMedia.js). The table itself is keyed on
   (list_id, tmdb_id) alone, so a list can hold a number only once: a movie and
   a show that share one cannot both be on the same list. The helpers below let
   the hook refuse the second one, rather than overwrite the first. */

/**
 * Is this title on the list? Pass the item (or a media type) as `ref`; with
 * none it matches on the number alone, as it always did.
 * @param {{ items?: any[] } | null | undefined} list
 * @param {number | string} tmdbId
 * @param {import('./userMedia.js').TitleRef} [ref]
 */
export function listHasTitle(list, tmdbId, ref) {
  return hasTitle(list?.items || [], tmdbId, ref);
}

/**
 * The list's row for this title, or undefined.
 * @param {{ items?: any[] } | null | undefined} list
 * @param {number | string} tmdbId
 * @param {import('./userMedia.js').TitleRef} [ref]
 */
export function listTitleRow(list, tmdbId, ref) {
  return findTitle(list?.items || [], tmdbId, ref);
}

/**
 * The list's items without this one title. The same number under the other
 * type is a different title and stays.
 * @param {{ items?: any[] } | null | undefined} list
 * @param {number | string} tmdbId
 * @param {import('./userMedia.js').TitleRef} [ref]
 */
export function listItemsWithout(list, tmdbId, ref) {
  return withoutTitle(list?.items || [], tmdbId, ref);
}

/**
 * True when the list already holds this number as a different title of the
 * other type. The database key cannot hold both, and an upsert would replace
 * the one that is there, so the caller must not write.
 * @param {{ items?: any[] } | null | undefined} list
 * @param {number | string} tmdbId
 * @param {import('./userMedia.js').TitleRef} ref the title being added
 */
export function listHoldsOtherTitle(list, tmdbId, ref) {
  return heldOnlyAsOtherType(list?.items || [], tmdbId, ref);
}
