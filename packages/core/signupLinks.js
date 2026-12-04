/**
 * Affiliate sign-up links for streaming services. Tapping a Where to watch
 * chip for a service this module has a link for opens a "Sign up for
 * <service>" pop-up in place of the JustWatch page. The pop-up also has an
 * "Open <service>" button that goes where the chip used to, for people who
 * already have it.
 *
 * A sign-up link goes to the service's own sign-up page, never to a title, so
 * it cannot open the wrong film. It is offered on every chip of that service,
 * rent and buy included (renting needs an account too), and to everyone,
 * whether or not they picked the service in settings: Savannah chose both on
 * 2026-12-04. Links never change which services Where to watch lists or their
 * order (the Terms promise that), so this module only reads offers; it never
 * filters or sorts them.
 *
 * Adding a service once its affiliate program has approved Plot:
 * - `url` is the tracking link the affiliate network issued (Impact, CJ,
 *   Amazon Associates, ...), copied as is. It is public: it ends up in the page.
 * - `providerIds` are TMDB watch-provider ids taken from a real TMDB response
 *   (`/watch/providers/movie?watch_region=US` and the `tv` equivalent), never
 *   typed from memory. List every id TMDB uses for the service (a base plan, an
 *   ad plan and a free-with-ads tier are often separate providers), so every
 *   chip for it opens the pop-up.
 * - Or, for a family of add-ons TMDB lists one provider each (Amazon's
 *   "<Service> Amazon Channel" entries), `nameSuffix` matches them by the
 *   provider name TMDB gives, and `via` names the store they are sold through.
 * - Key the entry by the region the program pays for.
 *
 * @typedef {Object} SignupService
 * @property {string} service Display name, as the service writes it. For a
 *   `nameSuffix` entry, the store's name; the link names the add-on instead.
 * @property {number[]} [providerIds] TMDB watch-provider ids for this service.
 * @property {string} [nameSuffix] Matches add-ons whose TMDB provider name ends
 *   with this (case and trailing spaces ignored).
 * @property {string} url The affiliate network's sign-up link.
 *
 * @typedef {Object} SignupLink
 * @property {string} service What the person signs up for ("Prime Video", "Paramount+").
 * @property {string|null} via The store an add-on is sold through ("Prime Video"), or null.
 * @property {string} opens The app the "Open" button names ("Prime Video").
 * @property {number} providerId The TMDB provider id of the offer it was matched to.
 * @property {string} url
 */

// Prime Video's TMDB provider ids, from /watch/providers/{movie,tv} on
// 2026-12-04: 9 is Amazon Prime Video in the US, 119 in Australia, 2100 is
// Amazon Prime Video with Ads in both, 613 is Amazon Prime Video Free with Ads
// (US) and 10 is Amazon Video, Amazon's rent and buy store, in both. Amazon MX
// Player (1898) is a separate free app and is hidden from Where to watch
// (availability.js).
const PRIME_VIDEO_IDS = Object.freeze([9, 119, 2100, 613, 10]);

// TMDB names each Prime Video add-on "<Service> Amazon Channel" (one provider
// id per add-on, over a hundred in the US), so they are matched by name.
const AMAZON_CHANNEL_SUFFIX = 'Amazon Channel';

/**
 * Approved programs by region. A region with no entry shows nothing. Within a
 * region the first entry that matches wins.
 *
 * Amazon Associates (US store theplot0f-20, Australian store theplot0c-22).
 * Each link goes to the bounty home page in that store's rate table; a sign-up
 * pays only when it starts from that page:
 * - US Prime Video: amazon.com/prime, the Prime free trial or paid sign-up
 *   bounty ($12 on 2026-12-04). Prime includes Prime Video, and this pays more
 *   than the Prime Video storefront bounty ($2) for the same sign-up.
 * - US add-ons: the Prime Video subscriptions storefront, the add-on free trial
 *   or paid bounty ($6).
 * - AU: primevideo.com, the Prime Video free trial bounty (A$4). Australia has
 *   no add-on bounty, and an add-on needs Prime Video, so add-ons go there too.
 * @type {Readonly<Record<string, ReadonlyArray<SignupService>>>}
 */
export const SIGNUP_SERVICES = Object.freeze({
  US: Object.freeze([
    Object.freeze({ service: 'Prime Video', providerIds: PRIME_VIDEO_IDS, url: 'https://www.amazon.com/prime?tag=theplot0f-20' }),
    Object.freeze({ service: 'Prime Video', nameSuffix: AMAZON_CHANNEL_SUFFIX, url: 'https://www.amazon.com/gp/video/storefront/subscription/default?tag=theplot0f-20' }),
  ]),
  AU: Object.freeze([
    Object.freeze({ service: 'Prime Video', providerIds: PRIME_VIDEO_IDS, url: 'https://www.primevideo.com/?tag=theplot0c-22' }),
    Object.freeze({ service: 'Prime Video', nameSuffix: AMAZON_CHANNEL_SUFFIX, url: 'https://www.primevideo.com/?tag=theplot0c-22' }),
  ]),
});

const httpsUrl = (value) => {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' ? url.toString() : null;
  } catch {
    return null;
  }
};

/** The add-on's own name from a "<Service> Amazon Channel" style provider name, or null. */
function addOnName(providerName, suffix) {
  const name = typeof providerName === 'string' ? providerName.trim() : '';
  if (!name.toLowerCase().endsWith(suffix.toLowerCase())) return null;
  const base = name.slice(0, name.length - suffix.length).trim();
  return base || null;
}

/**
 * The sign-up link for one offer chip, or null when the chip should keep its
 * usual JustWatch link.
 *
 * @param {{
 *   offer: {providerId?: number|string, provider_id?: number|string, providerName?: string, provider_name?: string}|null|undefined,
 *   region: string|null|undefined,
 *   catalog?: Record<string, ReadonlyArray<SignupService>>,
 * }} args `offer` is a display offer (offersFromTmdb on web; iPhone's
 *   snake_case copy works too).
 * @returns {SignupLink|null}
 */
export function signupLinkFor({ offer, region, catalog = SIGNUP_SERVICES }) {
  if (!offer) return null;
  const services = (region && catalog[region]) || [];
  const providerId = Number(offer.providerId ?? offer.provider_id);
  const providerName = offer.providerName ?? offer.provider_name;
  for (const entry of services) {
    let service = null;
    let via = null;
    if (entry.providerIds?.includes(providerId)) {
      service = entry.service;
    } else if (entry.nameSuffix) {
      service = addOnName(providerName, entry.nameSuffix);
      via = entry.service;
    }
    if (!service) continue;
    const url = httpsUrl(entry.url);
    return url ? { service, via, opens: entry.service, providerId, url } : null;
  }
  return null;
}

/**
 * Properties for signup_link_clicked, built here so web and iPhone send the
 * same shape.
 *
 * @param {{link: SignupLink, tmdbId: number|string, mediaType: string, region: string|null|undefined}} args
 */
export function signupLinkClickProps({ link, tmdbId, mediaType, region }) {
  return {
    service: link.service,
    provider_id: link.providerId,
    tmdb_id: Number(tmdbId),
    media_type: mediaType,
    region: region || null,
  };
}
