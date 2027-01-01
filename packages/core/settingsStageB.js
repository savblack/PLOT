// Settings (Stage B): which cards and rows the page shows, and where each
// part of the address leads. DOM-free, so web (SettingsStageB.jsx) and iPhone
// can draw the same page. Nothing here saves anything: the rows are named,
// and the app decides what a tap does with the saves Settings already has.
import { APP_HINTS } from './copy/appHints.js';
import { SETTINGS_STAGE_B } from './copy/settingsStageB.js';
import { SETTINGS_VIEW } from './copy/settingsView.js';
import { regionName } from './regions.js';
import { PEOPLE } from './copy/people.js';
import { DISCOVER_VIEW } from './copy/discoverView.js';
import { PLANS_PAGE } from './copy/plansPage.js';
import { PERSON_ALERTS_ENABLED } from './features.js';

const C = SETTINGS_STAGE_B;

/**
 * The sections down the left on desktop, in order. The ids are the live
 * Settings section ids (SETTINGS_VIEW.page.sections), so /settings?section=…
 * links written before Stage B still open the right place.
 * @typedef {'account' | 'viewing' | 'connections' | 'billing' | 'privacy' | 'help'} SettingsSectionId
 * @type {ReadonlyArray<{ id: SettingsSectionId, label: string }>}
 */
export const SETTINGS_STAGE_B_SECTIONS = Object.freeze(
  /** @type {SettingsSectionId[]} */ (['account', 'viewing', 'connections', 'billing', 'privacy', 'help'])
    .map(id => Object.freeze({ id, label: C.sections[id] })),
);

/**
 * The section an address names. Anything unknown is Account.
 * @param {string | null | undefined} value the `section` query parameter
 * @returns {SettingsSectionId}
 */
export function settingsStageBSection(value) {
  return SETTINGS_STAGE_B_SECTIONS.find(section => section.id === value)?.id ?? 'account';
}

/**
 * What the panel shows:
 * - `home`: the new cards (Account on desktop, every card on a phone).
 * - `imports`: Import your history, with Export under it.
 * - `live`: the Settings section as it is today, inside the new page. The new
 *   frames draw Account and Your data only; everything else Settings does
 *   stays reachable this way. `all` asks for it on a section the frames do
 *   draw (the full Profile & account page, or Connections).
 *
 * @param {{ section: SettingsSectionId, all?: boolean }} at
 * @returns {'home' | 'imports' | 'live'}
 */
export function settingsStageBMode({ section, all = false }) {
  if (all) return 'live';
  if (section === 'account') return 'home';
  if (section === 'connections') return 'imports';
  return 'live';
}

/**
 * The address for a section. Account on its own is plain /settings.
 * @param {SettingsSectionId} section
 * @param {{ all?: boolean }} [options]
 * @returns {string}
 */
export function settingsStageBPath(section, { all = false } = {}) {
  const params = new URLSearchParams();
  if (section !== 'account' || all) params.set('section', section);
  if (all) params.set('all', '1');
  const query = params.toString();
  return query ? `/settings?${query}` : '/settings';
}

/**
 * The page title on a phone, where one screen shows at a time.
 * @param {{ section: SettingsSectionId, all?: boolean }} at
 * @returns {string}
 */
export function settingsStageBPhoneTitle(at) {
  const mode = settingsStageBMode(at);
  if (mode === 'home') return C.title;
  if (mode === 'imports') return C.imports.title;
  return C.sections[at.section];
}

/**
 * @typedef {object} SettingsStageBRow
 * @property {string} id
 * @property {'value' | 'switch' | 'action' | 'danger' | 'text'} kind  value: label,
 *   value and chevron. switch: label and a switch. action: label and chevron.
 *   danger: the same in the danger red. text: label and value, nothing to tap.
 * @property {string} label
 * @property {string} [value]
 * @property {string} [note]      a line under the row
 * @property {boolean} [checked]  switch only
 * @property {boolean} [disabled]
 * @property {'phone' | 'desktop'} [only]  drawn at one width only
 *
 * @typedef {object} SettingsStageBGroup
 * @property {string} id
 * @property {string} title
 * @property {boolean} [danger]
 * @property {'phone' | 'desktop'} [only]  every row in it is for one width
 * @property {SettingsStageBRow[]} rows
 */

/** A group with nothing in it is dropped; one whose rows are all for one width is marked for it. */
function finish(groups) {
  return groups
    .map(group => ({ ...group, rows: group.rows.filter(Boolean) }))
    .filter(group => group.rows.length > 0)
    .map(group => {
      const widths = new Set(group.rows.map(row => row.only ?? 'both'));
      return widths.size === 1 && !widths.has('both') ? { ...group, only: group.rows[0].only } : group;
    });
}

/**
 * The line under Manage subscription when something needs the person's eye: a
 * failed payment, or a cancellation that is scheduled. The live Settings shows
 * the same two lines above its Manage button; otherwise nothing.
 * @param {{ status?: string | null, cancelAtPeriodEnd?: boolean | null } | null | undefined} billing  the get_my_billing_status read
 * @returns {string | null}
 */
export function billingNote(billing) {
  if (billing?.status === 'past_due' || billing?.status === 'unpaid') return SETTINGS_VIEW.premium.paymentNeedsAttention;
  if (billing?.cancelAtPeriodEnd) return SETTINGS_VIEW.premium.cancellationScheduled;
  return null;
}

/**
 * The cards on the first Settings screen. A phone shows them all in one list
 * (Figma "Mobile / Settings"); desktop shows Account, Preferences and Danger
 * zone, with the rest behind the list on the left ("Web / Settings").
 *
 * A row is left out when there is nothing behind it for this account:
 * - What you track: only for a free account that has chosen what it keeps.
 * - Manage subscription: only with a Stripe subscription to manage.
 * - See what you get: not for a member, who already has it. An account in its
 *   14 days is not a member and still sees it, as it still sees Go Premium
 *   (goPremiumLink.js).
 *
 * @param {object} state
 * @param {string} [state.email]
 * @param {string | null} [state.region]       the profile's region code
 * @param {'light' | 'dark' | 'system'} [state.themeMode]
 * @param {{ name: string, canChange: boolean, changeFrom?: string | null } | null} [state.track]
 * @param {boolean} [state.isPremium]  a member (billing's isPremium, not the profile badge)
 * @param {boolean} [state.canManage]
 * @param {boolean} [state.billingBusy]
 * @param {string | null} [state.billingNote]  billingNote(): shown under Manage subscription
 * @param {boolean} [state.themesHint]  appHints.js themesHintShows: "Try themes" under Appearance
 * @param {{ count: number, premium: boolean } | null} [state.following]  the actors and directors
 *   followed: the row shows how many, or "Premium" for a Free account that follows nobody
 *   (it opens the upgrade sheet). Left out while PERSON_ALERTS_ENABLED is off.
 * @returns {SettingsStageBGroup[]}
 */
export function settingsStageBGroups({ email = '', region = null, themeMode = 'system', track = null, isPremium = false, canManage = false, billingBusy = false, billingNote: note = null, themesHint = false, following = null } = {}) {
  // themesHint: every theme is open in the 14 days and Themes has not been
  // opened yet (appHints.js themesHintShows), so the row says so.
  const appearance = (only) => ({
    id: 'appearance', kind: 'value', label: C.rows.appearance,
    value: SETTINGS_VIEW.appearance.modes[themeMode] ?? SETTINGS_VIEW.appearance.modes.system,
    ...(themesHint ? { note: APP_HINTS.tryThemes } : {}),
    only,
  });
  const more = (id, only) => ({ id: `more-${id}`, kind: 'action', label: C.moreSections[id], only });
  return finish([
    {
      id: 'account',
      title: C.groups.account,
      rows: [
        { id: 'email', kind: 'value', label: C.rows.email, value: email },
        { id: 'region', kind: 'value', label: C.rows.region, value: regionName(region) },
        // Appearance sits with Account on desktop and with Preferences on a phone, as drawn.
        appearance('desktop'),
      ],
    },
    {
      id: 'preferences',
      title: C.groups.preferences,
      rows: [
        appearance('phone'),
        // Customize Home is opened from Settings on both apps (Savannah, 30 Dec
        // 2026), not from the foot of Home. A phone-width row: web draws the
        // one list at every width.
        { id: 'customizeHome', kind: 'action', label: DISCOVER_VIEW.customize.title, only: 'phone' },
        track && {
          id: 'track',
          kind: track.canChange ? 'value' : 'text',
          label: C.rows.track,
          value: track.name,
          note: !track.canChange && track.changeFrom ? track.changeFrom : undefined,
        },
        PERSON_ALERTS_ENABLED && following && {
          id: 'following',
          kind: 'value',
          label: PEOPLE.settings.label,
          value: following.premium || following.count > 0 ? PEOPLE.settings.count(following.count) : PLANS_PAGE.premium.name,
        },
      ],
    },
    {
      id: 'data',
      title: C.groups.data,
      rows: [
        { id: 'importFrom', kind: 'action', label: C.rows.importFrom, only: 'phone' },
        { id: 'exportData', kind: 'action', label: C.rows.exportData, only: 'phone' },
      ],
    },
    {
      id: 'premium',
      title: C.groups.premium,
      rows: [
        !isPremium && { id: 'seePremium', kind: 'action', label: C.rows.seePremium, only: 'phone' },
        canManage && { id: 'manage', kind: 'action', label: billingBusy ? C.opening : C.rows.manage, ...(note ? { note } : {}), disabled: billingBusy, only: 'phone' },
      ],
    },
    {
      // Not in the frames: the way to everything Settings does that the new
      // cards do not show yet. Desktop has the list on the left for the other
      // sections, so it only needs the rest of Account.
      id: 'more',
      title: C.groups.more,
      rows: [more('account', 'desktop'), more('viewing', 'phone'), more('billing', 'phone'), more('privacy', 'phone'), more('help', 'phone')],
    },
    {
      id: 'danger',
      title: C.groups.danger,
      danger: true,
      rows: [{ id: 'deleteAccount', kind: 'danger', label: C.rows.deleteAccount }],
    },
  ]);
}

/**
 * The cards as one width draws them: rows meant for the other width are
 * dropped, and so is a card left with nothing in it.
 * @param {SettingsStageBGroup[]} groups
 * @param {'phone' | 'desktop'} width
 * @returns {SettingsStageBGroup[]}
 */
export function settingsStageBForWidth(groups, width) {
  return groups
    .map(group => ({ ...group, rows: group.rows.filter(row => !row.only || row.only === width) }))
    .filter(group => group.rows.length > 0);
}

/**
 * The cards under the import list on Your data ("Web / Imports").
 * @returns {SettingsStageBGroup[]}
 */
export function settingsStageBDataGroups() {
  return finish([
    { id: 'export', title: C.groups.export, rows: [{ id: 'exportData', kind: 'action', label: C.rows.exportData }] },
    // Not in the frames: connected accounts, the calendar feed and each import's history.
    { id: 'more', title: C.groups.more, rows: [{ id: 'more-connections', kind: 'action', label: C.moreSections.connections }] },
  ]);
}

/**
 * Where a "more" row leads: the section as Settings has it today.
 * @param {string} rowId
 * @returns {SettingsSectionId | null}
 */
export function settingsStageBMoreSection(rowId) {
  if (!rowId.startsWith('more-')) return null;
  const id = rowId.slice('more-'.length);
  return SETTINGS_STAGE_B_SECTIONS.find(section => section.id === id)?.id ?? null;
}

/**
 * The summary card on a phone: the name, then "email · Premium".
 * @param {{ name?: string | null, email?: string | null, isPremium?: boolean }} account
 * @returns {{ name: string, line: string }}
 */
export function settingsStageBSummary({ name, email, isPremium = false } = {}) {
  return {
    name: name?.trim() || C.noName,
    line: C.summary(email?.trim() || '', isPremium ? C.planPremium : ''),
  };
}

/**
 * Delete account stays locked until the phrase is typed. Case and the spaces
 * around it do not matter; this is the rule the live confirmation uses.
 * @param {string} typed
 * @param {string} [phrase]
 * @returns {boolean}
 */
export function deletePhraseMatches(typed, phrase = C.deleteAccount.phrase) {
  return String(typed ?? '').trim().toLowerCase() === phrase.toLowerCase();
}
