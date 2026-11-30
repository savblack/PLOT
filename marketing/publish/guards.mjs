import { officialTrailerUrl } from '../../supabase/functions/_shared/copySchema.js';

const YOUTUBE_LINK = /https:\/\/(?:www\.)?(?:youtube\.com\/watch\?v=|youtu\.be\/)[A-Za-z0-9_-]{11}(?![A-Za-z0-9_-])/i;
const LIMITS = { x: 280, instagram: 2200, threads: 500 };

/** Return publication text or a refusal reason without changing the post. */
export const trailerCaption = (post, platform, text) => {
  if (post?.post_type !== 'trailer') return { text, reason: null };
  const topicKey = String(post.topic_key || '').split(':').at(-1);
  const topicUrl = /^[A-Za-z0-9_-]{11}$/.test(topicKey)
    ? `https://www.youtube.com/watch?v=${topicKey}` : null;
  const url = officialTrailerUrl(post.payload?.trailer_url)
    || officialTrailerUrl(post.copy?.trailer_url) || topicUrl;
  if (!url) return { text, reason: 'trailer has no resolvable YouTube URL' };
  const caption = String(text || '');
  const result = YOUTUBE_LINK.test(caption) ? caption : `${caption.trimEnd()}\n${url}`;
  if (result.length > LIMITS[platform]) {
    return { text, reason: `${platform} trailer caption exceeds ${LIMITS[platform]} characters with its YouTube link` };
  }
  return { text: result, reason: null };
};

/** Buffer must never receive a social post without an image. */
export const imageBlockReason = (imageUrls) =>
  Array.isArray(imageUrls) && imageUrls.some((url) => typeof url === 'string' && url.trim())
    ? null : 'social publication has no image URL';
