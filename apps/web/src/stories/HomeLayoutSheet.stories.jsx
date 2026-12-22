import { useState } from 'react';
import HomeLayoutSheet from '../components/HomeLayoutSheet.jsx';
import {
  addHomePin, defaultHomeLayout, isDefaultStageBShelves, moveHomeSection, nudgeHomePin, removeHomePin,
  setHomeSectionVisible, stageBMoveIndex, stageBShelfOrder,
} from '@plot/core/homeLayout.js';
import { pinOptions } from '@plot/core/homePins.js';
import { defaultUiPrefs, setCardStyle, setDensity } from '@plot/core/uiPrefs.js';

// The sheet with the real layout rules and no persistence: drag, nudge, hide,
// pin, density and reset all work, nothing is written anywhere. Only the
// shelves Stage B Home can move are listed.
const LABELS = { weekly: 'Top 20 this week', streaming: 'Now on streaming', anticipated: 'Most anticipated', platforms: 'Top 10 by platform' };
const lists = [{ id: 'l1', name: 'Comfort rewatches' }, { id: 'l2', name: 'Date night' }];
const noop = () => {};

function Preview({ initial = defaultHomeLayout(), error = null, premium = true }) {
  const [layout, setLayout] = useState(initial);
  const [prefs, setPrefs] = useState(defaultUiPrefs());
  const sections = stageBShelfOrder(layout).map(id => ({ id, label: LABELS[id] }));
  const move = (id, to) => setLayout(l => moveHomeSection(l, id, stageBMoveIndex(l, id, to)));
  const label = (pin) => (pin.kind === 'watchlist' ? 'Watchlist' : lists.find(l => l.id === pin.id)?.name);
  return (
    <div style={{ height: '100dvh' }}>
      <HomeLayoutSheet
        sections={sections}
        layout={layout}
        isDefault={isDefaultStageBShelves(layout)}
        error={error}
        onMove={move}
        onNudge={(id, d) => move(id, sections.findIndex(s => s.id === id) + d)}
        onToggle={(id) => setLayout(l => setHomeSectionVisible(l, id))}
        onReset={() => setLayout(defaultHomeLayout())}
        onClose={noop}
        prefs={prefs}
        onDensity={(d) => setPrefs(p => setDensity(p, d))}
        onCardStyle={(c) => setPrefs(p => setCardStyle(p, c))}
        premium={premium}
        pins={layout.pins.map(pin => ({ key: `${pin.kind}:${pin.id}`, pin, label: label(pin) }))}
        pinGroups={pinOptions({ layout, lists, follows: [] })}
        onPin={(pin) => setLayout(l => addHomePin(l, pin))}
        onUnpin={(pin) => setLayout(l => removeHomePin(l, pin))}
        onNudgePin={(pin, d) => setLayout(l => nudgeHomePin(l, pin, d))}
        onUpgrade={noop}
      />
    </div>
  );
}

export default { title: 'Home/Customize Home', component: Preview, parameters: { layout: 'fullscreen' } };
export const Default = {};
export const Customized = {
  args: { initial: setHomeSectionVisible(moveHomeSection(defaultHomeLayout(), 'anticipated', 0), 'weekly', false) },
};
export const WithPins = {
  args: { initial: addHomePin(addHomePin(defaultHomeLayout(), { kind: 'watchlist' }), { kind: 'list', id: 'l1' }) },
};
export const FreeViewer = { args: { premium: false } };
export const SaveFailed = { args: { error: { message: 'offline' } } };
