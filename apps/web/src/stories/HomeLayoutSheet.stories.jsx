import { useState } from 'react';
import HomeLayoutSheet from '../components/HomeLayoutSheet.jsx';
import {
  defaultHomeLayout, moveHomeSection, setHomeSectionVisible, stageBMoveIndex, stageBShelfOrder,
} from '@plot/core/homeLayout.js';
import { isDefaultStageBShelves } from '@plot/core/homeLayout.js';

// The sheet with the real layout rules and no persistence: drag, nudge, hide
// and reset all work, nothing is written anywhere. Only the shelves Stage B
// Home can move are listed.
const LABELS = { weekly: 'Top 20 this week', streaming: 'Now on streaming', anticipated: 'Most anticipated', platforms: 'Top 10 by platform' };
const noop = () => {};

function Preview({ initial = defaultHomeLayout(), error = null }) {
  const [layout, setLayout] = useState(initial);
  const sections = stageBShelfOrder(layout).map(id => ({ id, label: LABELS[id] }));
  const move = (id, to) => setLayout(l => moveHomeSection(l, id, stageBMoveIndex(l, id, to)));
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
      />
    </div>
  );
}

export default { title: 'Home/Customize Home', component: Preview, parameters: { layout: 'fullscreen' } };
export const Default = {};
export const Customized = {
  args: { initial: setHomeSectionVisible(moveHomeSection(defaultHomeLayout(), 'anticipated', 0), 'weekly', false) },
};
export const SaveFailed = { args: { error: { message: 'offline' } } };
