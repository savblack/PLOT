// Colours that belong to someone else's brand: Google's "G", the import
// sources' logos and marks. They are not theme colours and must never change
// with the theme, so they live here and not in tokens.js. Both apps read them
// from this one file, so a source looks the same on web and iPhone.
//
// Two sources are drawn in different colours on web and iPhone today (`max`
// and `apple`). Both are kept as they were; picking one is a design call.

export const brandColors = {
  google: { blue: '#4285F4', green: '#34A853', yellow: '#FBBC05', red: '#EA4335' },
  netflix: '#E50914',
  prime: '#00A8E0',
  disney: '#113CCF',
  // Web's Max blue; iPhone draws HBO's purple (maxHbo).
  max: '#002BE7',
  maxHbo: '#6B2D8B',
  // Web's mid grey; iPhone draws a near black (appleDark).
  apple: '#555555',
  appleDark: '#1C1C1E',
  plex: '#E5A00D',
  simkl: '#1F80E0',
  imdb: '#F5C518',
  tvtime: '#FFD600',
  // The mark's dark ink on the yellow IMDb and TV Time squares.
  markInk: '#111111',
  letterboxd: { ground: '#14181C', orange: '#FF8000', green: '#00E054', blue: '#40BCF4' },
  tmdb: { ground: '#0D253F', mark: '#01B4E4' },
};
