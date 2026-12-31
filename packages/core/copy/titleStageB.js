// The title page for a movie, a show or an anime (Stage B; Figma "Web / Title
// / Movie", "TV" and "Anime" and their phone frames). Shown only. A string another catalog module already owns is read
// from there, never retyped here.

import { COMMON } from './common.js';
import { FOR_YOU } from './forYou.js';
import { FREE_PLAN } from './freePlan.js';
import { HOME_STAGE_B } from './homeStageB.js';
import { MEDIA } from './media.js';
import { MEDIA_ITEM } from './mediaItemPage.js';
import { MEDIA_PANEL } from './mediaPanel.js';
import { ONBOARDING_FLOW } from './onboardingFlow.js';
import { PEOPLE } from './people.js';
import { PLANS_PAGE } from './plansPage.js';
import { PRIVATE_NOTES } from './privateNotes.js';
import { SEARCH_STAGE_B } from './searchStageB.js';
import { TONIGHT_PICKER } from './tonightPicker.js';

const FOOT = MEDIA_PANEL.foot;

export const TITLE_STAGE_B = {
  // Where the buttons that add or change would be, on a title their free plan
  // has made read-only: a line, not a button, that says why.
  readOnly: FREE_PLAN.readOnly.screen,

  // The hero.
  back: COMMON.back,
  share: COMMON.share,
  copied: COMMON.copied,
  more: 'More actions',
  kinds: ONBOARDING_FLOW.pick5.kinds,
  // The facts line: "2022 · 2 seasons · TV-MA", "2023 · 28 episodes · TV-14".
  seasons: TONIGHT_PICKER.seasons,
  episodeCount: (n) => (n === 1 ? '1 episode' : `${n} episodes`),
  factsSeparator: ' · ',

  // Status. "Want to watch" saves it; "I'm watching" starts a show. A movie
  // has no watching state, so its second button says it has been seen.
  want: ONBOARDING_FLOW.pick5.want,
  imWatching: FOOT.imWatching,
  iveWatched: FOOT.iveWatched,
  watching: MEDIA_PANEL.watching,
  watched: MEDIA.watched,
  didntFinish: MEDIA_PANEL.didntFinish,
  markWatched: MEDIA.markWatched,
  statusError: MEDIA_PANEL.couldNotUpdateWatchStatus,
  // The button that opens every status in one menu, and the menu's title
  // (iPhone; Savannah, 26 Dec 2026). The menu's rows are the status words above.
  watchStatus: 'Watch status',
  changeStatus: (current) => `${current}. Change watch status`,
  // The short confirmation after a status is picked.
  statusNotice: {
    want: 'Moved to Want to watch',
    watching: 'Moved to Watching',
    watched: 'Marked watched',
    dnf: "Marked didn't finish",
    clear: 'Status cleared',
  },
  reviewSaved: 'Review saved',
  yourRating: MEDIA_PANEL.yourRating,
  ratingStars: FOOT.ratingStars,
  writeReview: 'Write a review',
  editReview: FOOT.editReview,
  reviewTitle: FOOT.reviewLabel,
  reviewPlaceholder: FOOT.reviewPlaceholder,
  reviewError: MEDIA_PANEL.couldNotSaveReview,
  save: COMMON.save,
  cancel: COMMON.cancel,
  done: COMMON.done,

  // The private note: any title, watched or not, and nobody else can read it.
  addNote: PRIVATE_NOTES.add,
  editNote: PRIVATE_NOTES.edit,
  noteTitle: PRIVATE_NOTES.label,
  notePrivacy: PRIVATE_NOTES.privacy,
  notePlaceholder: PRIVATE_NOTES.placeholder,
  noteSave: PRIVATE_NOTES.save,
  noteTooLong: PRIVATE_NOTES.tooLong,
  noteReload: PRIVATE_NOTES.reload,
  // The two boxes side by side, review then note (titleWritingBoxes). An
  // empty box says why, so neither one ever reads as missing.
  reviewBoxTitle: 'Your review',
  // Who can read a review follows the profile's own setting.
  reviewAudiencePublic: FOOT.reviewAudiencePublic,
  reviewAudiencePrivate: FOOT.reviewAudiencePrivate,
  reviewEmpty: FOOT.reviewEmpty,
  reviewNeedsWatched: "Mark it watched or didn't finish to write a review.",
  reviewNone: 'No review yet.',
  noteEmpty: PRIVATE_NOTES.placeholder,
  noteNone: 'No private note yet.',
  noteLoading: PRIVATE_NOTES.loading,
  noteLoadError: PRIVATE_NOTES.loadError,
  // What is left of the limit, for a screen reader: "120 characters left".
  charactersLeft: (n) => (n === 1 ? '1 character left' : `${n} characters left`),

  // The trailer.
  trailer: MEDIA_PANEL.trailerFallback,
  playTrailer: 'Play trailer',

  // The "more" menu.
  addToList: MEDIA.addToList,
  removeFromWatchlist: MEDIA.removeFromWatchlist,
  clearStatus: MEDIA_PANEL.clearStatus,
  listsEmpty: 'No lists yet. Make one in Library, under Lists.',
  listsError: 'Could not update that list. Please try again.',

  // The Cast row: faces that open the person, each with a Follow badge.
  cast: 'Cast',

  // The Details table (a movie).
  details: 'Details',
  detailRows: { director: PEOPLE.director, runtime: 'Runtime', released: MEDIA.released },

  // Where to watch. Chips are plain labels; TMDB gives no prices.
  whereToWatch: MEDIA_PANEL.whereToWatch,
  onYourServices: TONIGHT_PICKER.shelves.services,
  otherServices: 'Other services',
  streaming: 'Streaming',
  rentOrBuy: 'Rent or buy',
  included: PLANS_PAGE.comparison.included,
  airsOn: 'Airs on',
  inTheaters: MEDIA.inCinemas,
  noOffers: (region) => (region ? `Not streaming in ${region} yet.` : 'Not streaming yet.'),
  // TMDB's terms ask for JustWatch to be credited where its data is shown.
  // Same wording as the public title page (supabase/functions/title-page).
  watchSource: 'Availability from JustWatch via TMDB. Changes over time.',
  // A chip that opens a sign-up link says where it goes.
  signUpChip: (service) => `${service}, sign up`,

  // Episodes.
  episodes: 'Episodes',
  allEpisodes: 'All episodes',
  seasonLabel: MEDIA_PANEL.seasonLabel,
  chooseSeason: MEDIA_PANEL.chooseSeason,
  upNext: MEDIA_PANEL.upNext,
  episodeNumber: (n) => `E${n}`,
  episodeName: MEDIA_PANEL.episodeRatingsEpisode,
  episodeMeta: (date, minutes) => [date, minutes ? MEDIA_PANEL.episodeRuntime(minutes) : ''].filter(Boolean).join(' · '),
  markEpisode: (n) => `Mark episode ${n} watched`,
  unmarkEpisode: (n) => `Mark episode ${n} unwatched`,
  episodesError: MEDIA_PANEL.episodesLoadError,
  noEpisodes: MEDIA_PANEL.noEpisodesAvailable,
  episodeRatings: MEDIA_PANEL.episodeRatingsTitle,

  // More like this.
  moreLikeThis: MEDIA_PANEL.moreLikeThis,
  alsoAs: MEDIA_ITEM.alsoAsHeading,
  seeAll: MEDIA.seeAll,
  showLess: SEARCH_STAGE_B.showLess,
  cardMeta: SEARCH_STAGE_B.cardMeta,
  open: FOR_YOU.open,
  saveTitle: HOME_STAGE_B.save,
  unsaveTitle: HOME_STAGE_B.unsave,

  loading: 'Loading this title',
  loadError: 'Could not load this title. Check your connection and try again.',
  retry: ONBOARDING_FLOW.seed.retry,
};
