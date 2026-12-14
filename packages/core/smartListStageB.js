// The Smart lists page and its dialog (Stage B): a smart list as a card with
// its rules in a few words, and the rules as rows of "label, value" the
// dialog draws one under another. Shared by web and iPhone.
//
// What the rules mean, which choices each offers and how one changes is
// smartLists.js; this only says how Stage B lays them out.

import { SMART_LIST_STAGE_B as S } from './copy/smartListStageB.js';
import { SMART_LISTS } from './copy/smartLists.js';
import { normalizeSmartListRules, smartListGenres, smartListRuleChoices, smartListSummary } from './smartLists.js';

/** @typedef {import('./smartLists.js').SmartListRules} SmartListRules */
/** @typedef {import('./smartLists.js').SmartListRuleKey} SmartListRuleKey */
/** @typedef {{ movie?: Array<{id:number,name:string}>, tv?: Array<{id:number,name:string}> }} GenreCatalog */

/** Rows in the order the dialog lists them: what and where from, then the filters. */
const RULE_ORDER = /** @type {SmartListRuleKey[]} */ (['mediaType', 'source', 'genreIds', 'era', 'minScore', 'maxRuntime', 'minMyRating', 'onlyServices']);

/**
 * What a rule row is called: Stage B's own word where it has one (Media,
 * From), otherwise the label the rule's choices already carry.
 * @param {SmartListRuleKey} rule
 * @param {SmartListRules} rules
 * @returns {string}
 */
export function smartListRuleLabel(rule, rules) {
  return /** @type {Record<string, string>} */ (S.ruleLabels)[rule] ?? smartListRuleChoices(rule, rules).label;
}

/**
 * The rules as rows: one per rule that is set. Media and From are always
 * there; a filter only once it has a value, and the services rule only for
 * someone who has saved their services (without them it would match nothing).
 *
 * @param {SmartListRules} rules
 * @param {{ genres?: Array<{id:number,name:string}>, hasServices?: boolean }} [ctx] the genres offered for the rules' media
 * @returns {Array<{ rule: SmartListRuleKey, label: string, value: string }>}
 */
export function smartListRuleRows(rules, { genres = [], hasServices = true } = {}) {
  const rows = [];
  for (const rule of RULE_ORDER) {
    const label = smartListRuleLabel(rule, rules);
    if (rule === 'onlyServices') {
      if (rules.onlyServices && hasServices) rows.push({ rule, label, value: S.servicesValue });
      continue;
    }
    const chosen = smartListRuleChoices(rule, rules, { genres }).choices.filter(choice => choice.selected).map(choice => choice.label);
    if (!chosen.length) continue;
    rows.push({ rule, label, value: chosen.length > 3 ? SMART_LISTS.genreCount(chosen.length) : chosen.join(SMART_LISTS.genreJoin) });
  }
  return rows;
}

/**
 * A smart list as the page's card: its name and its rules in a few words.
 * A list whose stored rules cannot be read has no card.
 *
 * @param {{ id: string, name: string, rules?: any } | null | undefined} list
 * @param {{ catalog?: GenreCatalog | null, newCount?: number }} [ctx] genre names, and how many matches are new since the last visit
 * @returns {{ id: string, name: string, summary: string, newCount: number } | null}
 */
export function smartListCard(list, { catalog = null, newCount = 0 } = {}) {
  const rules = normalizeSmartListRules(list?.rules);
  if (!list?.id || !rules) return null;
  return {
    id: list.id,
    name: list.name,
    summary: smartListSummary(rules, { genres: smartListGenres(catalog ?? {}, rules.mediaType) }),
    newCount: Number.isInteger(newCount) && newCount > 0 ? newCount : 0,
  };
}
