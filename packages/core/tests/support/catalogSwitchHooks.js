// Module-loading hooks for forceCatalogSwitch (catalogSwitch.js). They run on
// Node's loader thread and rewrite one line of features.js as it is read.
const LINE = /export const MEDIA_CATALOG_ENABLED = (?:true|false);/;
let forced = null;

export function initialize(data) {
  forced = Boolean(data?.on);
}

export async function load(url, context, nextLoad) {
  const result = await nextLoad(url, context);
  if (forced === null || !url.endsWith('/packages/core/features.js')) return result;
  const source = String(result.source);
  // Fail loudly if the line is ever reworded: a silent miss would leave every
  // forced test running in whichever state features.js happens to be in.
  if (!LINE.test(source)) throw new Error('catalogSwitchHooks: MEDIA_CATALOG_ENABLED line not found in features.js');
  return { ...result, source: source.replace(LINE, `export const MEDIA_CATALOG_ENABLED = ${forced};`) };
}
