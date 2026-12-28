// The news shelf on Home. Shared by web and iPhone.
//
// A post's headline is the publication's own and is never reworded here: these
// are only the words Plot puts around it.

export const NEWS = {
  title: 'In the news',
  sub: 'The latest entertainment headlines',
  // The link under a headline, and what a screen reader says for the whole post.
  readAt: (source) => `Read at ${source}`,
  opens: (headline, source) => `${headline}. Opens the story at ${source}.`,
};
