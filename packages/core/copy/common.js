// Shared copy: used by the web app and every surface on both platforms.
// Lives in @plot/core/copy so the two platforms can't drift word by word;
// apps/web/src/copy/common.js re-exports it so src/copy stays the single place
// the web app and the Storybook Content page look for copy.

// Shared UI chrome copy used across multiple surfaces (buttons, generic
// actions). Add an entry here when the same word/phrase is repeated in three
// or more components; copy used in only one place stays local to that file's
// copy module (see src/copy/<surface>.js) until it's reused elsewhere.
//
// None of these vary by region (see src/utils/spelling.js for the words that
// do) — they're identical in every English dialect Plot supports.

export const COMMON = {
  // The in-page button on a locked Premium feature. It opens the upgrade
  // sheet. One label for every gate.
  seePremium: 'See Premium',
  cancel: 'Cancel',
  import: 'Import',
  save: 'Save',
  close: 'Close',
  edit: 'Edit',
  delete: 'Delete',
  done: 'Done',
  confirm: 'Confirm',
  add: 'Add',
  remove: 'Remove',
  back: 'Back',
  // Beside a control that saves the moment you change it.
  saved: 'Saved',
  next: 'Next',
  continue: 'Continue',
  submit: 'Submit',
  share: 'Share',
  copied: 'Copied!',
  like: 'Like',
  unlike: 'Unlike',
  someone: 'Someone', // fallback display name when a user has no name/username set
  addComment: 'Add a comment',
  genericError: 'Something went wrong on our end. Check your connection and try again.',
  select: 'Select',
  deselect: 'Deselect',
  sending: 'Sending…',
  saving: 'Saving…',
  // The quiet way out of a Home card (Finishing touches).
  dismiss: 'Dismiss',
  send: 'Send',
  turnOn: 'Turn on',
  turnOff: 'Turn off',
  none: 'None',
  notSet: 'Not set',
  syncing: 'Syncing…',
  clearSearch: 'Clear search',
  searchTitles: 'Search titles',
  privacyPolicy: 'Privacy Policy',
  communityStandards: 'Community Standards',
  termsOfService: 'Terms of Service',
  loading: 'Loading…',
};
