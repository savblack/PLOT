/**
 * One watched entry — poster, title, date, rating, expandable note.
 *
 * Lives in components/ because History is a section of My Lists on web, not a
 * screen of its own. The rating label comes from @plot/core/history.js; this
 * file previously carried a byte-identical local copy, hoisted in Phase 1 and
 * never adopted.
 */
import { memo, useState, useMemo } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, LayoutAnimation } from 'react-native';
import { IconChevronDown } from './icons';
import ListRow from './ListRow';
import { HistoryEntry } from '../hooks/useHistory';
import { useMediaPanel } from '../contexts/MediaPanelContext';
import { useTheme } from '../contexts/ThemeContext';
import { posterUrl, Palette, fontFamily, fontSize, spacing, iconButtonSize } from '../lib/tokens';
import { displayPosterPath } from '@plot/core/artwork.js';
import { useUserArtwork } from '@plot/core/useUserArtwork.js';
import { historyRatingLabel } from '@plot/core/history.js';
import { shortDayMonth } from '@plot/core/date.js';
import { MEDIA } from '@plot/core/copy/media.js';

// Memoised: it is a row of a virtualized list (see HistorySection).
export default memo(function HistoryRow({ entry }: { entry: HistoryEntry }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { open: openPanel } = useMediaPanel();
  const [expanded, setExpanded] = useState(false);
  const art = useUserArtwork();
  const img   = posterUrl(displayPosterPath(art.apply(entry)), 'w92');
  const type  = entry.media_type === 'tv' ? MEDIA.series : MEDIA.movie;
  // watched_at is a calendar date stored as UTC midnight, so new Date() shows
  // the day before anywhere west of UTC. The core helper reads the digits.
  // Passing the entry's own year keeps it to "Nov 5": the month heading
  // above the row already carries the year.
  const date  = entry.watched_at
    ? shortDayMonth(entry.watched_at, Number(entry.watched_at.slice(0, 4)))
    : '';
  const ratingLabel = historyRatingLabel(entry.rating);
  const hasNote = !!entry.note;

  const openDetails = () => { if (entry.tmdb_id) openPanel(entry.tmdb_id, entry.media_type === 'tv' ? 'tv' : 'movie'); };
  const toggle = () => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setExpanded(v => !v);
  };

  return (
    <View style={styles.row}>
      <ListRow
        posterUri={img}
        title={entry.title}
        titleLines={2}
        onPress={openDetails}
        label={`View details for ${entry.title}`}
        below={(
          <View style={styles.rowMeta}>
            <View style={styles.typeBadge}>
              <Text style={styles.typeBadgeText}>{type}</Text>
            </View>
            {date ? <Text style={styles.rowDate}>{date}</Text> : null}
            {ratingLabel ? <Text style={styles.rowRating}>{ratingLabel}</Text> : null}
          </View>
        )}
        trailing={hasNote ? (
          // Own tap zone (with a hitSlop buffer well past the visible glyph) so a
          // fat-finger tap toggles the review instead of falling through to the
          // row's onPress, which opens the detail panel.
          <TouchableOpacity
            style={styles.rowToggle}
            hitSlop={{ top: 11, bottom: 11, left: 11, right: 11 }}
            onPress={toggle}
            accessibilityRole="button"
            accessibilityLabel={expanded ? `Hide review for ${entry.title}` : `Show review for ${entry.title}`}
            accessibilityState={{ expanded }}
          >
            <IconChevronDown size={iconButtonSize.sm * 0.5} color={colors.textMuted} strokeWidth={2.5} style={{ transform: [{ rotate: expanded ? '0deg' : '-90deg' }] }} />
          </TouchableOpacity>
        ) : null}
      />
      {hasNote && expanded && (
        // The note sits under the whole row, outside the shared row's press
        // target, so it carries the same tap itself.
        <Text style={styles.rowQuote} onPress={openDetails}>{entry.note}</Text>
      )}
    </View>
  );
});

const makeStyles = (colors: Palette) => StyleSheet.create({
  row: {
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  rowDate: {
    fontFamily: fontFamily.sans,
    fontSize: fontSize.xs,
    color: colors.textMuted,
  },
  rowMeta: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  rowQuote: {
    paddingTop: spacing.sm,
    paddingBottom: spacing.xs,
    fontFamily: fontFamily.display,
    fontSize: fontSize.sm,
    lineHeight: fontSize.sm * 1.3,
    color: colors.textSecondary,
  },
  rowRating: {
    fontFamily: fontFamily.sansBold,
    fontSize: fontSize.xs,
    color: colors.rating,
  },
  rowToggle: {
    width: iconButtonSize.sm,
    height: iconButtonSize.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  typeBadge: {},
  typeBadgeText: {
    fontFamily: fontFamily.sansBold,
    fontSize: 10,
    color: colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
});
