/**
 * Affiliate sign-up links for streaming services. Tapping a Where to watch
 * chip for a service this module has a link for opens a "Sign up for
 * <service>" pop-up in place of the JustWatch page.
 *
 * A sign-up link goes to the service's own sign-up page, never to a title, so
 * it cannot open the wrong film. It is offered on every chip of that service
 * (subscription, with ads, free with ads) but never on a rent or buy offer, and
 * to everyone, whether or not they picked the service in settings: Savannah
 * chose that on 2026-12-04, as picked services are often incomplete. Links
 * never change which services Where to watch lists or their order (the Terms
 * promise that), so this module only reads offers; it never filters or sorts
 * them.
 *
 * Adding a service once its affiliate program has approved Plot:
 * - `url` is the tracking link the affiliate network issued (Impact, CJ,
 *   Amazon Associates, ...), copied as is. It is public: it ends up in the page.
 * - `providerIds` are TMDB watch-provider ids taken from a real TMDB response
 *   (`/watch/providers/movie?watch_region=US` and the `tv` equivalent), never
 *   typed from memory. List every id TMDB uses for the service (a base plan, an
 *   ad plan and a free-with-ads tier are often separate providers), so every
 *   chip for it opens the pop-up.
 * - Key the entry by the region the program pays for. Most only pay for US
 *   sign-ups.
 *
 * @typedef {Object} SignupService
 * @property {string} service Display name, as the service writes it.
 * @property {number[]} providerIds TMDB watch-provider ids for this service.
 * @property {string} url The affiliate network's sign-up link.
 *
 * @typedef {Object} SignupLink
 * @property {string} service
 * @property {number} providerId The TMDB provider id of the offer it was matched to.
 * @property {string} url
 */

// Prime Video's TMDB provider ids, from /watch/providers/{movie,tv} on
// 2026-12-04: 9 is Amazon Prime Video in the US, 119 in Australia, 2100 is
// Amazon Prime Video with Ads in both, and 613 is Amazon Prime Video Free with
// Ads (US). Not included: 10 (Amazon Video, rent and buy, a different store),
// 1898 (Amazon MX Player) and the "... Amazon Channel" add-ons, which are other
// services sold through Prime.
const PRIME_VIDEO_IDS = Object.freeze([9, 119, 2100, 613]);

/**
 * Approved programs by region. A region with no entry shows nothing.
 *
 * Amazon Associates (US store theplot0f-20, Australian store theplot0c-22).
 * Each link goes to the bounty home page in that store's rate table; a sign-up
 * pays only when it starts from that page:
 * - US: amazon.com/prime, the Prime free trial or paid sign-up bounty ($12 on
 *   2026-12-04). Prime includes Prime Video, and this pays more than the
 *   Prime Video storefront bounty ($2) for the same sign-up.
 * - AU: primevideo.com, the Prime Video free trial bounty (A$4).
 * @type {Readonly<Record<string, ReadonlyArray<SignupService>>>}
 */
export const SIGNUP_SERVICES = Object.freeze({
  US: Object.freeze([
    Object.freeze({ service: 'Prime Video', providerIds: PRIME_VIDEO_IDS, url: 'https://www.amazon.com/prime?tag=theplot0f-20' }),
  ]),
  AU: Object.freeze([
    Object.freeze({ service: 'Prime Video', providerIds: PRIME_VIDEO_IDS, url: 'https://www.primevideo.com/?tag=theplot0c-22' }),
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

/**
 * The sign-up link for one offer chip, or null when the chip should keep its
 * usual JustWatch link.
 *
 * @param {{
 *   offer: {providerId?: number|string, provider_id?: number|string, offerType?: string}|null|undefined,
 *   region: string|null|undefined,
 *   catalog?: Record<string, ReadonlyArray<SignupService>>,
 * }} args `offer` is a display offer (offersFromTmdb on web; iPhone's
 *   snake_case copy works too).
 * @returns {SignupLink|null}
 */
export function signupLinkFor({ offer, region, catalog = SIGNUP_SERVICES }) {
  if (!offer || offer.offerType === 'Rent' || offer.offerType === 'Buy') return null;
  const services = (region && catalog[region]) || [];
  const providerId = Number(offer.providerId ?? offer.provider_id);
  const entry = services.find((s) => s.providerIds.includes(providerId));
  if (!entry) return null;
  const url = httpsUrl(entry.url);
  return url ? { service: entry.service, providerId, url } : null;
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
