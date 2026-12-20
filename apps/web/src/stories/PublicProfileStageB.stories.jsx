import { useState } from 'react';
import { expect, userEvent, within } from 'storybook/test';
import PublicProfileStageBView from '../components/stageB/PublicProfileStageBView.jsx';
import { PROFILE_STAGE_B } from '@plot/core/copy/profileStageB.js';
import { profileCard, profileListCard, profileStats } from '@plot/core/profileStageB.js';
import { figma } from './figma.js';

// Someone else's profile (behind STAGE_B_ENABLED). Made-up person and titles:
// negative ids are not TMDB ids, and there are no posters. Nothing is saved.
// The Favorites shelf is put together here because it is switched off in the
// live app (FAVOURITES_ENABLED) and the Figma frame draws it.
const P = PROFILE_STAGE_B;
const noArt = () => null;
const title = (i, name, extra = {}) => profileCard({ tmdb_id: -i, media_type: 'movie', title: name, poster_path: null, ...extra });
const VISITOR_SHELVES = [
  { id: 'favourites', lists: [], seeAll: 'favourites', cards: [title(1, 'Past Summers'), title(2, 'Paper Lanterns', { media_type: 'tv', genre_ids: [16], original_language: 'ja' }), title(3, 'Quiet Days', { media_type: 'tv' })] },
  { id: 'lists', cards: [], seeAll: 'lists', lists: [profileListCard({ id: 'a', name: 'Comfort rewatches', items: [{ tmdb_id: -11, title: 'Night Shift' }, { tmdb_id: -12, title: 'Slow Trains' }] })] },
];

function Preview({ start = 'follow', locked = false, notFound = false, loading = false }) {
  const [viewerState, setViewerState] = useState(start);
  const [copied, setCopied] = useState(false);
  const [note, setNote] = useState('');
  return (
    <div style={{ padding: '0 16px', background: 'var(--bg)', minHeight: '100vh' }}>
      <PublicProfileStageBView
        loading={loading}
        notFound={notFound}
        username="mina"
        name="Mina Okafor"
        followers={48}
        bio="Mostly dramas."
        stats={profileStats({ watchCount: 286, followers: 48, following: 7, locked })}
        shelves={VISITOR_SHELVES}
        favoritesLabel="Favorites"
        viewerState={viewerState}
        locked={locked}
        onFollow={() => setViewerState(locked ? 'requested' : 'following')}
        onUnfollow={() => setViewerState(locked ? 'request' : 'follow')}
        onJoin={() => setNote('join')}
        onSignIn={() => setNote('sign in')}
        onCreateAccount={() => setNote('create account')}
        onShare={() => setCopied(true)}
        shareCopied={copied}
        onBack={() => setNote('back')}
        onOpenPeople={(kind) => setNote(`people ${kind}`)}
        onOpen={(card) => setNote(`opened ${card.title}`)}
        onToggleSave={viewerState === 'signedOut' ? null : () => setNote('saved')}
        onSeeAll={(section) => setNote(`see all ${section}`)}
        art={noArt}
      />
      <p role="status" style={{ position: 'absolute', left: -9999 }}>{note}</p>
    </div>
  );
}

export default {
  title: 'Profile/Public profile (Stage B)',
  component: PublicProfileStageBView,
  parameters: { ...figma('PublicProfileStageB'), layout: 'fullscreen' },
};

export const Visitor = { render: () => <Preview /> };
export const SignedOut = { render: () => <Preview start="signedOut" /> };
export const PrivateAccount = { render: () => <Preview start="request" locked /> };
export const NotPublic = { render: () => <Preview start="signedOut" notFound /> };
export const Loading = { render: () => <Preview loading /> };

/* ── Interaction tests ── */
export const FollowAndShare = {
  tags: ['interaction-test'],
  render: () => <Preview />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { level: 1, name: 'Mina Okafor' })).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: P.follow }));
    const following = canvas.getByRole('button', { name: P.following });
    await expect(following).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(following);
    await expect(canvas.getByRole('button', { name: P.follow })).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: P.shareProfile }));
    await expect(canvas.getByRole('button', { name: P.copied })).toBeInTheDocument();
    // The follower count beside the handle opens the list; it is not repeated as a tile.
    await userEvent.click(canvas.getByRole('button', { name: P.followerCount(48) }));
    await expect(canvas.getByText('people followers')).toBeInTheDocument();
    await expect(canvasElement.querySelectorAll('.pf-stat')).toHaveLength(2);
    await userEvent.click(canvas.getByRole('button', { name: P.open('Past Summers') }));
    await expect(canvas.getByText('opened Past Summers')).toBeInTheDocument();
  },
};

export const SignedOutVisitor = {
  tags: ['interaction-test'],
  render: () => <Preview start="signedOut" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: P.joinToFollow }));
    await expect(canvas.getByText('join')).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: P.signIn }));
    await expect(canvas.getByText('sign in')).toBeInTheDocument();
    // Nobody signed in, so there is nothing to save to.
    await expect(canvasElement.querySelector('.pf-save')).toBeNull();
  },
};

export const PrivateAccountHidesShelves = {
  tags: ['interaction-test'],
  render: () => <Preview start="request" locked />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(P.lockedTitle)).toBeInTheDocument();
    await expect(canvas.getByText(P.lockedFollow('Mina Okafor'))).toBeInTheDocument();
    // Nothing of theirs is drawn: no shelves, and no watched count.
    await expect(canvas.queryAllByRole('heading', { level: 2 })).toHaveLength(0);
    await expect(canvas.queryByText(P.stats.watched)).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: P.requestToFollow }));
    await expect(canvas.getByRole('button', { name: P.requested })).toBeInTheDocument();
    await expect(canvas.getByText(P.lockedPending)).toBeInTheDocument();
  },
};

export const HandleNotPublic = {
  tags: ['interaction-test'],
  render: () => <Preview start="signedOut" notFound />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { level: 1, name: P.notPublicTitle })).toBeInTheDocument();
    await expect(canvas.getByText(P.notPublicBody('mina'))).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: P.createAccount }));
    await expect(canvas.getByText('create account')).toBeInTheDocument();
  },
};
