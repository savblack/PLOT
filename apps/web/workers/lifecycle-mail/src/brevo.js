/**
 * The four Brevo calls the lifecycle run makes, and a count of how many
 * requests it has spent. A Worker on Cloudflare's free plan may make 50
 * outside requests per run, so the run stops sending before it reaches that
 * rather than dying halfway through a send.
 *
 * Errors carry the status only, never the response body, so an address Brevo
 * echoes back cannot reach the logs.
 */
const API = 'https://api.brevo.com/v3';

/**
 * @param {{ apiKey: string, fetchImpl?: typeof fetch }} options
 */
export function brevoClient({ apiKey, fetchImpl = fetch }) {
  let requests = 0;
  const headers = { 'api-key': apiKey.trim(), 'Content-Type': 'application/json', Accept: 'application/json' };

  async function call(method, path, body, label = path.split('?')[0]) {
    requests += 1;
    const res = await fetchImpl(`${API}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!res.ok) {
      await res.body?.cancel();
      const hint = res.status === 401 ? ' (BREVO_API_KEY is not a live Brevo key)' : '';
      throw new Error(`Brevo ${method} ${label} answered ${res.status}${hint}`);
    }
    return res.status === 204 ? null : res.json().catch(() => null);
  }

  return {
    /** How many Brevo requests this run has made. */
    get requests() { return requests; },

    /** The contact attributes that exist. Brevo silently drops a value for one that does not. */
    async attributeNames() {
      const data = await call('GET', '/contacts/attributes');
      return new Set((data?.attributes ?? []).map((attribute) => attribute.name));
    },

    /** One page of a list's contacts, newest first. */
    async listPage(listId, { limit, offset }) {
      const data = await call('GET', `/contacts/lists/${listId}/contacts?limit=${limit}&offset=${offset}&sort=desc`);
      return { contacts: data?.contacts ?? [], count: Number(data?.count ?? 0) };
    },

    /**
     * One transactional send of a stored template. `params` fills the
     * template's {{ params.X }} tags (the footer's Unsubscribe link);
     * `headers` carries List-Unsubscribe.
     */
    async sendTemplate({ templateId, email, tag, params, headers }) {
      await call('POST', '/smtp/email', { templateId, to: [{ email }], tags: [tag], params, headers });
    },

    /** Set attributes on an existing contact. */
    async setAttributes(email, attributes) {
      await call('PUT', `/contacts/${encodeURIComponent(email)}`, { attributes }, '/contacts/<email>');
    },
  };
}
