import { SETTINGS_VIEW } from './copy/settingsView.js';
import { CUSTOM_LOOKS_ENABLED, GUIDE_ENABLED, PUBLIC_PROFILES_ENABLED, SUPPORT_LINK_ENABLED } from './features.js';

// Shared information architecture and selection summaries for web and mobile.
const keywords = {
  // Premium theme names, Ko-fi and the public profile only count while shown.
  account: `name photo avatar username email appearance theme light dark system ${CUSTOM_LOOKS_ENABLED ? 'themes palette accent sage mist blush plum ink ' : ''}digest`,
  // The TV guide's search words only count while the guide is shown.
  viewing: `streaming platforms providers channels ${GUIDE_ENABLED ? 'broadcast guide market ' : ''}country region timezone genres kids alerts notifications mute`,
  connections: 'plex trakt sync import watch history calendar feed ics',
  billing: `premium subscription plan payment invoice checkout${SUPPORT_LINK_ENABLED ? ' support tip ko-fi kofi' : ''}`,
  privacy: `${PUBLIC_PROFILES_ENABLED ? 'public private profile share invite requests invite link ' : ''}blocked accounts export json csv clear lists history delete`,
  help: 'feedback bug support terms privacy policy credits tmdb tvmaze omdb',
};

export const SETTINGS_SECTIONS = Object.entries(SETTINGS_VIEW.page.sections).map(([id, copy]) => ({
  id, ...copy, keywords: keywords[id],
}));

/** @param {string} query */
export function searchSettingsSections(query) {
  const terms = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  return SETTINGS_SECTIONS.filter(section => terms.every(term =>
    `${section.title} ${section.description} ${section.keywords}`.toLowerCase().includes(term)));
}

/**
 * Show at most four saved names; count every remaining selection, including
 * older records missing metadata. Never guess a provider from an opaque id.
 * @param {Array<{name?: string} | string> | null | undefined} items
 * @returns {string}
 */
export function settingsSelectionSummary(items) {
  if (!items?.length) return SETTINGS_VIEW.page.noneSelected;
  const names = items.slice(0, 4).map(item =>
    (typeof item === 'string' ? item : item?.name)?.trim() || SETTINGS_VIEW.page.unnamedSelection);
  return names.join(', ') + (items.length > 4 ? ` ${SETTINGS_VIEW.page.moreSelected(items.length - 4)}` : '');
}
