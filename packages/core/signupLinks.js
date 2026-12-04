/**
 * Affiliate sign-up links for streaming services. Tapping a subscription
 * offer's chip in Where to watch opens a "Sign up for <service>" pop-up in
 * place of the JustWatch page, when this module has a link for it.
 *
 * A sign-up link goes to the service's own sign-up page, never to a title, so
 * it cannot open the wrong film. It is offered only for a service the title is
 * on by subscription, and only to someone who has picked their services in
 * settings and did not pick this one: anyone who has not picked services might
 * already subscribe, and an offer to sign up for what you already pay for is
 * noise. Links never change which services Where to watch lists or their order
 * (the Terms promise that), so this module only reads offers; it never filters
 * or sorts them.
 *
 * Adding a service once its affiliate program has approved Plot:
 * - `url` is the tracking link the affiliate network issued (Impact, CJ,
 *   Amazon Associates, ...), copied as is. It is public: it ends up in the page.
 * - `providerIds` are TMDB watch-provider ids taken from a real TMDB response
 *   (`/watch/providers/movie?watch_region=US` and the `tv` equivalent), never
 *   typed from memory. List every id TMDB uses for the service (a base plan and
 *   an ad-free plan are often separate providers), so someone who picked either
 *   one is never offered the other.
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

/**
 * Approved programs by region. Empty until a program approves Plot, so nothing
 * shows until then.
 * @type {Readonly<Record<string, ReadonlyArray<SignupService>>>}
 */
export const SIGNUP_SERVICES = Object.freeze({
  US: Object.freeze([]),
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
 *   streamingProviders: Array<{id?: number|string}>|null|undefined,
 *   region: string|null|undefined,
 *   catalog?: Record<string, ReadonlyArray<SignupService>>,
 * }} args `offer` is a display offer (offersFromTmdb on web; iPhone's
 *   snake_case copy works too). `streamingProviders` is the viewer's
 *   `profile.streaming_providers`.
 * @returns {SignupLink|null}
 */
export function signupLinkFor({ offer, streamingProviders, region, catalog = SIGNUP_SERVICES }) {
  if (offer?.offerType !== 'Subscription') return null;
  const services = (region && catalog[region]) || [];
  if (services.length === 0) return null;
  const mine = new Set((streamingProviders || [])
    .map((p) => Number(p?.id))
    .filter((id) => Number.isFinite(id) && id > 0));
  if (mine.size === 0) return null;

  const providerId = Number(offer.providerId ?? offer.provider_id);
  const entry = services.find((s) => s.providerIds.includes(providerId));
  if (!entry || entry.providerIds.some((id) => mine.has(id))) return null;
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
