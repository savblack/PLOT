import { useState } from 'react';
import { expect, userEvent, within } from 'storybook/test';
import NotificationsStageBView from '../components/stageB/NotificationsStageBView.jsx';
import { NOTIFICATIONS_STAGE_B } from '@plot/core/copy/notificationsStageB.js';
import { notificationFeed } from '@plot/core/notificationsStageB.js';
import { figma } from './figma.js';

// Notifications. Made-up titles: the ids are negative because
// they are not TMDB ids, and there are no posters. Nothing is saved.
const T = NOTIFICATIONS_STAGE_B;
const noArt = () => null;
const NOW = new Date(2026, 11, 15, 18, 0).getTime();
const ago = (hours) => new Date(NOW - hours * 3600 * 1000).toISOString();
const FEED = [
  { id: 'n1', type: 'new_episode', created_at: ago(2), read_at: null, tmdb_id: -1, media_type: 'tv', media_title: 'The Long Winter', season_number: 2, episode_number: 5 },
  { id: 'n2', type: 'streaming_arrival', created_at: ago(5), read_at: null, tmdb_id: -2, media_type: 'movie', media_title: 'Past Summers', release_kind: 'streaming', provider_name: 'Harbor+' },
  { id: 'n3', type: 'new_episode', created_at: ago(26), read_at: ago(20), tmdb_id: -3, media_type: 'tv', media_title: 'Paper Lanterns', season_number: 1, episode_number: 1, episode_count: 8 },
  { id: 'n4', type: 'movie_release', created_at: ago(50), read_at: ago(40), tmdb_id: -4, media_type: 'movie', media_title: 'Night Shift', release_kind: 'theatrical' },
  { id: 'n5', type: 'smart_list_digest', created_at: ago(74), read_at: ago(70), smart_list_digest: { count: 3, lists: [{ id: 'l1', name: 'Short comedies', count: 3 }], posters: [] } },
];
const REQUESTS = [{ follower_id: 'u1', username: 'lena', display_name: 'Lena Kowalski', avatar_url: null }];

function Preview({ feed = FEED, requests = [], loading = false }) {
  const [unread, setUnread] = useState(() => new Set(feed.filter(n => !n.read_at).map(n => n.id)));
  const [pending, setPending] = useState(requests);
  const [note, setNote] = useState('');
  return (
    <div style={{ padding: '0 16px', background: 'var(--bg)', minHeight: '100vh' }}>
      <NotificationsStageBView
        groups={notificationFeed(feed, NOW)}
        requests={pending}
        loading={loading}
        isUnread={(id) => unread.has(id)}
        now={NOW}
        onOpen={(item) => setNote(`opened ${item.target.type} ${item.id}`)}
        onMarkAllRead={() => setUnread(new Set())}
        onApprove={(id) => { setPending(rows => rows.filter(row => row.follower_id !== id)); setNote(`approved ${id}`); }}
        onDecline={(id) => { setPending(rows => rows.filter(row => row.follower_id !== id)); setNote(`declined ${id}`); }}
        onAlerts={() => setNote('alerts')}
        onBack={() => setNote('went back')}
        art={noArt}
      />
      <p role="status" style={{ position: 'absolute', left: -9999 }}>{note}</p>
    </div>
  );
}

export default {
  title: 'Notifications/Notifications (Stage B)',
  component: NotificationsStageBView,
  parameters: { ...figma('NotificationsStageB'), layout: 'fullscreen' },
};

export const Feed = { render: () => <Preview /> };
export const WithRequest = { render: () => <Preview requests={REQUESTS} /> };
export const Loading = { render: () => <Preview loading /> };
export const Empty = { render: () => <Preview feed={[]} /> };

// Person alerts are made on the device (usePersonAlerts.js) and merged into the
// feed by useNotifications, so the page draws them like any title alert.
const PERSON_ALERTS = [
  { id: 'pa:-9:m-5:announced', type: 'person_work', created_at: ago(1), read_at: null, tmdb_id: -5, media_type: 'movie', media_title: 'Glass Harbor', person_tmdb_id: -9, person_name: 'Ada Quill', person_role: 'cast', release_kind: 'announced' },
  { id: 'pa:-8:t-6:out', type: 'person_work', created_at: ago(30), read_at: ago(28), tmdb_id: -6, media_type: 'tv', media_title: 'North Road', person_tmdb_id: -8, person_name: 'Remy Hale', person_role: 'creator', release_kind: 'out' },
];
export const PersonAlerts = {
  tags: ['interaction-test'],
  render: () => <Preview feed={[...PERSON_ALERTS, ...FEED].sort((a, b) => b.created_at.localeCompare(a.created_at))} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(/Glass Harbor with Ada Quill is on the way/)).toBeInTheDocument();
    await expect(canvas.getByText(/Just announced · Ada Quill/)).toBeInTheDocument();
    await expect(canvas.getByText(/North Road, created by Remy Hale, is out now/)).toBeInTheDocument();
  },
};

/* ── Interaction tests ── */
export const GroupsAndMarkAllRead = {
  tags: ['interaction-test'],
  render: () => <Preview />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { name: T.groups.today })).toBeInTheDocument();
    await expect(canvas.getByRole('heading', { name: T.groups.earlier })).toBeInTheDocument();
    await expect([...canvasElement.querySelectorAll('.nt-row-title')].map(el => el.textContent)).toEqual([
      'The Long Winter: season 2, episode 5 is out',
      'Past Summers: now on Harbor+',
      'Paper Lanterns: season 1 is out, 8 episodes',
      'Night Shift: in theaters now',
      'Your smart lists found 3 new titles this week.',
    ]);
    // Two rows have not been seen; Mark all read clears their dots and leaves.
    await expect(canvas.getAllByRole('img', { name: T.unread })).toHaveLength(2);
    await userEvent.click(canvas.getByRole('button', { name: T.markAllRead }));
    await expect(canvas.queryByRole('img', { name: T.unread })).toBeNull();
    await expect(canvas.queryByRole('button', { name: T.markAllRead })).toBeNull();
  },
};

export const OpenARow = {
  tags: ['interaction-test'],
  render: () => <Preview />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: /The Long Winter/ }));
    await expect(canvas.getByText('opened title n1')).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: /Your smart lists found/ }));
    await expect(canvas.getByText('opened smartLists n5')).toBeInTheDocument();
  },
};

export const AnswerARequest = {
  tags: ['interaction-test'],
  render: () => <Preview requests={REQUESTS} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { name: T.requests })).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: T.approve }));
    await expect(canvas.getByText('approved u1')).toBeInTheDocument();
    await expect(canvas.queryByRole('heading', { name: T.requests })).toBeNull();
  },
};

export const NothingYet = {
  tags: ['interaction-test'],
  render: () => <Preview feed={[]} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(T.empty.title)).toBeInTheDocument();
    // The gear says the same words; this is the button under the message.
    await userEvent.click(within(canvasElement.querySelector('.nt-empty')).getByRole('button', { name: T.empty.action }));
    await expect(canvas.getByText('alerts')).toBeInTheDocument();
  },
};
