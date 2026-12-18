// The shared loading, empty and error states (Stage B; Figma "Web / States"
// and "Mobile / States", component "EmptyState"). Shared by web and iPhone.
// What a screen says when it is empty is that screen's own copy; this is the
// wording every screen shares. A string another catalog module already owns
// is read from there.

import { BROWSE } from './browse.js';

export const STATE_STAGE_B = {
  // Something did not load. The same three lines on every screen.
  error: {
    title: 'That didn’t load',
    body: 'Something went wrong on our side. Your library is safe.',
    retry: BROWSE.retry,
  },
};
