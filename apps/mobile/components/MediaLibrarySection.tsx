/**
 * The Books, games and anime view of Library (Show menu > Books, games and anime). Hidden
 * while MEDIA_CATALOG_ENABLED is off. The RN counterpart of web's
 * MediaLibraryView.jsx: loading, counting, filtering and the line under each
 * title come from @plot/core (useMediaLibrary, mediaShelves), so the two apps
 * show the same library.
 *
 * Every item is the same poster a movie gets (PosterArt: 2:3, the cover
 * filling the frame, so a square audiobook cover loses its sides). Savannah,
 * 6 Dec 2026; "One poster for every media" in
 * docs/design/shared-design-system.md.
 */
import { useCallback, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useRouter, type Href } from 'expo-router';
import { useMediaLibrary } from '@plot/core/useMediaLibrary.js';
import { LIBRARY_KINDS } from '@plot/core/mediaStats.js';
import { filterLibrary, libraryCard, libraryCounts } from '@plot/core/mediaShelves.js';
import { MEDIA_LIBRARY } from '@plot/core/copy/mediaLibraryView.js';
import { useTheme } from '../contexts/ThemeContext';
import { Palette, fontFamily, fontSize, spacing } from '../lib/tokens';
import Button from './Button';
import Chip from './Chip';
import EmptyState, { EmptyNote } from './EmptyState';
import Loader from './Loader';
import { PosterArt, PosterCaption, POSTER_GAP, posterColumnWidth } from './PosterCard';

const KINDS = LIBRARY_KINDS as readonly Kind[];

type Kind = 'book' | 'audiobook' | 'game' | 'anime' | 'manga';

export default function MediaLibrarySection({ signedIn }: { signedIn: boolean }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const router = useRouter();
  const { rows, error, loading, active, reload } = useMediaLibrary({ signedIn });
  const [kind, setKind] = useState<'all' | Kind>('all');
  // Library stays mounted under an item's page, so a status change or a
  // removal made there would still show the old row on the way back. Ask
  // again each time the screen comes back into view. Not on the first focus:
  // the hook has just loaded. (Web leaves the route, so it reloads anyway.)
  const seen = useRef(false);
  useFocusEffect(useCallback(() => {
    if (seen.current) reload();
    seen.current = true;
  }, [reload]));

  if (!active) return null;
  if (loading && !rows.length) return <Loader fill={false} />;
  if (error && !rows.length) {
    return <EmptyState title={MEDIA_LIBRARY.loadFailedTitle} action={<Button label={MEDIA_LIBRARY.retry} size="sm" onPress={reload} />} />;
  }

  const counts = libraryCounts(rows);
  const total = KINDS.reduce((sum, k) => sum + counts[k].total, 0);
  if (!total) return <EmptyState title={MEDIA_LIBRARY.emptyTitle} body={MEDIA_LIBRARY.emptyBody} />;

  const shown = filterLibrary(rows, { kinds: kind === 'all' ? [...KINDS] : [kind] });
  const width = posterColumnWidth();
  return (
    <View style={styles.wrap}>
      <View style={styles.filters} accessibilityRole="radiogroup" accessibilityLabel={MEDIA_LIBRARY.filterLabel}>
        <Chip label={MEDIA_LIBRARY.all} accessibilityRole="radio" quiet selected={kind === 'all'} count={total} onPress={() => setKind('all')} />
        {KINDS.map(k => (
          <Chip key={k} label={MEDIA_LIBRARY.kinds[k]} accessibilityRole="radio" selected={kind === k} count={counts[k].total} onPress={() => setKind(k)} />
        ))}
      </View>
      {shown.length === 0 && kind !== 'all' ? (
        <EmptyNote style={styles.note}>{MEDIA_LIBRARY.emptyKind[kind]}</EmptyNote>
      ) : (
        <View style={styles.grid}>
          {shown.map(row => {
            const card = libraryCard(row);
            return (
              <Pressable
                key={card.id}
                style={{ width }}
                accessibilityRole="button"
                accessibilityLabel={[card.title, card.meta, card.percent != null ? MEDIA_LIBRARY.progress(card.percent) : null].filter(Boolean).join(', ')}
                onPress={() => router.push({ pathname: '/(app)/media/[id]', params: { id: row.media_item_id } } as unknown as Href)}
              >
                <PosterArt uri={card.coverUrl} width={width}>
                  {!card.coverUrl && <View style={styles.blank}><Text style={styles.initial}>{card.title.charAt(0).toUpperCase()}</Text></View>}
                  {card.percent != null && (
                    <View style={styles.track}>
                      <View style={[styles.fill, { width: `${card.percent}%` }]} />
                    </View>
                  )}
                </PosterArt>
                <PosterCaption title={card.title} meta={card.meta} />
              </Pressable>
            );
          })}
        </View>
      )}
    </View>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  wrap: { paddingHorizontal: spacing.xl },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.lg },
  grid: { flexDirection: 'row', flexWrap: 'wrap', columnGap: POSTER_GAP, rowGap: spacing.lg },
  note: { paddingVertical: spacing.lg },
  blank: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center' },
  initial: { fontFamily: fontFamily.display, fontSize: fontSize.hero, color: colors.textMuted },
  // How far through, along the foot of the cover: the accent like every other
  // progress fill, on the same sunken track a list's progress bar uses.
  track: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 4, backgroundColor: colors.surfaceSunken },
  fill: { height: '100%', backgroundColor: colors.accent },
});
