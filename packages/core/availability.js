const OFFER_TYPES = {
  flatrate: 'Subscription',
  rent: 'Rent',
  buy: 'Buy',
  free: 'Free',
  ads: 'Free with ads',
};

// Providers Where to watch leaves out. 1898 is Amazon MX Player (from TMDB's
// /watch/providers lists, 2026-12-04): a separate free Amazon app that sat
// beside the Prime Video chips and read as one of them. Savannah asked for it
// to go on 2026-12-04. The public title page hides the same ones: this list is
// bundled into supabase/functions/_shared/signupLinks.generated.js.
export const HIDDEN_PROVIDER_IDS = new Set([1898]);

// TMDB lists a service's ad tiers as providers of their own, each with its own
// id: in the US, "Amazon Prime Video" (9), "Amazon Prime Video with Ads"
// (2100) and "Amazon Prime Video Free with Ads" (613); "Netflix Standard with
// Ads" beside Netflix. Read as separate services, they made Where to watch
// show Prime Video three times. The public title page strips the same suffix
// (supabase/functions/title-page/index.ts, AD_TIER).
const AD_TIER = /\s+(?:free|standard|basic|premium)?\s*with\s+ads$/i;

/**
 * A provider's name without its plan or ad tier, so the tiers of one service
 * read as one. A service that is free with ads by nature ("Pluto TV") keeps
 * its name.
 * @param {unknown} name
 * @returns {string}
 */
export function providerServiceName(name) {
  const full = String(name ?? '').trim();
  return full.replace(AD_TIER, '').trim() || full;
}

/**
 * Offers grouped by service, in the order each service first appears. The
 * offer a group shows is the one under the service's plain name when there is
 * one ("Amazon Prime Video", not "... with Ads"), otherwise the first. `ids`
 * holds every provider id in the group, so a viewer who saved any tier of a
 * service has it.
 * @template {{ providerId: number, providerName: string }} T
 * @param {T[] | null | undefined} offers
 * @returns {Array<{ offer: T, ids: number[] }>}
 */
export function groupOffersByService(offers) {
  /** @type {Array<{ offer: T, ids: number[] }>} */
  const groups = [];
  /** @type {Map<string, number>} */
  const at = new Map();
  for (const offer of offers ?? []) {
    if (!offer) continue;
    const id = Number(offer.providerId);
    const name = String(offer.providerName ?? '');
    const base = providerServiceName(name);
    const key = base ? base.toLowerCase() : `id:${id}`;
    const i = at.get(key);
    if (i === undefined) {
      at.set(key, groups.length);
      groups.push({ offer, ids: [id] });
      continue;
    }
    const group = groups[i];
    if (!group.ids.includes(id)) group.ids.push(id);
    const shown = String(group.offer.providerName ?? '');
    if (shown !== providerServiceName(shown) && name === base) group.offer = offer;
  }
  return groups;
}

/**
 * One offer per service: groupOffersByService without the ids.
 * @template {{ providerId: number, providerName: string }} T
 * @param {T[] | null | undefined} offers
 * @returns {T[]}
 */
export function oneOfferPerService(offers) {
  return groupOffersByService(offers).map((group) => group.offer);
}

/**
 * Convert TMDB's region bucket into explicit offers. TMDB verifies availability
 * but intentionally does not include provider clickouts or prices.
 *
 * @param {any} regionData
 * @returns {Array<{providerId: number, providerName: string, logoPath: string|null, offerType: string, price: number|null, currency: string|null, providerUrl: string|null}>}
 */
export function offersFromTmdb(regionData = {}) {
  return Object.entries(OFFER_TYPES).flatMap(([key, offerType]) =>
    (regionData?.[key] || []).filter((provider) => !HIDDEN_PROVIDER_IDS.has(provider?.provider_id)).map((provider) => ({
      providerId: provider.provider_id,
      providerName: provider.provider_name,
      logoPath: provider.logo_path || null,
      offerType,
      price: null,
      currency: null,
      providerUrl: null,
    }))
  );
}

/** @param {number|null|undefined} price @param {string|null|undefined} currency @param {string} [locale] */
export function formatOfferPrice(price, currency, locale = 'en-AU') {
  if (!Number.isFinite(price) || !currency) return null;
  try {
    return new Intl.NumberFormat(locale, { style: 'currency', currency }).format(price);
  } catch {
    return `${price} ${currency}`;
  }
}

/**
 * The broadcaster(s) a TV series airs on, shaped like provider offers so the
 * same chip can render them. This is the fallback for the Where to Watch
 * section when no streaming offer is known for the viewer's region: a new
 * cable series often has no JustWatch/TMDB availability for weeks, but TMDB
 * always knows the network.
 *
 * @param {any} details TMDB TV details (uses `networks`)
 * @returns {Array<{providerId: number, providerName: string, logoPath: string|null, offerType: string, price: null, currency: null, providerUrl: null}>}
 */
export function networksFromDetails(details) {
  return (details?.networks || [])
    .filter((network) => network && network.name)
    .map((network) => ({
      providerId: network.id,
      providerName: network.name,
      logoPath: network.logo_path || null,
      offerType: 'Network',
      price: null,
      currency: null,
      providerUrl: null,
    }));
}

/** @param {string|null|undefined} region ISO 3166-1 alpha-2, e.g. 'AU' → 'Australia' */
export function regionDisplayName(region) {
  if (typeof region !== 'string' || !/^[A-Z]{2}$/.test(region)) return null;
  try {
    return new Intl.DisplayNames(['en'], { type: 'region' }).of(region) || region;
  } catch {
    return region;
  }
}
