import { getConfig } from './config.js';

const OFFER_TYPES = {
  flatrate: 'Subscription',
  rent: 'Rent',
  buy: 'Buy',
  free: 'Free',
  ads: 'Free with ads',
};

/**
 * Convert TMDB's region bucket into explicit offers. TMDB verifies availability
 * but intentionally does not include provider clickouts or prices.
 *
 * @param {any} regionData
 * @returns {Array<{providerId: number, providerName: string, logoPath: string|null, offerType: string, price: number|null, currency: string|null, providerUrl: string|null}>}
 */
export function offersFromTmdb(regionData = {}) {
  return Object.entries(OFFER_TYPES).flatMap(([key, offerType]) =>
    (regionData?.[key] || []).map((provider) => ({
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

// Set once the server says the partner integration isn't set up.
let partnerNotConfigured = false;

/* ── In-memory cache + in-flight de-dupe for verified availability ────────
   Same idea as the TMDB cache in tmdb.js: catalogue-style data that rarely
   changes, and multiple UI surfaces may request the same title seconds apart.
   Only verified results are cached (null = failure or not-verified, which the
   caller should be allowed to re-check). */
const AVAIL_CACHE_TTL_MS = 2 * 60 * 1000;
const AVAIL_CACHE_MAX = 100;
const availCache = new Map();
const availInFlight = new Map();
const AVAIL_RETRY_STATUSES = new Set([429, 502, 503, 504]);
const AVAIL_RETRY_DELAY_MS = 800;

const availCacheKey = ({ tmdbId, mediaType, region }) => `${tmdbId}:${mediaType}:${region}`;

const availCacheRead = (key) => {
  const hit = availCache.get(key);
  if (!hit) return undefined;
  if (Date.now() - hit.at > AVAIL_CACHE_TTL_MS) { availCache.delete(key); return undefined; }
  availCache.delete(key);
  availCache.set(key, hit);
  return hit.value;
};

const availCacheWrite = (key, value) => {
  availCache.set(key, { at: Date.now(), value });
  while (availCache.size > AVAIL_CACHE_MAX) {
    availCache.delete(availCache.keys().next().value);
  }
};

/** Tests only: forget a "not configured" answer and drop the cache. */
export function _resetVerifiedAvailability() {
  partnerNotConfigured = false;
  availCache.clear();
  availInFlight.clear();
}

/**
 * Fetch partner-verified offers by immutable TMDB id. Returns null when the
 * partner integration is not configured or temporarily unavailable so callers
 * can retain the verified TMDB availability display without fabricating prices.
 *
 * Results are cached for AVAIL_CACHE_TTL_MS, and concurrent callers for the
 * same title share one in-flight request. Transient errors (429/5xx/network)
 * get one retry with a short delay.
 *
 * @param {{tmdbId: number|string, mediaType: 'movie'|'tv', region: string}} args
 */
export async function fetchVerifiedAvailability({ tmdbId, mediaType, region }) {
  const { watchAvailabilityUrl } = getConfig();
  if (!watchAvailabilityUrl || !tmdbId || !region || partnerNotConfigured) return null;

  const key = availCacheKey({ tmdbId, mediaType, region });
  const cached = availCacheRead(key);
  if (cached !== undefined) return cached;

  const pending = availInFlight.get(key);
  if (pending) return pending;

  const request = _fetchAvailabilityNetwork({ tmdbId, mediaType, region })
    .then((result) => {
      if (result !== null) availCacheWrite(key, result);
      return result;
    })
    .finally(() => { availInFlight.delete(key); });

  availInFlight.set(key, request);
  return request;
}

/** @param {{tmdbId: number|string, mediaType: 'movie'|'tv', region: string}} args */
async function _fetchAvailabilityNetwork({ tmdbId, mediaType, region }) {
  const { watchAvailabilityUrl, supabaseAnonKey } = getConfig();
  const target = new URL(watchAvailabilityUrl);
  target.searchParams.set('tmdb_id', String(tmdbId));
  target.searchParams.set('media_type', mediaType);
  target.searchParams.set('region', region);
  const headers = supabaseAnonKey ? { Authorization: `Bearer ${supabaseAnonKey}`, apikey: supabaseAnonKey } : {};

  for (let attempt = 0; attempt <= 1; attempt++) {
    try {
      const response = await fetch(target, { headers });
      if (!response.ok) {
        // 503 with `configured: false` means the server has no partner token
        // (the JustWatch partner API is paid and not in use), and won't for the
        // rest of the visit. Stop asking.
        if (response.status === 503) {
          const body = await response.json().catch(() => null);
          if (body?.configured === false) { partnerNotConfigured = true; return null; }
        }
        if (AVAIL_RETRY_STATUSES.has(response.status) && attempt === 0) {
          await new Promise(r => setTimeout(r, AVAIL_RETRY_DELAY_MS));
          continue;
        }
        return null;
      }
      const data = await response.json();
      return data?.title_verified === true && Array.isArray(data.offers) ? data : null;
    } catch {
      if (attempt === 0) {
        await new Promise(r => setTimeout(r, AVAIL_RETRY_DELAY_MS));
        continue;
      }
      return null;
    }
  }
  return null;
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
