// /whats-on (index)
import { whatsOn } from './_lib/whats-on.js';

export async function onRequest({ request, waitUntil, env }) {
  return whatsOn(request, null, waitUntil, env);
}
