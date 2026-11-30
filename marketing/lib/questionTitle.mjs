export const resolveQuestionTitle = async (post, fetchDetails) => {
  const title = post.payload?.title || post.tmdb_refs?.[0];
  const ref = post.tmdb_refs?.[0];
  const mediaType = title?.media_type || ref?.media_type;
  const id = title?.tmdb_id || title?.id || ref?.id;
  if (!title || !(title.title || title.name)) throw new Error('Question needs a title before rendering');
  let resolved = title;
  if (!title.poster_path && !title.backdrop_path && (mediaType === 'movie' || mediaType === 'tv') && id) {
    const details = await fetchDetails(`/${mediaType}/${id}`);
    resolved = { ...title, ...details };
  }
  if (!resolved.poster_path && !resolved.backdrop_path) {
    throw new Error('Question needs a title with artwork before rendering');
  }
  return { ...resolved, title: resolved.title || resolved.name || title.title || title.name };
};
