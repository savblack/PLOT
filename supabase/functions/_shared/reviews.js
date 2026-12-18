// Reviews on What's On.
//
// A review is a long-form piece about one title: what critics and viewers made
// of it, and who it suits. It is a marketing_posts row like any other guide,
// marked payload.series = 'review', so it needs no table or post type of its
// own. Its body is the same markdown the weekly roundup uses (artwork, a
// trailer, links in the text), so the feed renders it with that renderer.
//
// No imports: the edge function and the Node tests both load this file.

/** payload.series on a review's row. */
export const REVIEW_SERIES = 'review';
/** The chip on one review. */
export const REVIEW_LABEL = 'Review';
/** The filter's name on What's On. */
export const REVIEWS_LABEL = 'Reviews';
/** `?type=` value for the filter. It is not a post_type. */
export const REVIEWS_FILTER = 'reviews';
/** The `src` a review's save links are counted under. */
export const REVIEW_SAVE_SRC = 'whats_on_review';

/** True for a review's row. */
export const isReview = (post) =>
  post?.post_type === 'guide' && post?.payload?.series === REVIEW_SERIES;
