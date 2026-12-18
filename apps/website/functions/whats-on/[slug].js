// /whats-on/<slug>
import { whatsOn } from '../_lib/whats-on.js';

export async function onRequest({ request, params, waitUntil, env }) {
  const slug = Array.isArray(params.slug) ? params.slug[0] : params.slug;
  return whatsOn(request, slug, waitUntil, env);
}
