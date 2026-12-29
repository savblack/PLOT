import { useState } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { expect, userEvent, within } from 'storybook/test';
import TitleStageBView, { TitleListsDialog } from '../components/stageB/TitleStageBView.jsx';
import { TITLE_STAGE_B } from '@plot/core/copy/titleStageB.js';
import {
  episodeTickPlan, splitTitleOffers, titleCast, titleDetailRows, titleEpisodeRows, titleFacts, titleSeasonNumbers, titleStageBKind, titleStatus, titleWritingBoxes,
} from '@plot/core/titleStageB.js';
import { nextRating } from '@plot/core/ratings.js';
import EpisodeAlertsView from '../components/EpisodeAlertsView.jsx';
import { StreamingArrivalAskView } from '../components/StreamingArrivalAsk.jsx';
import ConfirmModal from '../components/ConfirmModal.jsx';
import { AFFILIATE_LEAVE } from '@plot/core/copy/affiliateLeave.js';
import { COMMON } from '@plot/core/copy/common.js';
import { figma } from './figma.js';

// The title page for a movie, a show and an anime. Everything is
// made up: the ids are negative because they are not TMDB ids, and there is
// no artwork, so the hero is plain charcoal and each cover shows its title
// the way the Figma placeholders do. Nothing is saved and nothing is fetched.
const T = TITLE_STAGE_B;
// A card is named "Open X", then the words it also shows ("Open X, Movie"; WCAG 2.5.3).
const opens = (title) => new RegExp(`^${T.open(title).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(,|$)`);

const FILM = {
  id: -1, title: 'Salt Flats', release_date: '2024-03-01', runtime: 166, status: 'Released', original_language: 'en',
  genres: [{ id: 878, name: 'Sci-Fi' }, { id: 12, name: 'Adventure' }],
  overview: 'A surveyor joins a caravan crossing the flats and has to choose between the people she travels with and the map she was sent to draw.',
  credits: { crew: [{ job: 'Director', name: 'Ines Marlowe' }] },
};
// The same film with the director's (made-up, negative) id, so the row can open and follow her.
const FILM_WITH_DIRECTOR_ID = {
  ...FILM,
  credits: {
    crew: [{ id: -31, job: 'Director', name: 'Ines Marlowe', profile_path: null }],
    cast: [{ id: -41, name: 'Ada Quill', character: 'Mara Vell', profile_path: null }, { id: -42, name: 'Ben Arlo', character: 'Tom Reyes', profile_path: null }],
  },
};
const SERIES = {
  id: -2, name: 'Night Office', first_air_date: '2022-02-18', number_of_seasons: 2, number_of_episodes: 12, status: 'Returning Series', original_language: 'en',
  genres: [{ id: 53, name: 'Thriller' }, { id: 9648, name: 'Mystery' }],
  overview: 'The night shift at a records office starts finding files about themselves, dated next week.',
  seasons: [{ season_number: 1, episode_count: 6 }, { season_number: 2, episode_count: 6 }],
};
const ANIME_SERIES = {
  id: -3, name: 'Long Road Home', first_air_date: '2023-09-29', number_of_seasons: 1, number_of_episodes: 28, status: 'Ended', original_language: 'ja',
  genres: [{ id: 16, name: 'Fantasy' }, { id: 10759, name: 'Adventure' }],
  overview: 'A mage who outlived her traveling companions sets out to understand the people she barely knew.',
  seasons: [{ season_number: 1, episode_count: 6 }],
};
const EPISODE_NAMES = ['First Shift', 'The Wrong Drawer', 'Who Signed This?', 'Carbon Copies', 'Lights Out', 'Next Week'];
const seasonEpisodes = (season) => EPISODE_NAMES.map((name, i) => ({ episode_number: i + 1, name: season === 1 ? name : `${name} II`, air_date: `2025-0${season}-0${i + 1}`, runtime: 44 + i * 2 }));
const offer = (providerId, providerName, offerType) => ({ providerId, providerName, logoPath: null, offerType });
const OFFERS = [offer(-11, 'Northlight', 'Subscription'), offer(-12, 'Brook', 'Subscription'), offer(-13, 'Parcel Video', 'Rent'), offer(-13, 'Parcel Video', 'Buy'), offer(-14, 'Orchard TV', 'Rent')];
// One made-up service listed three times, the way TMDB lists a service's ad tiers as providers of their own.
const AD_TIER_OFFERS = [offer(-12, 'Brook', 'Subscription'), offer(-15, 'Brook with Ads', 'Subscription'), offer(-16, 'Brook Free with Ads', 'Free with ads'), ...OFFERS.filter(o => o.providerId !== -12)];
const MY_SERVICES = [{ id: -11, name: 'Northlight' }];
const rec = (id, title, year, kind) => ({ id, media_type: kind === 'movie' ? 'movie' : 'tv', title, year, kind, poster: null });
const RECS = [rec(-21, 'Dark Harbor', '2017', 'tv'), rec(-22, 'The Kitchen Line', '2022', 'tv'), rec(-23, 'Paper Lanterns', '2021', 'anime'), rec(-24, 'Harbor Lights', '2019', 'movie'), rec(-25, 'Slow Trains', '2020', 'tv')];
const CERTIFICATION = { [FILM.id]: 'PG-13', [SERIES.id]: 'TV-MA', [ANIME_SERIES.id]: 'TV-14' };

function Preview({ details = FILM, mediaType = 'movie', start = {}, state = 'ready', readOnly = false, services = MY_SERVICES, withAlerts = false, noOffers = false, followable = false, note = '', review = '', trailer = false, withSignup = false, offers = OFFERS }) {
  const [followed, setFollowed] = useState(() => new Set());
  const [alertsOn, setAlertsOn] = useState(false);
  const [own, setOwn] = useState({ inList: false, isWatching: false, watched: false, dnf: false, rating: 0, ...start });
  const [progress, setProgress] = useState(start.isWatching ? { current_season: 2, current_episode: 4 } : null);
  const [season, setSeason] = useState(null);
  const [saved, setSaved] = useState(() => new Set());
  const [opened, setOpened] = useState('');
  const [listsOpen, setListsOpen] = useState(false);
  const [onLists, setOnLists] = useState(() => new Set());
  const [noteOpened, setNoteOpened] = useState(false);
  const [leaving, setLeaving] = useState(null);
  const [fav, setFav] = useState(false);
  const isMovie = mediaType === 'movie';
  const seasons = isMovie ? [] : titleSeasonNumbers(details);
  const shownSeason = season ?? progress?.current_season ?? seasons[0];
  const episodes = isMovie ? [] : seasonEpisodes(shownSeason);
  const status = titleStatus(own);
  const markWatched = (dnf) => { setOwn(now => ({ ...now, inList: false, isWatching: false, watched: true, dnf })); setProgress(null); };
  const tick = (row) => {
    const plan = episodeTickPlan({ watched: row.state === 'watched', season: shownSeason, episodeNumber: row.number, episodeCount: episodes.length, progress });
    if (plan.type === 'advance') setProgress(now => ({ ...now, current_episode: now.current_episode + 1 }));
    else if (plan.type === 'pointer') setProgress({ current_season: plan.season, current_episode: plan.episode });
  };
  return (
    <>
      <TitleStageBView
        state={state}
        onBack={() => setOpened('back')}
        onRetry={() => {}}
        title={{
          name: details.title || details.name,
          kind: titleStageBKind(details, mediaType),
          facts: titleFacts(details, mediaType, { certification: CERTIFICATION[details.id] })
            .map(fact => (fact.kind === 'seasons' ? T.seasons(fact.value) : fact.kind === 'episodes' ? T.episodeCount(fact.value) : fact.value))
            .join(T.factsSeparator),
          backdrop: null,
          genres: details.genres.map(genre => genre.name),
          overview: details.overview,
        }}
        share={{ onShare: () => {}, copied: false }}
        favorite={readOnly ? null : { on: fav, label: fav ? 'Unfavorite' : 'Favorite', onToggle: () => setFav(on => !on) }}
        menu={[
          !readOnly && { label: T.addToList, onClick: () => setListsOpen(true) },
          (status === 'watching' || status === 'watched' || status === 'dnf') && { label: T.clearStatus, danger: true, onClick: () => { setOwn(now => ({ ...now, isWatching: false, watched: false, dnf: false })); setProgress(null); } },
        ].filter(Boolean)}
        status={{
          value: status, isMovie, readOnly, busy: false, error: '', rating: own.rating, publicProfile: false,
          onToggleWant: () => setOwn(now => ({ ...now, inList: !now.inList })),
          onStart: () => { setOwn(now => ({ ...now, inList: false, isWatching: true })); setProgress({ current_season: 1, current_episode: 1 }); },
          onMarkWatched: () => markWatched(false),
          onDidntFinish: () => markWatched(true),
          onRate: (picked) => setOwn(now => ({ ...now, rating: nextRating(now.rating, picked) })),
          onReview: () => {},
          writing: titleWritingBoxes({ status, readOnly, notes: 'ready', review, note }),
          onNote: () => setNoteOpened(true),
        }}
        // A made-up key in YouTube's shape; no artwork, so the frame is charcoal.
        trailer={trailer ? { key: 'storybook-1', image: null } : null}
        details={titleDetailRows(details, mediaType)}
        cast={followable ? titleCast(details) : []}
        people={followable ? {
          canFollow: true,
          isFollowing: (id) => followed.has(id),
          busyId: null,
          onToggle: (person) => setFollowed(now => { const next = new Set(now); if (next.has(person.id)) next.delete(person.id); else next.add(person.id); return next; }),
          onOpen: () => {},
        } : null}
        watch={{
          ...splitTitleOffers(noOffers ? [] : offers, services), networks: [], inTheaters: false, region: 'the United States',
          arrivalAsk: noOffers ? <StreamingArrivalAskView armed={false} busy={false} failed={false} onAsk={() => {}} /> : null,
          // One made-up service with an affiliate sign-up link: its chip asks before leaving.
          ...(withSignup ? { signupFor: (o) => (o.providerId === -12 ? { service: o.providerName, via: null, opens: o.providerName, url: '#' } : null), onSignup: (_o, link) => setLeaving(link) } : {}),
        }}
        alerts={withAlerts ? (
          <EpisodeAlertsView
            title={details.name} on={alertsOn} ready busy={false} error={false} isPremium
            next={{ when: 'Fri, Jan 9', label: 'S2 E5' }}
            onToggle={() => setAlertsOn(v => !v)} onSubscribe={() => {}} onDownload={() => {}}
          />
        ) : null}
        episodes={isMovie ? null : {
          season: shownSeason,
          seasons,
          onSeason: setSeason,
          rows: titleEpisodeRows(episodes, { season: shownSeason, progress, allWatched: status === 'watched' && !progress }),
          loading: false,
          error: false,
          canTick: !!progress && !readOnly,
          busy: null,
          tickError: '',
          onTick: tick,
          onAll: () => setOpened('all episodes'),
        }}
        similar={{
          items: RECS,
          isSaved: (item) => saved.has(item.id),
          canSave: !readOnly,
          onOpen: (item) => setOpened(item.title),
          onToggleSave: (item) => setSaved(now => { const next = new Set(now); if (next.has(item.id)) next.delete(item.id); else next.add(item.id); return next; }),
        }}
      />
      {listsOpen && (
        <TitleListsDialog
          lists={[{ id: 'a', name: 'Rainy day' }, { id: 'b', name: 'With friends' }].map(list => ({ ...list, on: onLists.has(list.id) }))}
          onToggle={(list) => setOnLists(now => { const next = new Set(now); if (next.has(list.id)) next.delete(list.id); else next.add(list.id); return next; })}
          onClose={() => setListsOpen(false)}
        />
      )}
      {/* The same pop-up TitleStageB.jsx opens; Continue would open the link. */}
      {leaving && (
        <ConfirmModal
          title={AFFILIATE_LEAVE.title(leaving.opens)}
          message={AFFILIATE_LEAVE.message}
          confirmLabel={COMMON.continue}
          onConfirm={() => setOpened(`left for ${leaving.opens}`)}
          onClose={() => setLeaving(null)}
        />
      )}
      {/* What the app would do next: open another title, or go back. */}
      {noteOpened && <p>{T.noteSave}</p>}
      <p role="status" style={{ position: 'fixed', left: 0, bottom: 0, zIndex: 400, margin: 0, padding: '2px 6px', fontSize: 11, color: 'var(--text-muted)' }}>{opened}</p>
    </>
  );
}

export default {
  title: 'Title/Title page (Stage B)',
  component: TitleStageBView,
  parameters: { ...figma('TitleStageB'), layout: 'fullscreen' },
  // The read-only line links to the plans page, so the page needs a router around it.
  decorators: [(Story) => <MemoryRouter><Story /></MemoryRouter>],
};

export const Movie = { render: () => <Preview /> };
export const TvWatching = { render: () => <Preview details={SERIES} mediaType="tv" start={{ isWatching: true }} /> };
export const Anime = { render: () => <Preview details={ANIME_SERIES} mediaType="tv" start={{ watched: true, rating: 8 }} /> };
export const TvNotStarted = { render: () => <Preview details={SERIES} mediaType="tv" services={[]} /> };
export const ReadOnly = { render: () => <Preview details={SERIES} mediaType="tv" start={{ isWatching: true }} readOnly /> };
// The alert cards under the episodes (a followed show) and the ask on a film with no offer in the region.
export const TvWithEpisodeAlerts = { render: () => <Preview details={SERIES} mediaType="tv" start={{ isWatching: true }} withAlerts /> };
export const FilmNotStreamingYet = { render: () => <Preview noOffers /> };
// Signed in with following on: the director's name opens her page and Follow sits beside it.
export const FollowTheDirector = {
  tags: ['interaction-test'],
  render: () => <Preview details={FILM_WITH_DIRECTOR_ID} followable />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('button', { name: 'Ines Marlowe' })).toBeInTheDocument();
    const follow = canvas.getByRole('button', { name: 'Follow Ines Marlowe' });
    await expect(follow).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(follow);
    await expect(canvas.getByRole('button', { name: 'Following Ines Marlowe. Unfollow' })).toHaveAttribute('aria-pressed', 'true');
    // The Cast row: each face has a Follow badge.
    await expect(canvas.getByRole('heading', { name: T.cast })).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: 'Follow Ada Quill' }));
    await expect(canvas.getByRole('button', { name: 'Following Ada Quill. Unfollow' })).toHaveAttribute('aria-pressed', 'true');
  },
};
export const Loading = { render: () => <Preview state="loading" /> };
export const LoadError = { render: () => <Preview state="error" /> };

/* ── Interaction tests ── */
export const WatchCredits = {
  tags: ['interaction-test'],
  render: () => <Preview />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // JustWatch is credited under Where to watch.
    await expect(canvas.getByText(T.watchSource)).toBeInTheDocument();
  },
};

export const AdTiersAreOneChip = {
  tags: ['interaction-test'],
  render: () => <Preview offers={AD_TIER_OFFERS} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // A service and its ad tiers are one chip, under the service's plain name.
    await expect(canvas.getByText('Brook')).toBeInTheDocument();
    await expect(canvas.queryByText('Brook with Ads')).toBeNull();
    await expect(canvas.queryByText('Brook Free with Ads')).toBeNull();
  },
};

export const SignupLinkAsksFirst = {
  tags: ['interaction-test'],
  render: () => <Preview withSignup />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    // The commission note sits in the pop-up, not under Where to watch.
    await expect(canvas.getByText(T.watchSource)).toBeInTheDocument();
    await expect(canvas.queryByText(AFFILIATE_LEAVE.message)).toBeNull();
    // Every chip looks the same: no arrow on the one that links out.
    const chip = canvas.getByRole('button', { name: T.signUpChip('Brook') });
    await expect(chip.querySelector('svg')).toBeNull();
    await userEvent.click(chip);
    const dialog = await body.findByRole('dialog', { name: AFFILIATE_LEAVE.title('Brook') });
    await expect(within(dialog).getByText(AFFILIATE_LEAVE.message)).toBeInTheDocument();
    await expect(within(dialog).getByRole('button', { name: COMMON.continue })).toBeInTheDocument();
    // Escape closes it without leaving, and focus goes back to the chip.
    await userEvent.keyboard('{Escape}');
    await expect(body.queryByRole('dialog')).toBeNull();
    await expect(chip).toHaveFocus();
    await userEvent.click(chip);
    await userEvent.click(within(await body.findByRole('dialog')).getByRole('button', { name: COMMON.continue }));
    await expect(canvas.getByRole('status')).toHaveTextContent('left for Brook');
  },
};

export const SaveToggle = {
  tags: ['interaction-test'],
  render: () => <Preview />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { level: 1, name: 'Salt Flats' })).toBeInTheDocument();
    await expect(canvas.getByText('2024 · 2h 46m · PG-13')).toBeInTheDocument();
    await expect(canvas.getByText('Ines Marlowe')).toBeInTheDocument();
    const want = canvas.getByRole('button', { name: T.want });
    await expect(want).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(want);
    await expect(want).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(want);
    await expect(want).toHaveAttribute('aria-pressed', 'false');
    // Where to watch: the viewer's service first, a store once, and no links out.
    await expect(canvas.getByText(T.onYourServices)).toBeInTheDocument();
    await expect(canvas.getByText(T.included)).toBeInTheDocument();
    await expect(canvas.getAllByText('Parcel Video')).toHaveLength(1);
    await expect(canvas.queryByRole('link')).toBeNull();
    // The heart beside Share turns on and off.
    const heart = canvas.getByRole('button', { name: 'Favorite' });
    await expect(heart).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(heart);
    await expect(canvas.getByRole('button', { name: 'Unfavorite' })).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(canvas.getByRole('button', { name: 'Unfavorite' }));
    // "Add to list" lives in the more menu.
    await userEvent.click(canvas.getByRole('button', { name: T.more }));
    await userEvent.click(canvas.getByRole('button', { name: T.addToList }));
    const dialog = within(document.body);
    await userEvent.click(dialog.getByRole('checkbox', { name: 'Rainy day' }));
    await expect(dialog.getByRole('checkbox', { name: 'Rainy day' })).toBeChecked();
  },
};

export const PrivateNoteAndTrailer = {
  tags: ['interaction-test'],
  render: () => <Preview trailer />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // Not watched: a private note can be written, a review cannot yet, and its box says why.
    await expect(canvas.queryByRole('button', { name: T.writeReview })).toBeNull();
    await expect(canvas.getByText(T.reviewNeedsWatched)).toBeInTheDocument();
    await expect(canvas.getByText(T.noteEmpty)).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: T.addNote }));
    await expect(canvas.getByText(T.noteSave)).toBeInTheDocument();
    // Nothing loads from YouTube until the trailer is pressed, then the privacy-enhanced player.
    await expect(canvasElement.querySelector('iframe')).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: T.playTrailer }));
    const frame = canvasElement.querySelector('iframe');
    await expect(frame?.getAttribute('src')).toMatch(/^https:\/\/www\.youtube-nocookie\.com\/embed\/storybook-1\?/);
    await expect(frame.getBoundingClientRect().width).toBeGreaterThan(0);
  },
};

export const SavedPrivateNote = {
  tags: ['interaction-test'],
  render: () => <Preview start={{ watched: true, rating: 8 }} note="Recommended by Sam. Watch it with the sound up." trailer />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('button', { name: T.writeReview })).toBeInTheDocument();
    await expect(canvas.getByRole('button', { name: T.editNote })).toBeInTheDocument();
    await expect(canvas.getByText('Recommended by Sam. Watch it with the sound up.')).toBeInTheDocument();
    // An empty review box still shows, with its prompt.
    await expect(canvas.getByText(T.reviewEmpty)).toBeInTheDocument();
  },
};

export const ReviewAndNoteSideBySide = {
  tags: ['interaction-test'],
  render: () => <Preview start={{ watched: true, rating: 8 }} review="The second half earns every minute." note="Recommended by Sam." />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const review = canvas.getByRole('region', { name: T.reviewBoxTitle });
    const note = canvas.getByRole('region', { name: T.noteTitle });
    await expect(within(review).getByText('The second half earns every minute.')).toBeInTheDocument();
    await expect(within(review).getByRole('button', { name: T.editReview })).toBeInTheDocument();
    await expect(within(note).getByRole('button', { name: T.editNote })).toBeInTheDocument();
    // Side by side from 640px, stacked below it; one height either way.
    const a = review.getBoundingClientRect();
    const b = note.getBoundingClientRect();
    if (window.innerWidth >= 640) await expect(Math.round(a.top)).toBe(Math.round(b.top));
    else await expect(b.top).toBeGreaterThanOrEqual(a.bottom);
  },
};

export const MarkWatched = {
  tags: ['interaction-test'],
  render: () => <Preview details={SERIES} mediaType="tv" start={{ isWatching: true }} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('2022 · 2 seasons · TV-MA')).toBeInTheDocument();
    await expect(canvas.getByText(T.watching)).toBeInTheDocument();
    await expect(canvas.getByRole('button', { name: T.didntFinish })).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: T.markWatched }));
    await expect(canvas.queryByRole('button', { name: T.markWatched })).toBeNull();
    await expect(canvas.getByRole('group', { name: T.yourRating })).toBeInTheDocument();
    await expect(canvas.getByRole('button', { name: T.writeReview })).toBeInTheDocument();
  },
};

export const EpisodeTick = {
  tags: ['interaction-test'],
  render: () => <Preview details={SERIES} mediaType="tv" start={{ isWatching: true }} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // The row before, the one that is up next, and the one after.
    await expect(canvas.getByRole('button', { name: T.unmarkEpisode(3) })).toHaveAttribute('aria-pressed', 'true');
    await expect(canvas.getByText(T.upNext)).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: T.markEpisode(4) }));
    // Episode 4 is watched now, and 5 is up next with 6 after it.
    await expect(canvas.getByRole('button', { name: T.unmarkEpisode(4) })).toHaveAttribute('aria-pressed', 'true');
    await expect(canvas.getByRole('button', { name: T.markEpisode(6) })).toBeInTheDocument();
    await expect(canvas.queryByRole('button', { name: T.unmarkEpisode(3) })).toBeNull();
    // Unticking brings it back.
    await userEvent.click(canvas.getByRole('button', { name: T.unmarkEpisode(4) }));
    await expect(canvas.getByRole('button', { name: T.markEpisode(4) })).toBeInTheDocument();
  },
};

export const OpenMoreLikeThis = {
  tags: ['interaction-test'],
  render: () => <Preview />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { name: T.moreLikeThis })).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: T.saveTitle('Dark Harbor') }));
    await expect(canvas.getByRole('button', { name: T.unsaveTitle('Dark Harbor') })).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(canvas.getByRole('button', { name: opens('The Kitchen Line') }));
    await expect(canvas.getByRole('status')).toHaveTextContent('The Kitchen Line');
  },
};

export const ReadOnlyHidesAdding = {
  tags: ['interaction-test'],
  render: () => <Preview details={SERIES} mediaType="tv" start={{ isWatching: true }} readOnly />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(T.watching)).toBeInTheDocument();
    await expect(canvas.queryByRole('button', { name: T.markWatched })).toBeNull();
    await expect(canvas.queryByRole('button', { name: T.markEpisode(4) })).toBeNull();
    await expect(canvas.queryByRole('button', { name: T.saveTitle('Dark Harbor') })).toBeNull();
    // Removing stays: the menu still clears the status.
    await userEvent.click(canvas.getByRole('button', { name: T.more }));
    await expect(canvas.getByRole('button', { name: T.clearStatus })).toBeInTheDocument();
    await expect(canvas.queryByRole('button', { name: T.addToList })).toBeNull();
    await expect(canvas.queryByRole('button', { name: T.addNote })).toBeNull();
    // Where the buttons were, one quiet line says why.
    await expect(canvas.getByText((_, node) => node?.tagName === 'P' && node.textContent === T.readOnly)).toBeInTheDocument();
    await expect(canvas.getByRole('link', { name: 'Go Premium' })).toHaveAttribute('href', expect.stringMatching(/^\/pricing/));
  },
};
