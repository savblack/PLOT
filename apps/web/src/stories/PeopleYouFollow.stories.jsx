import { useState } from 'react';
import { expect, userEvent, within } from 'storybook/test';
import { PeopleYouFollowView } from '../pages/PeopleYouFollow.jsx';
import { PEOPLE } from '@plot/core/copy/people.js';

// People you follow (Settings). Fictional people with no headshots, so the
// placeholder circles render. Ids are negative on purpose: they are not TMDB
// ids (AGENTS.md: never guess one). Nothing is saved.
const PEOPLE_FOLLOWED = [
  { id: -1, name: 'Ada Quill', profilePath: null, knownFor: 'Acting' },
  { id: -9, name: 'Dee Vale', profilePath: null, knownFor: 'Directing' },
  { id: -3, name: 'Ines Marlowe', profilePath: null, knownFor: 'Directing' },
];

function Preview({ start = PEOPLE_FOLLOWED, lapsed = false, loading = false, failed = false }) {
  const [people, setPeople] = useState(start);
  return (
    <PeopleYouFollowView
      people={people}
      loading={loading}
      failed={failed}
      lapsed={lapsed}
      busyId={null}
      failedId={null}
      onBack={() => {}}
      onOpen={() => {}}
      onUnfollow={(id) => setPeople(now => now.filter(p => p.id !== id))}
      onRetry={() => {}}
      image={() => null}
    />
  );
}

export default {
  title: 'Settings/People you follow',
  component: PeopleYouFollowView,
  parameters: { layout: 'fullscreen' },
};

export const Following = { render: () => <Preview /> };
export const Empty = { render: () => <Preview start={[]} /> };
// Premium ended: the list stays so people can still unfollow.
export const Lapsed = { render: () => <Preview lapsed /> };
export const Loading = { render: () => <Preview loading /> };
export const LoadFailed = { render: () => <Preview failed /> };

export const Unfollow = {
  tags: ['interaction-test'],
  render: () => <Preview />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { level: 1, name: PEOPLE.settings.label })).toBeInTheDocument();
    await expect(canvas.getByRole('button', { name: PEOPLE.viewLabel('Dee Vale') })).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: PEOPLE.followList.unfollowLabel('Dee Vale') }));
    await expect(canvas.queryByText('Dee Vale')).toBeNull();
    await expect(canvas.getAllByRole('button', { name: /^Unfollow / })).toHaveLength(2);
  },
};
