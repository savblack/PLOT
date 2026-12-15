import React from 'react';
import { addons, types, useParameter } from 'storybook/manager-api';
import { IconButton } from 'storybook/internal/components';

// A "Figma" button in the toolbar for stories that name their Figma component
// (parameters.design, set with figma() from src/stories/figma.js). It reads
// the same parameter @storybook/addon-designs does, so that addon can replace
// this file later without touching a story.
const ID = 'plot/figma-link';

function FigmaLink() {
  const design = useParameter('design', null);
  if (!design?.url) return null;
  return React.createElement(
    IconButton,
    {
      key: ID,
      title: `Open ${design.name || 'this component'} in Figma`,
      onClick: () => window.open(design.url, '_blank', 'noopener'),
    },
    'Figma',
  );
}

addons.register(ID, () => {
  addons.add(`${ID}/tool`, {
    type: types.TOOL,
    title: 'Open in Figma',
    match: ({ viewMode, tabId }) => viewMode === 'story' && !tabId,
    render: FigmaLink,
  });
});
