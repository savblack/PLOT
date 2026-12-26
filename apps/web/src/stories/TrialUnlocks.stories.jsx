import { useState } from 'react';
import { expect, within } from 'storybook/test';
import HomeLayoutSheet from '../components/HomeLayoutSheet.jsx';
import EpisodeAlertsView from '../components/EpisodeAlertsView.jsx';
import TrialStageBNoticeView from '../components/stageB/TrialStageBNoticeView.jsx';
import { addHomePin, defaultHomeLayout, isDefaultStageBShelves, removeHomePin, stageBShelfOrder } from '@plot/core/homeLayout.js';
import { pinOptions } from '@plot/core/homePins.js';
import { defaultUiPrefs } from '@plot/core/uiPrefs.js';
import { premiumExtrasOn } from '@plot/core/freeType.js';
import { canCreateCustomList } from '@plot/core/premium.js';
import { DISCOVER_VIEW } from '@plot/core/copy/discoverView.js';

// Every Premium feature during the 14 days (Savannah, 25 Dec 2026), as an
// account inside them sees it. Each gate asks the one rule, premiumExtrasOn,
// with the plan the database would return on day 3. After14Days hands the
// same surfaces the plan from day 15 without Premium: locked again, with the
// saved pins kept. No account, no network; nothing is saved.
const DAY_3 = { freeType: null, trialStarted: true, trialEndsAt: '2027-01-15T00:00:00Z', trialEnded: false, premium: false, picked: false, canChange: false, canChangeAt: null };
const DAY_15 = { ...DAY_3, trialEnded: true, freeType: 'screen' };
const LABELS = { weekly: 'Top 20 this week', streaming: 'Now on streaming', anticipated: 'Most anticipated', platforms: 'Top 10 by platform' };
const lists = [{ id: 'l1', name: 'Comfort rewatches' }, { id: 'l2', name: 'Date night' }];
const noop = () => {};
// A fictional show; no TMDB ids involved.
const next = { when: 'Fri 9 Jan', label: 'Season 5 premiere' };

function Surfaces({ plan, part = 'page' }) {
  const extras = premiumExtrasOn(false, plan) === true;
  const [layout, setLayout] = useState(() => addHomePin(defaultHomeLayout(), { kind: 'list', id: 'l1' }));
  const sections = stageBShelfOrder(layout).map(id => ({ id, label: LABELS[id] }));
  const label = (pin) => (pin.kind === 'watchlist' ? 'Watchlist' : lists.find(l => l.id === pin.id)?.name);
  if (part === 'pins') return (
    <div style={{ height: '100dvh' }}>
      <HomeLayoutSheet
        sections={sections}
        layout={layout}
        isDefault={isDefaultStageBShelves(layout)}
        error={null}
        onMove={noop}
        onNudge={noop}
        onToggle={noop}
        onReset={noop}
        onClose={noop}
        prefs={defaultUiPrefs()}
        onDensity={noop}
        onCardStyle={noop}
        premium={extras}
        pins={layout.pins.map(pin => ({ key: `${pin.kind}:${pin.id}`, pin, label: label(pin) }))}
        pinGroups={pinOptions({ layout, lists, follows: [] })}
        onPin={(pin) => setLayout(l => addHomePin(l, pin))}
        onUnpin={(pin) => setLayout(l => removeHomePin(l, pin))}
        onNudgePin={noop}
        onUpgrade={noop}
      />
    </div>
  );
  return (
    <div style={{ minHeight: '100vh', padding: 16, background: 'var(--bg)', display: 'grid', gap: 16, alignContent: 'start' }}>
      {plan === DAY_3 && <TrialStageBNoticeView stage="start" daysLeft={12} onSeePremium={noop} onDismiss={noop} />}
      <p style={{ margin: 0, color: 'var(--text-muted)' }} data-testid="list-cap">
        {canCreateCustomList(7, extras) ? 'An eighth list can be made.' : 'No new list past five.'}
      </p>
      <div style={{ maxWidth: 520 }}>
        <EpisodeAlertsView title="Slow Lane" on ready busy={false} error={false} next={next} isPremium={extras}
          defaultMenuOpen onToggle={noop} onSubscribe={noop} onDownload={noop} />
      </div>
    </div>
  );
}

export default { title: 'Plans/Trial unlocks everything', parameters: { layout: 'fullscreen' } };

const body = () => within(document.body);

/** Day 3 of 14: the live calendar and lists past five are open. */
export const Day3OfTrial = {
  render: () => <Surfaces plan={DAY_3} />,
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId('list-cap')).toHaveTextContent('An eighth list can be made.');
  },
};

/** Day 3 of 14: pinned shelves in Customize Home are open. */
export const Day3PinnedShelves = {
  render: () => <Surfaces plan={DAY_3} part="pins" />,
  play: async () => {
    await expect(await body().findByText(DISCOVER_VIEW.customize.pinsBody)).toBeVisible();
    await expect(body().queryByText(DISCOVER_VIEW.customize.pinsLocked)).toBeNull();
  },
};

/** Day 15 without Premium: locked again. */
export const After14Days = {
  render: () => <Surfaces plan={DAY_15} />,
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId('list-cap')).toHaveTextContent('No new list past five.');
  },
};

/** Day 15 without Premium: pins locked; the saved pin is kept, not shown. */
export const After14DaysPinnedShelves = {
  render: () => <Surfaces plan={DAY_15} part="pins" />,
  play: async () => {
    await expect(await body().findByText(DISCOVER_VIEW.customize.pinsLocked)).toBeVisible();
  },
};

