// The profile, the public profile and the share sheet (Stage B; Figma
// "Web / Profile", "Web / Public profile", "Web / Share card" and their phone
// frames). Shared by web and iPhone. A string another catalog module already
// owns is read from there.

import { AUTH_PAGE } from './authPage.js';
import { COMMON } from './common.js';
import { FINISHING_TOUCHES } from './finishingTouches.js';
import { FOR_YOU } from './forYou.js';
import { HOME_STAGE_B } from './homeStageB.js';
import { LIBRARY_STAGE_B } from './libraryStageB.js';
import { MEDIA } from './media.js';
import { ONBOARDING_FLOW } from './onboardingFlow.js';
import { PROFILE_BADGES } from './profileBadges.js';
import { PROFILE_PRIVACY } from './profilePrivacy.js';
import { PUBLIC_PROFILE_PAGE } from './publicProfilePage.js';
import { SETTINGS_VIEW } from './settingsView.js';
import { SHARE_CARDS } from './shareCards.js';
import { SHARING } from './sharing.js';

export const PROFILE_STAGE_B = {
  // The top of the page
  back: COMMON.back,
  settings: SETTINGS_VIEW.page.title,
  premium: PROFILE_BADGES.premium,
  /** @param {string} username */
  handle: (username) => `@${username}`,
  /** @param {string} year */
  joined: (year) => `Joined ${year}`,
  /** @param {number} n */
  followerCount: (n) => `${n} ${n === 1 ? 'follower' : 'followers'}`,
  links: 'Links',

  stats: { watched: MEDIA.watched, followers: PUBLIC_PROFILE_PAGE.followersTitle, following: PUBLIC_PROFILE_PAGE.followingTitle },
  /** @param {string} label @param {number} n */
  openPeople: (label, n) => `${label}: ${n}. See who.`,

  // Buttons beside the name
  editProfile: PUBLIC_PROFILE_PAGE.editProfile,
  share: PUBLIC_PROFILE_PAGE.share,
  shareProfile: PUBLIC_PROFILE_PAGE.shareProfile,
  copied: COMMON.copied,
  follow: PUBLIC_PROFILE_PAGE.follow,
  requestToFollow: PUBLIC_PROFILE_PAGE.requestToFollow,
  following: FINISHING_TOUCHES.friendsSheet.following,
  requested: FINISHING_TOUCHES.friendsSheet.requested,
  joinToFollow: 'Join to follow',
  signIn: AUTH_PAGE.signIn,
  createAccount: SHARING.createAccount,

  // Shelves. Favorites takes its heading from favoriteWords(), so it follows the reader's spelling.
  shelves: {
    lists: PUBLIC_PROFILE_PAGE.lists,
    topMovies: PUBLIC_PROFILE_PAGE.topFilms,
    topTv: PUBLIC_PROFILE_PAGE.topTv,
    recent: PUBLIC_PROFILE_PAGE.watchHistory,
    watching: PUBLIC_PROFILE_PAGE.watching,
    want: PUBLIC_PROFILE_PAGE.wantToWatch,
  },
  seeAll: MEDIA.seeAll,
  /** @param {string} shelf */
  seeAllOf: (shelf) => `${MEDIA.seeAll}: ${shelf}`,
  kindNames: ONBOARDING_FLOW.pick5.kinds,
  /** The small label on a Top 5 cover. @param {number} n */
  rank: (n) => `No. ${n}`,
  /** Under a history cover. @param {string} date */
  watchedOn: (date) => (date ? `${MEDIA.watched} · ${date}` : MEDIA.watched),
  open: FOR_YOU.open,
  save: HOME_STAGE_B.save,
  unsave: HOME_STAGE_B.unsave,
  openList: LIBRARY_STAGE_B.openList,
  listCount: LIBRARY_STAGE_B.listCount,
  closeList: PUBLIC_PROFILE_PAGE.showLess,

  // The Insights row under the buttons: the title, and on the right the
  // watching type the Insights page last worked out (or the Library card's
  // stand-in until it has).
  insights: {
    title: LIBRARY_STAGE_B.page.insights.title,
    open: LIBRARY_STAGE_B.page.insights.open,
    typeUnknown: LIBRARY_STAGE_B.page.insights.typeUnknown,
  },

  // States
  loading: 'Loading profile',
  empty: PUBLIC_PROFILE_PAGE.noPublicTitles,
  lockedTitle: PROFILE_PRIVACY.lockedTitle,
  lockedFollow: PROFILE_PRIVACY.lockedFollow,
  lockedPending: PROFILE_PRIVACY.lockedPending,
  notPublicTitle: PROFILE_PRIVACY.notPublicTitle,
  notPublicBody: PROFILE_PRIVACY.notPublicBody,
  followersTitle: PUBLIC_PROFILE_PAGE.followersTitle,
  followingTitle: PUBLIC_PROFILE_PAGE.followingTitle,
  noFollowersYet: PUBLIC_PROFILE_PAGE.noFollowersYet,
  notFollowingAnyoneYet: PUBLIC_PROFILE_PAGE.notFollowingAnyoneYet,

  // The share sheet
  sheet: {
    titles: { month: 'Share your month', card: SHARE_CARDS.sheetTitle },
    formatLabel: 'Image shape',
    post: SHARE_CARDS.post,
    story: SHARE_CARDS.story,
    previousCard: SHARE_CARDS.previousCard,
    nextCard: SHARE_CARDS.nextCard,
    cardOf: SHARE_CARDS.cardOf,
    /** @param {number} n @param {number} total */
    pager: (n, total) => `${n} of ${total}`,
    loading: SHARE_CARDS.loadingCards,
    locked: SHARE_CARDS.locked,
    copyLink: SETTINGS_VIEW.calendarFeed.copyLink,
    saveImage: 'Save image',
    share: SHARE_CARDS.share,
    working: SHARE_CARDS.working,
    linkCopied: 'Link copied.',
    linkFailed: 'Could not copy the link.',
    imageCopied: SHARE_CARDS.copied,
    imageSaved: SHARE_CARDS.downloaded,
    imageSavedInstead: 'Saved the image so you can add it to your post.',
    failed: SHARE_CARDS.failed,
  },
};
