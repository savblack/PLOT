// What both Stage B profile pages (ProfileStageB.jsx, PublicProfileStageB.jsx)
// draw from one loaded profile. A hook, so it lives outside the component files.
import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { SOCIAL_LINKS } from '@plot/core/profileFields.js';
import { profileShelves } from '@plot/core/profileStageB.js';
import { useApp } from '../../hooks/useApp.js';
import { favoriteWords } from '../../utils/spelling.js';
import { safeImageSrc } from '../../utils/safeImageSrc.js';

/**
 * What both profile pages draw from one loaded profile: the name, the links,
 * the shelves, and what a tap on a cover does.
 * @param {{ profile: any, data: any, locked?: boolean }} input  `data` is what usePublicProfile returned
 */
// One line per sub-page, spelled out, so each is a route router.jsx declares.
const SEE_ALL_PATHS = {
  history: (username) => `/u/${username}/history`,
  favourites: (username) => `/u/${username}/favourites`,
  lists: (username) => `/u/${username}/lists`,
};

export function useProfilePage({ profile, data, locked = false }) {
  const { user: viewer, openPanel, watchlist, profile: viewerProfile, screenReadOnly } = useApp();
  const navigate = useNavigate();
  const { topMovies, topTv, favourites, recent, watching, wantToWatch, customLists } = data;
  const sections = profile?.profile_sections;
  const { shelves } = useMemo(
    () => profileShelves({ locked, sections, topMovies, topTv, favourites, recent, watching, wantToWatch, customLists }),
    [locked, sections, topMovies, topTv, favourites, recent, watching, wantToWatch, customLists],
  );
  const username = profile?.username || '';
  const links = SOCIAL_LINKS
    .filter(({ key }) => profile?.links?.[key])
    .map(({ key, label, url }) => ({ key, label, href: url(profile.links[key]) }));
  const canSave = !!viewer && !screenReadOnly;
  return {
    name: profile ? (profile.display_name || profile.username) : '',
    username,
    avatarUrl: safeImageSrc(profile?.avatar_url) ?? null,
    isPremium: !!profile?.is_premium,
    isSupporter: !!profile?.is_supporter,
    bio: profile?.bio || null,
    links,
    shelves,
    favoritesLabel: favoriteWords(viewerProfile?.region).plural,
    onBack: () => navigate(-1),
    onOpen: (card) => openPanel(card.tmdbId, card.mediaType),
    isSaved: (card) => watchlist.isInList(card.tmdbId),
    onToggleSave: canSave
      ? (card) => watchlist.toggle({ id: card.tmdbId, media_type: card.mediaType, title: card.title, poster_path: card.posterPath })
      : null,
    // The three pages behind "See all" are the live ones (/u/:username/history, /favourites, /lists).
    onSeeAll: (section) => navigate(SEE_ALL_PATHS[section](username)),
  };
}
