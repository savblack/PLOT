import { useState } from 'react';
import { expect, userEvent, within } from 'storybook/test';
import SmartListStageBView from '../components/stageB/SmartListStageBView.jsx';
import SmartListStageBDialogView from '../components/stageB/SmartListStageBDialogView.jsx';
import { SMART_LIST_STAGE_B } from '@plot/core/copy/smartListStageB.js';
import { SMART_LISTS } from '@plot/core/copy/smartLists.js';
import { defaultSmartListRules, normalizeSmartListRules } from '@plot/core/smartLists.js';
import { smartListCard } from '@plot/core/smartListStageB.js';
import { figma } from './figma.js';

// Smart lists and the New smart list dialog (behind STAGE_B_ENABLED, so these
// stories are the way to see them while the switch is off). Made-up lists and
// titles: there are no TMDB ids and no posters, and nothing is saved. Genre
// ids are TMDB's fixed genre list, not title ids.
const S = SMART_LIST_STAGE_B;
const noArt = () => null;
const GENRE_NAMES = {
  movie: [[35, 'Comedy'], [18, 'Drama'], [9648, 'Mystery'], [53, 'Thriller']].map(([id, name]) => ({ id, name })),
  tv: [[35, 'Comedy'], [18, 'Drama'], [9648, 'Mystery']].map(([id, name]) => ({ id, name })),
};
const rules = (change) => normalizeSmartListRules({ ...defaultSmartListRules(), ...change });
const LISTS = [
  { id: 'l1', name: 'Short comedies for a weeknight', rules: rules({ source: 'watchlist', mediaType: 'movie', genreIds: [35], maxRuntime: 120 }) },
  { id: 'l2', name: 'Mysteries on my services', rules: rules({ source: 'discover', mediaType: 'tv', genreIds: [9648], onlyServices: true }) },
  { id: 'l3', name: 'What I loved', rules: rules({ source: 'history', mediaType: 'any', minMyRating: 8 }) },
];
const NEW_COUNTS = { l2: 2 };
const POSTERS = ['Past Summers', 'The Harbor Lights', 'Quiet Days', 'Night Shift'].map((title, i) => ({ id: `p${i}`, title, posterPath: null }));

function Dialog({ onClose, onCreated, start = rules({ source: 'watchlist', mediaType: 'movie' }), count = 14 }) {
  const [name, setName] = useState('Short movies to watch next');
  const [draft, setDraft] = useState(start);
  return (
    <SmartListStageBDialogView
      name={name} onName={setName}
      rules={draft} onRules={setDraft}
      catalog={GENRE_NAMES} hasServices
      count={count} counting={count == null} fromTmdb={draft.source === 'discover'}
      posters={count ? POSTERS : []}
      onSubmit={() => onCreated(name, draft)}
      onClose={onClose}
      art={noArt}
    />
  );
}

function Preview({ lists = LISTS, loading = false, premium = true, readOnly = false, dialog = false }) {
  const [creating, setCreating] = useState(dialog);
  const [note, setNote] = useState('');
  return (
    <div style={{ padding: '0 16px', background: 'var(--bg)', minHeight: '100vh' }}>
      <SmartListStageBView
        cards={lists.map(list => smartListCard(list, { catalog: GENRE_NAMES, newCount: NEW_COUNTS[list.id] })).filter(Boolean)}
        loading={loading}
        premium={premium}
        onNew={readOnly ? null : () => setCreating(true)}
        onOpen={(card) => setNote(`opened ${card.name}`)}
        onUnlock={() => setNote('premium')}
      />
      {creating && <Dialog onClose={() => setCreating(false)} onCreated={(name, saved) => { setCreating(false); setNote(`created ${name}: ${saved.mediaType}, ${saved.source}, ${saved.genreIds.join('+') || 'any genre'}`); }} />}
      <p role="status" style={{ position: 'absolute', left: -9999 }}>{note}</p>
    </div>
  );
}

export default {
  title: 'Lists/Smart list (Stage B)',
  component: SmartListStageBView,
  parameters: { ...figma('SmartListStageB'), layout: 'fullscreen' },
};

export const Lists = { render: () => <Preview /> };
export const Free = { render: () => <Preview premium={false} /> };
export const Loading = { render: () => <Preview loading /> };
export const Empty = { render: () => <Preview lists={[]} /> };
export const NewSmartList = { render: () => <Preview dialog /> };

/* ── Interaction tests ── */
export const OpenAList = {
  tags: ['interaction-test'],
  render: () => <Preview />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect([...canvasElement.querySelectorAll('.sl-row-meta')].map(el => el.textContent)[0]).toBe('My watchlist · Movies · Comedy · Under 2 hours');
    await expect(canvas.getByText(SMART_LISTS.newCount(2))).toBeInTheDocument();
    // Premium: no upgrade card.
    await expect(canvas.queryByRole('button', { name: S.premium.open })).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: S.openList('What I loved') }));
    await expect(canvas.getByText('opened What I loved')).toBeInTheDocument();
  },
};

export const FreeSeesPremium = {
  tags: ['interaction-test'],
  render: () => <Preview premium={false} lists={[]} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(S.empty.title)).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: S.premium.open }));
    await expect(canvas.getByText('premium')).toBeInTheDocument();
  },
};

export const BuildRulesAndCreate = {
  tags: ['interaction-test'],
  render: () => <Preview />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: S.newSmartList }));
    // The dialog is drawn on the page body, outside the story's own element.
    const dialog = within(await within(document.body).findByRole('dialog', { name: SMART_LISTS.newSmartList }));
    await expect(dialog.getByText(S.matchNow(14))).toBeInTheDocument();
    // A row opens its choices in place; one choice closes it again.
    await userEvent.click(dialog.getByRole('button', { name: /^Media/ }));
    await userEvent.click(dialog.getByRole('button', { name: SMART_LISTS.types.tv }));
    await expect(dialog.getByRole('button', { name: /^Media/ })).toHaveTextContent(SMART_LISTS.types.tv);
    await expect(dialog.getByRole('button', { name: /^Media/ })).toHaveAttribute('aria-expanded', 'false');
    // Add a rule: genres are several at once, so the row stays open.
    await userEvent.click(dialog.getByRole('button', { name: S.addRule }));
    await userEvent.click(dialog.getByRole('button', { name: SMART_LISTS.genresLabel }));
    await userEvent.click(dialog.getByRole('button', { name: 'Drama' }));
    await userEvent.click(dialog.getByRole('button', { name: 'Mystery' }));
    await expect(dialog.getByRole('button', { name: /^Genres/ })).toHaveTextContent('Drama or Mystery');
    await userEvent.click(dialog.getByRole('button', { name: 'Drama' }));
    await expect(dialog.getByRole('button', { name: /^Genres/ })).toHaveTextContent('Mystery');
    const hide = dialog.getByRole('switch', { name: S.hideWatched });
    await expect(hide).toHaveAttribute('aria-checked', 'true');
    await userEvent.click(hide);
    await expect(hide).toHaveAttribute('aria-checked', 'false');
    await userEvent.click(dialog.getByRole('button', { name: S.create }));
    await expect(canvas.getByText('created Short movies to watch next: tv, watchlist, 9648')).toBeInTheDocument();
  },
};

export const RemoveARule = {
  tags: ['interaction-test'],
  render: () => <Preview dialog />,
  play: async () => {
    const dialog = within(await within(document.body).findByRole('dialog', { name: SMART_LISTS.newSmartList }));
    await userEvent.click(dialog.getByRole('button', { name: S.addRule }));
    await userEvent.click(dialog.getByRole('button', { name: S.ruleLabels.onlyServices }));
    await expect(dialog.getByRole('button', { name: new RegExp(`^${S.ruleLabels.onlyServices}`) })).toHaveTextContent(S.servicesValue);
    await userEvent.click(dialog.getByRole('button', { name: new RegExp(`^${S.ruleLabels.onlyServices}`) }));
    await userEvent.click(dialog.getByRole('button', { name: S.removeRule }));
    await expect(dialog.queryByRole('button', { name: new RegExp(`^${S.ruleLabels.onlyServices}`) })).toBeNull();
    // Media and From are the frame of the list: changed, never removed.
    await userEvent.click(dialog.getByRole('button', { name: /^From/ }));
    await expect(dialog.queryByRole('button', { name: S.removeRule })).toBeNull();
  },
};
