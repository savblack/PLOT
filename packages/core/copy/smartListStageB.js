// The Smart lists page and its "New smart list" dialog (Stage B; Figma
// "Web / Smart lists", "Web / New smart list" and their phone frames).
// Shared by web and iPhone. A string another catalog module already owns is
// read from there.

import { APP_SHELL } from './appShell.js';
import { COLLABORATIVE_LISTS } from './collaborativeLists.js';
import { COMMON } from './common.js';
import { CUSTOM_LISTS } from './customLists.js';
import { FOR_YOU } from './forYou.js';
import { LIBRARY_STAGE_B } from './libraryStageB.js';
import { SMART_LISTS } from './smartLists.js';
import { TONIGHT_PICKER } from './tonightPicker.js';

export const SMART_LIST_STAGE_B = {
  title: SMART_LISTS.section,
  back: COMMON.back,
  intro: 'Lists that fill themselves from rules you set.',
  newSmartList: SMART_LISTS.newSmartList,
  openList: LIBRARY_STAGE_B.openList,
  newCount: SMART_LISTS.newCount,
  loading: 'Loading your smart lists',
  empty: { title: 'No smart lists yet', body: SMART_LISTS.sectionNote },
  // Smart lists are Premium: a Free viewer can build rules and see the count.
  premium: {
    title: 'Smart lists are part of Premium',
    body: 'Set your rules and see what they find. Premium keeps the list filled.',
    pill: APP_SHELL.premium,
    open: COMMON.seePremium,
  },

  // ── The dialog ──
  name: 'Name',
  showMe: 'Show me',
  // What each rule row is called. Rules not named here keep the label their
  // choices already have (Genres, Released, Length and so on).
  ruleLabels: { mediaType: FOR_YOU.mediaLabel, source: 'From', onlyServices: 'Where to watch' },
  servicesValue: TONIGHT_PICKER.summary.services,
  change: SMART_LISTS.ruleMenu,
  addRule: SMART_LISTS.addRule,
  removeRule: SMART_LISTS.removeRule,
  hideWatched: SMART_LISTS.hideWatched,
  /** TMDB's reported total for the rules (an upper bound when two queries
   * merge), so it can run to five or six figures: grouped for reading.
   * @param {number} n */
  matchNow: (n) => (n === 1 ? '1 title matches right now' : `${Number(n).toLocaleString('en-US')} titles match right now`),
  counting: SMART_LISTS.counting,
  countFailed: SMART_LISTS.countFailed,
  countSource: SMART_LISTS.liveCountSource,
  note: SMART_LISTS.intro,
  create: COLLABORATIVE_LISTS.create.create,
  creating: SMART_LISTS.creating,
  couldNotSave: SMART_LISTS.couldNotSave,
  duplicate: CUSTOM_LISTS.duplicateName,
};
