import { useState } from 'react';
import { expect, userEvent, within } from 'storybook/test';
import ProfileStageBView from '../components/stageB/ProfileStageBView.jsx';
import { PROFILE_STAGE_B } from '@plot/core/copy/profileStageB.js';
import { profileCard, profileListCard, profileStats } from '@plot/core/profileStageB.js';
import { figma } from './figma.js';

// Your own profile (behind STAGE_B_ENABLED, so these stories are the way to
// see it while the switch is off). Made-up titles: the ids are negative
// because they are not TMDB ids, and there are no posters, so each cover shows
// its title the way the Figma placeholders do. Nothing is saved.
//
// The shelves are put together here rather than through profileShelves(),
// because Favorites is switched off in the live app (FAVOURITES_ENABLED) and
// the Figma frame draws it.
const P = PROFILE_STAGE_B;
const noArt = () => null;
const title = (i, name, extra = {}) => profileCard({ tmdb_id: -i, media_type: 'movie', title: name, poster_path: null, ...extra });
const FAVORITE_ROWS = [
  title(1, 'The Long Winter', { media_type: 'tv' }),
  title(2, 'Past Summers'),
  title(3, 'Paper Lanterns', { media_type: 'tv', genre_ids: [16], original_language: 'ja' }),
  title(4, 'The Harbor Lights'),
  title(5, 'Quiet Days', { media_type: 'tv' }),
];
const LIST_ROWS = [
  profileListCard({ id: 'a', name: 'Cozy rewatches', items: [{ tmdb_id: -11, title: 'Night Shift' }, { tmdb_id: -12, title: 'Slow Trains' }, { tmdb_id: -13, title: 'Kitchen Hours' }] }),
  profileListCard({ id: 'b', name: 'For the long weekend', items: [{ tmdb_id: -14, title: 'Open Water' }] }),
];
const HISTORY_ROWS = [title(21, 'Night Shift', { watched_at: '2026-12-03' }), title(22, 'Slow Trains', { watched_at: '2026-11-28' })];
const FULL = [
  { id: 'favourites', cards: FAVORITE_ROWS, lists: [], seeAll: 'favourites' },
  { id: 'lists', cards: [], lists: LIST_ROWS, seeAll: 'lists' },
  { id: 'recent', cards: HISTORY_ROWS, lists: [], seeAll: 'history' },
];

function Preview({ empty = false, loading = false, readOnly = false }) {
  const [saved, setSaved] = useState(() => new Set(['movie:-2']));
  const [note, setNote] = useState('');
  return (
    <div style={{ padding: '0 16px', background: 'var(--bg)', minHeight: '100vh' }}>
      <ProfileStageBView
        loading={loading}
        name="Savannah"
        username="savannah"
        isPremium
        joinedYear="2024"
        bio={empty ? null : 'Slow films, long shows.'}
        links={empty ? [] : [{ key: 'website', label: 'Website', href: 'https://example.com' }]}
        stats={profileStats({ watchCount: empty ? 0 : 412, followers: empty ? 0 : 48, following: empty ? 0 : 12, own: true })}
        shelves={empty ? [] : FULL}
        favoritesLabel="Favorites"
        onBack={() => setNote('back')}
        onSettings={() => setNote('settings')}
        onEdit={() => setNote('edit profile')}
        onShare={() => setNote('share')}
        onOpenPeople={(kind) => setNote(`people ${kind}`)}
        onOpen={(card) => setNote(`opened ${card.title}`)}
        isSaved={(card) => saved.has(card.key)}
        onToggleSave={readOnly ? null : (card) => setSaved(now => { const next = new Set(now); if (!next.delete(card.key)) next.add(card.key); return next; })}
        onSeeAll={(section) => setNote(`see all ${section}`)}
        art={noArt}
      />
      <p role="status" style={{ position: 'absolute', left: -9999 }}>{note}</p>
    </div>
  );
}

export default {
  title: 'Profile/Profile (Stage B)',
  component: ProfileStageBView,
  parameters: { ...figma('ProfileStageB'), layout: 'fullscreen' },
};

export const Yours = { render: () => <Preview /> };
export const Loading = { render: () => <Preview loading /> };
export const NewAccount = { render: () => <Preview empty /> };

/* ── Interaction tests ── */
export const ButtonsAndTiles = {
  tags: ['interaction-test'],
  render: () => <Preview />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { level: 1, name: /Savannah/ })).toBeInTheDocument();
    await expect(canvas.getByText(P.joined('2024'))).toBeInTheDocument();
    await expect(canvas.getByRole('img', { name: P.premium })).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: P.editProfile }));
    await expect(canvas.getByText('edit profile')).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: P.share }));
    await expect(canvas.getByText('share')).toBeInTheDocument();
    // Watched is a plain tile; Followers and Following open their lists.
    await expect(canvas.queryByRole('button', { name: new RegExp(`^${P.stats.watched}`) })).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: P.openPeople(P.stats.followers, 48) }));
    await expect(canvas.getByText('people followers')).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: P.openPeople(P.stats.following, 12) }));
    await expect(canvas.getByText('people following')).toBeInTheDocument();
  },
};

export const ShelvesAndSaving = {
  tags: ['interaction-test'],
  render: () => <Preview />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole('heading', { level: 2 }).map(el => el.textContent)).toEqual(['Favorites', P.shelves.lists, P.shelves.recent]);
    await userEvent.click(canvas.getByRole('button', { name: P.open('The Long Winter') }));
    await expect(canvas.getByText('opened The Long Winter')).toBeInTheDocument();
    // Past Summers starts saved; the bookmark takes it off and puts it back.
    const save = canvas.getByRole('button', { name: P.unsave('Past Summers') });
    await expect(save).toHaveAttribute('aria-pressed', 'true');
    save.click();
    await expect(await canvas.findByRole('button', { name: P.save('Past Summers') })).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(canvas.getByRole('button', { name: P.seeAllOf('Favorites') }));
    await expect(canvas.getByText('see all favourites')).toBeInTheDocument();
    // A history cover says when it was watched.
    await expect(canvas.getByText(P.watchedOn('Dec 3, 2026'))).toBeInTheDocument();
    // A list opens in place and closes again.
    const list = canvas.getByRole('button', { name: P.openList('Cozy rewatches') });
    await userEvent.click(list);
    await expect(list).toHaveAttribute('aria-expanded', 'true');
    await userEvent.click(canvas.getByRole('button', { name: P.open('Kitchen Hours') }));
    await expect(canvas.getByText('opened Kitchen Hours')).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: P.closeList }));
    await expect(list).toHaveAttribute('aria-expanded', 'false');
  },
};

export const NothingYet = {
  tags: ['interaction-test'],
  render: () => <Preview empty />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(P.empty)).toBeInTheDocument();
    await expect(canvas.queryAllByRole('heading', { level: 2 })).toHaveLength(0);
    // With nobody following yet there is one tile, the watched count.
    await expect(canvasElement.querySelectorAll('.pf-stat')).toHaveLength(1);
  },
};
