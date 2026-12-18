import { useState } from 'react';
import { expect, userEvent, within } from 'storybook/test';
import ShareCardStageB from '../components/stageB/ShareCardStageB.jsx';
import ShareCardStageBView from '../components/stageB/ShareCardStageBView.jsx';
import { PROFILE_STAGE_B } from '@plot/core/copy/profileStageB.js';
import { SHARE_CARDS } from '@plot/core/copy/shareCards.js';
import { buildShareCards, CARD_IDS } from '@plot/core/shareCards.js';
import { shareStep, shareUnlockLine } from '@plot/core/shareCardStageB.js';
import { figma } from './figma.js';

// The share sheet (behind STAGE_B_ENABLED). The cards are the live ones, built
// from a made-up history: negative ids are not TMDB ids, and there are no
// posters. The pop-up is drawn in a portal on the page body, so the tests look
// there.
const S = PROFILE_STAGE_B.sheet;
const TODAY = new Date(2026, 11, 15);
const OWNER = { id: 'story', username: 'savannah', display_name: 'Savannah' };

// Twelve titles through 2026 and six more in November, on six nights in a row
// up to today: the year, streak and month cards unlock, the rest stay locked.
function makeEntries() {
  const rows = [];
  const push = (date) => rows.push({ id: rows.length + 1, tmdb_id: -(rows.length + 1), media_type: 'movie', title: `Made-up title ${rows.length + 1}`, poster_path: null, watched_at: date, rating: 8, note: null, dnf: false, genre_ids: [18], created_at: `${date}T20:00:00Z` });
  for (let i = 0; i < 12; i++) push(`2026-${String(i % 10 + 1).padStart(2, '0')}-0${i % 9 + 1}`);
  for (let i = 0; i < 6; i++) push(`2026-11-${10 + i}`);
  for (let i = 0; i < 6; i++) push(`2026-12-${10 + i}`);
  return rows;
}
const CARDS = buildShareCards({ entries: makeEntries(), details: new Map(), genreName: () => 'Drama', year: 2026, now: TODAY, profile: OWNER, topFive: false });

function Sheet({ preset, loading = false }) {
  const [open, setOpen] = useState(true);
  return (
    <div style={{ minHeight: '100vh', padding: 24, background: 'var(--bg)' }}>
      <button type="button" className="btn btn-secondary" onClick={() => setOpen(true)}>Open the sheet</button>
      {open && <ShareCardStageB cards={loading ? [] : CARDS} loading={loading} preset={preset} profile={OWNER} source="story" onClose={() => setOpen(false)} />}
    </div>
  );
}

// The sheet alone, with a plain block where the card goes, so the buttons can be tested without making an image.
function Preview() {
  const [format, setFormat] = useState('post');
  const [index, setIndex] = useState(0);
  const [note, setNote] = useState('');
  const card = CARDS[index];
  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg)' }}>
      <ShareCardStageBView
        titleKey={card.id === CARD_IDS.MONTH_WRAP ? 'month' : 'card'}
        format={format}
        onFormat={setFormat}
        index={index}
        count={CARDS.length}
        onStep={(by) => setIndex(i => shareStep(i, by, CARDS.length))}
        preview={<div style={{ width: '100%', height: '100%', background: 'var(--surface-sunken)' }} />}
        previewSize={format === 'story' ? { width: 180, height: 320 } : { width: 360, height: 240 }}
        lockLine={card.available ? null : shareUnlockLine(card, SHARE_CARDS)}
        status={note}
        onCopyLink={() => setNote(S.linkCopied)}
        onSaveImage={() => setNote(S.imageSaved)}
        onShare={() => setNote(S.imageCopied)}
        onClose={() => setNote('closed')}
      />
    </div>
  );
}

export default {
  title: 'Profile/Share card (Stage B)',
  component: ShareCardStageBView,
  parameters: { ...figma('ShareCardStageB'), layout: 'fullscreen' },
};

/** The month card, the one the Figma frame draws. */
export const YourMonth = { render: () => <Sheet preset={CARD_IDS.MONTH_WRAP} /> };
export const YourYear = { render: () => <Sheet preset={CARD_IDS.HIGHLIGHTS} /> };
export const NotUnlockedYet = { render: () => <Sheet preset={CARD_IDS.PERSON} /> };
export const Loading = { render: () => <Sheet preset={CARD_IDS.MONTH_WRAP} loading /> };

/* ── Interaction tests ── */
export const FormatAndCards = {
  tags: ['interaction-test'],
  render: () => <Preview />,
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body);
    await expect(page.getByRole('dialog', { name: S.titles.card })).toBeInTheDocument();
    await userEvent.click(page.getByRole('tab', { name: S.story }));
    await expect(page.getByRole('tab', { name: S.story })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('button', { name: S.previousCard })).toBeDisabled();
    await expect(page.getByText(S.pager(1, CARDS.length))).toBeInTheDocument();
    await userEvent.click(page.getByRole('button', { name: S.nextCard }));
    await expect(page.getByText(S.pager(2, CARDS.length))).toBeInTheDocument();
    await userEvent.click(page.getByRole('button', { name: S.share }));
    await expect(page.getByText(S.imageCopied)).toBeInTheDocument();
    await userEvent.click(page.getByRole('button', { name: S.copyLink }));
    await expect(page.getByText(S.linkCopied)).toBeInTheDocument();
  },
};

export const LockedCardCannotBeSent = {
  tags: ['interaction-test'],
  render: () => <Preview />,
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body);
    const locked = CARDS.findIndex(card => !card.available);
    for (let i = 0; i < locked; i++) await userEvent.click(page.getByRole('button', { name: S.nextCard }));
    await expect(page.getByText(S.locked)).toBeInTheDocument();
    await expect(page.getByText(shareUnlockLine(CARDS[locked], SHARE_CARDS))).toBeInTheDocument();
    await expect(page.getByRole('button', { name: S.share })).toBeDisabled();
    // The link is still theirs to copy.
    await expect(page.getByRole('button', { name: S.copyLink })).toBeEnabled();
  },
};

export const RealCardOpensAndCloses = {
  tags: ['interaction-test'],
  render: () => <Sheet preset={CARD_IDS.MONTH_WRAP} />,
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body);
    // The month card carries the Figma frame's title; the card is the live ShareCard.
    const dialog = await page.findByRole('dialog', { name: S.titles.month });
    await expect(dialog.querySelector('.shb-scaler')).not.toBeNull();
    await expect(page.getByRole('button', { name: S.share })).toBeEnabled();
    await userEvent.keyboard('{Escape}');
    await expect(page.queryByRole('dialog')).toBeNull();
  },
};
