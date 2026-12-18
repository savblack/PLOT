import { DurableObject } from 'cloudflare:workers';
import { grant } from './policy.js';

// One instance, named 'site', counts every database request title pages make.
// The count lives in memory only: nothing is written to storage, so it uses
// no Durable Object storage allowance. If Cloudflare evicts the object after
// it goes idle the count starts again, which only happens when load is low.
/** @extends {DurableObject<Env>} */
export class DbBudget extends DurableObject {
  /** @type {{ start: number, used: number } | null} */
  state = null;

  take() {
    const result = grant(this.state, Date.now());
    this.state = result.state;
    return { granted: result.granted, retryAfter: result.retryAfter };
  }
}

const json = (body, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });

async function hashed(ip) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(ip));
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export default {
  /** @param {Request} request @param {Env} env */
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (request.method !== 'POST') return new Response(null, { status: 404 });
    // No route, workers.dev endpoint or preview URL: only the website's
    // service binding can reach this Worker.
    if (pathname === '/visitor') {
      const ip = request.headers.get('x-plot-client-ip');
      if (!ip || ip.length > 45 || !/^[0-9a-f:.]+$/i.test(ip)) return json({ error: 'Client address unavailable' }, 400);
      try {
        const { success } = await env.VISITOR_LIMIT.limit({ key: await hashed(ip) });
        return json({ allowed: success });
      } catch {
        return json({ error: 'Rate limit unavailable' }, 503);
      }
    }
    if (pathname === '/budget') {
      try {
        return json(await env.DB_BUDGET.getByName('site').take());
      } catch {
        return json({ error: 'Budget unavailable' }, 503);
      }
    }
    return new Response(null, { status: 404 });
  },
};
