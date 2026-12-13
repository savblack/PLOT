/**
 * Apply editorial phrasing replacements to a marketing_posts.copy.page_body
 * array. Pure helper, so tests do not need a database.
 *
 * An empty `proposed` value deletes `current` (used when a leaked internal
 * sentence should come out entirely).
 *
 * @param {string[] | null | undefined} pageBody
 * @param {{ current: string, proposed: string }[]} replacements
 * @returns {{ page_body: string[], applied: { current: string, proposed: string }[], missing: { current: string, proposed: string }[] }}
 */
export function applyPhrasingRewrites(pageBody, replacements) {
  const next = Array.isArray(pageBody) ? pageBody.map((block) => String(block)) : [];
  const applied = [];
  const missing = [];
  for (const rep of replacements) {
    const current = String(rep.current || '');
    const proposed = String(rep.proposed ?? '');
    if (!current) continue;
    let found = false;
    for (let i = 0; i < next.length; i += 1) {
      if (next[i].includes(current)) {
        next[i] = next[i].split(current).join(proposed).replace(/[ \t]{2,}/g, ' ').replace(/[ \t]+\n/g, '\n').trimEnd();
        found = true;
      }
    }
    if (found) applied.push({ current, proposed });
    else missing.push({ current, proposed });
  }
  return { page_body: next, applied, missing };
}
