/**
 * The building blocks of Stage B's Home page on iPhone (Figma "Proposal / Home
 * feed · 4 After the 3, Home page"): the big image cards (For You, Library,
 * On this day, Calendar), the poster shelves with the title on the poster, the
 * "All caught up" card, the news shelf and the Top 10 by platform chart. HomeStageB.tsx
 * decides which of them to show and hands each its data and its actions; this
 * file only draws them, so every card on the page looks like its neighbours.
 */
import { ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Dimensions, Image, ScrollView, StyleSheet, Text, TouchableOpacity, View, type ViewInstance } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { HOME_STAGE_B } from '@plot/core/copy/homeStageB.js';
import { NEWS } from '@plot/core/copy/news.js';
import { useUserArtwork } from '@plot/core/useUserArtwork.js';
import { backdropUrl, posterUrl, Palette, alpha, fontFamily, fontSize, palettes, radii, spacing } from '../../lib/tokens';
import { useTheme } from '../../contexts/ThemeContext';
import Icon from '../Icon';

const P = HOME_STAGE_B.page;
const INK = palettes.light.imageInk;
const SHADE = palettes.light.imageShade;
const NEWS_SCRIM = [alpha(SHADE, 0), alpha(SHADE, 0.7)] as const;
const CARD_SCRIM = [alpha(SHADE, 0), alpha(SHADE, 0.55), alpha(SHADE, 0.92)] as const;
const POSTER_SCRIM = [alpha(SHADE, 0.35), alpha(SHADE, 0), alpha(SHADE, 0.85)] as const;
const TILE_W = 150;
const NEWS_W = 280;

/** The title a piece of artwork belongs to, so a Premium viewer's own choice
 *  (custom artwork, @plot/core/useUserArtwork.js) is drawn in its place. */
export type ArtworkOf = { id: number; mediaType: 'movie' | 'tv' };

export type CardAction = {
  icon: 'check' | 'bookmark' | 'upload' | 'more' | 'close' | 'plus' | 'bell' | 'chevronRight';
  label: string;
  spoken: string;
  onPress: () => void;
  disabled?: boolean;
  filled?: boolean;
};

/* ── All caught up ── */

export function CaughtUpCard({ title, body }: { title: string; body: string }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  return (
    <View style={styles.caught} accessible accessibilityLabel={`${title}. ${body}`}>
      <View style={styles.caughtDot}><Icon name="check" size={20} color={colors.accentSecondary} strokeWidth={2.25} /></View>
      <View style={styles.caughtText}>
        <Text style={styles.caughtTitle}>{title}</Text>
        <Text style={styles.caughtBody}>{body}</Text>
      </View>
    </View>
  );
}

/* ── Image card ── */

export function ImageCard({
  badge, artPath, artworkOf, backdrop = false, kind, title, meta, line, progress, strip, actions, onOpen, openLabel,
}: {
  badge: string;
  artPath?: string | null;
  /** Whose artwork `artPath` is, for a custom choice. */
  artworkOf?: ArtworkOf;
  /** Wide artwork (a backdrop path) instead of the poster. */
  backdrop?: boolean;
  /** The small caps line above the title; the Library card has none. */
  kind?: string;
  title: string;
  meta?: string;
  line?: string;
  /** 0 to 1: a thin bar along the bottom (a show part-watched). */
  progress?: number;
  /** A week strip under the badge (the Calendar card). */
  strip?: ReactNode;
  actions: CardAction[];
  onOpen: () => void;
  openLabel: string;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const art = useUserArtwork();
  const chosen = artworkOf ? art.path(artworkOf.mediaType, artworkOf.id, backdrop ? 'backdrop' : 'poster') : null;
  const uri = backdrop ? backdropUrl(chosen || artPath, 'w780') : posterUrl(chosen || artPath, 'w780');
  return (
    <View style={styles.imageCard}>
      {uri ? <Image source={{ uri }} style={StyleSheet.absoluteFill} resizeMode="cover" /> : null}
      <LinearGradient colors={CARD_SCRIM} locations={[0.25, 0.65, 1]} style={StyleSheet.absoluteFill} pointerEvents="none" />
      <TouchableOpacity style={StyleSheet.absoluteFill} activeOpacity={0.9} onPress={onOpen} accessibilityRole="button" accessibilityLabel={openLabel} />
      <View style={styles.cardTop} pointerEvents="box-none">
        <View style={styles.badge}><Text style={styles.badgeText} numberOfLines={1}>{badge.toUpperCase()}</Text></View>
        {strip}
      </View>
      <View style={styles.cardRail}>
        {actions.map(action => (
          <TouchableOpacity
            key={action.label}
            style={styles.cardAction}
            activeOpacity={0.75}
            onPress={action.onPress}
            disabled={action.disabled}
            hitSlop={{ top: 4, bottom: 4, left: 6, right: 6 }}
            accessibilityRole="button"
            accessibilityLabel={action.spoken}
            accessibilityState={{ disabled: !!action.disabled }}
          >
            <Icon name={action.icon} size={24} color={colors.imageTextPrimary} filled={action.filled} strokeWidth={1.75} />
            <Text style={styles.cardActionLabel} numberOfLines={1}>{action.label}</Text>
          </TouchableOpacity>
        ))}
      </View>
      <View style={styles.cardInfo} pointerEvents="none">
        {kind ? <Text style={styles.cardKind} numberOfLines={1}>{kind.toUpperCase()}</Text> : null}
        <Text style={styles.cardTitle} numberOfLines={2}>{title}</Text>
        {meta ? <Text style={styles.cardMeta} numberOfLines={1}>{meta}</Text> : null}
        {line ? <Text style={styles.cardLine} numberOfLines={2}>{line}</Text> : null}
      </View>
      {progress != null ? (
        <View style={styles.cardBar} pointerEvents="none">
          <View style={[styles.cardBarFill, { width: `${Math.round(Math.max(0, Math.min(1, progress)) * 100)}%` }]} />
        </View>
      ) : null}
    </View>
  );
}

/** The Calendar card's week: seven days, today ringed, a dot under each day with something out.
 *  An empty day that has not gone yet shows a plus and can be tapped (`onAddDay`). */
export function WeekStrip({ days, onAddDay }: {
  days: { key: string; letter: string; num: number; today: boolean; dot: boolean; past: boolean; label: string }[];
  onAddDay?: (day: { key: string; label: string }) => void;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  return (
    <View style={styles.week}>
      {days.map(day => {
        const canAdd = !!onAddDay && !day.dot && !day.past;
        const body = (
          <>
            <Text style={styles.weekLetter}>{day.letter}</Text>
            <View style={[styles.weekNum, day.today && styles.weekNumToday]}>
              <Text style={[styles.weekNumText, day.today && styles.weekNumTextToday]}>{day.num}</Text>
            </View>
            {canAdd
              ? <Text style={styles.weekPlus}>+</Text>
              : <View style={[styles.weekDot, day.dot && styles.weekDotOn]} />}
          </>
        );
        return canAdd ? (
          <TouchableOpacity
            key={day.key}
            style={styles.weekDay}
            activeOpacity={0.75}
            onPress={() => onAddDay?.({ key: day.key, label: day.label })}
            hitSlop={{ top: 6, bottom: 6, left: 2, right: 2 }}
            accessibilityRole="button"
            accessibilityLabel={HOME_STAGE_B.page.week.addOneFor(day.label)}
          >
            {body}
          </TouchableOpacity>
        ) : (
          <View key={day.key} style={styles.weekDay} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">{body}</View>
        );
      })}
    </View>
  );
}

/* ── Poster shelf ── */

export type ShelfTile = {
  key: string;
  title: string;
  posterPath?: string | null;
  /** A whole image address, used instead of posterPath (a book or game cover). */
  artUri?: string | null;
  /** A rank on the poster's top left: "#1". Left off for everything else. */
  label?: string;
  /** The grey line under the title. */
  caption: string;
  onOpen: () => void;
  /** Whose poster this is, for a custom choice. */
  artworkOf?: ArtworkOf;
  /** Draws a bookmark on the poster's top right. Left off where the title is already the person's own. */
  onToggleSave?: () => void;
  saved?: boolean;
};

/**
 * The round bookmark on a poster or a chart row: one tap saves, another removes.
 * On a poster it is the dark circle, and the pink circle with the solid glyph once
 * saved, the same as More like this on a title page (Savannah, 28 Dec 2026).
 */
function SaveDot({ saved, title, onPress, onImage }: { saved: boolean; title: string; onPress: () => void; onImage: boolean }) {
  const { colors } = useTheme();
  const ink = !onImage ? colors.textPrimary : saved ? colors.onAccentFill : colors.imageTextPrimary;
  const dot = (
    <TouchableOpacity style={onImage ? [saveDot.press, saveDot.onPoster, { backgroundColor: saved ? colors.accentFill : colors.imageScrim }] : saveDot.press} activeOpacity={0.75} onPress={onPress} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
      accessibilityRole="button" accessibilityState={{ selected: saved }} accessibilityLabel={saved ? HOME_STAGE_B.unsave(title) : HOME_STAGE_B.save(title)}>
      <Icon name="bookmark" size={onImage ? 16 : 18} color={ink} filled={saved} />
    </TouchableOpacity>
  );
  return dot;
}
const SAVE_DOT = 32;
const saveDot = StyleSheet.create({
  press: { width: SAVE_DOT, height: SAVE_DOT, alignItems: 'center', justifyContent: 'center' },
  onPoster: { position: 'absolute', top: spacing.sm, right: spacing.sm, borderRadius: SAVE_DOT / 2 },
});

export function PosterShelf({ title, sub, tiles, onSeeAll, seeAllLabel, note }: {
  title: string; sub?: string; tiles: ShelfTile[]; onSeeAll?: () => void; seeAllLabel?: string;
  /** A line under the shelf. */
  note?: string;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const art = useUserArtwork();
  if (tiles.length === 0) return null;
  return (
    <View style={styles.shelf}>
      <View style={styles.shelfHead}>
        <View style={styles.shelfTitles}>
          <Text style={styles.shelfTitle} accessibilityRole="header" numberOfLines={2}>{title}</Text>
          {sub ? <Text style={styles.shelfSub}>{sub}</Text> : null}
        </View>
        {onSeeAll ? (
          <TouchableOpacity style={styles.seeAll} onPress={onSeeAll} hitSlop={{ top: 8, bottom: 8, left: 12, right: 8 }} accessibilityRole="button" accessibilityLabel={seeAllLabel}>
            <Icon name="chevronRight" size={20} color={colors.textPrimary} />
          </TouchableOpacity>
        ) : null}
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.railBleed} contentContainerStyle={styles.rail}>
        {tiles.map(tile => {
          const chosen = tile.artworkOf ? art.path(tile.artworkOf.mediaType, tile.artworkOf.id, 'poster') : null;
          const uri = tile.artUri || posterUrl(chosen || tile.posterPath, 'w342');
          return (
            // The bookmark sits beside the poster's own button, not inside it, so a
            // tap on it saves without also opening the title.
            <View key={tile.key}>
            <TouchableOpacity style={styles.tile} activeOpacity={0.85} onPress={tile.onOpen} accessibilityRole="button" accessibilityLabel={HOME_STAGE_B.forYou.open(tile.title)}>
              <View style={styles.poster}>
                {uri ? <Image source={{ uri }} style={StyleSheet.absoluteFill} resizeMode="cover" /> : null}
                <LinearGradient colors={POSTER_SCRIM} locations={[0, 0.4, 1]} style={StyleSheet.absoluteFill} pointerEvents="none" />
                {/* No kind label on the artwork (Savannah, 26 Dec 2026): the caption under the tile says what it is. */}
                <Text style={styles.posterTitle} numberOfLines={2}>{tile.title}</Text>
              </View>
              <Text style={styles.tileTitle} numberOfLines={1}>{tile.title}</Text>
              <Text style={styles.tileCaption} numberOfLines={1}>{tile.caption}</Text>
            </TouchableOpacity>
            {tile.onToggleSave ? <SaveDot saved={!!tile.saved} title={tile.title} onPress={tile.onToggleSave} onImage /> : null}
            </View>
          );
        })}
      </ScrollView>
      {note ? <Text style={styles.shelfNote}>{note}</Text> : null}
    </View>
  );
}

/* ── In the news ── */

export type NewsTile = {
  key: string; source: string; headline: string; meta: string; title: string;
  backdropPath?: string | null; posterPath?: string | null;
  /** Opens the publication's article. */
  onRead: () => void;
  /** Opens the title the story is about, in Plot. */
  onOpenTitle: () => void;
  /** Save (the title the story is about) and Share (the publication's link), drawn on the artwork like Home's picture cards. */
  actions: CardAction[];
};

/**
 * One post per card: Plot's artwork for the title (opens the title), then the
 * publication's name, its headline in full and the link to its article.
 */
// How often, at most, the shelf's place on screen is measured while Home scrolls.
const NEWS_SEEN_CHECK_MS = 200;

/**
 * `onSeen` is called once, when half the shelf is on screen. `scrollY` is
 * Home's scroll position: the shelf sits well down the page, so it is measured
 * as the page moves (and once when it is laid out).
 */
export function NewsShelf({ posts, title = NEWS.title, sub = NEWS.sub, scrollY, onSeen }: {
  posts: NewsTile[];
  /** Home's "In the news" unless given: the profile's Reading list passes its own. */
  title?: string; sub?: string;
  scrollY?: Animated.Value; onSeen?: () => void;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const shelfRef = useRef<ViewInstance>(null);
  const seen = useRef(false);
  const onSeenRef = useRef(onSeen);
  useEffect(() => { onSeenRef.current = onSeen; }, [onSeen]);
  const check = useCallback(() => {
    if (seen.current) return;
    shelfRef.current?.measureInWindow((_x, y, _width, height) => {
      if (seen.current || !(height > 0)) return;
      const middle = y + height / 2;
      if (middle <= 0 || middle >= Dimensions.get('window').height) return;
      seen.current = true;
      onSeenRef.current?.();
    });
  }, []);
  const shown = posts.length > 0;
  useEffect(() => {
    if (!shown || !scrollY) return undefined;
    let last = 0;
    const id = scrollY.addListener(() => {
      if (seen.current) return;
      const now = Date.now();
      if (now - last < NEWS_SEEN_CHECK_MS) return;
      last = now;
      check();
    });
    return () => scrollY.removeListener(id);
  }, [shown, scrollY, check]);
  if (!shown) return null;
  return (
    <View ref={shelfRef} style={styles.shelf} onLayout={check} collapsable={false}>
      <View style={styles.shelfHead}>
        <View style={styles.shelfTitles}>
          <Text style={styles.shelfTitle} accessibilityRole="header" numberOfLines={2}>{title}</Text>
          <Text style={styles.shelfSub}>{sub}</Text>
        </View>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.railBleed} contentContainerStyle={styles.rail}>
        {posts.map(post => {
          const uri = backdropUrl(post.backdropPath) || posterUrl(post.posterPath, 'w342');
          return (
            <View key={post.key} style={styles.news}>
              {/* Save, Share and Read sit on the artwork, an icon over its word, a smaller
                  cut of the stack on Home's picture cards (Savannah, 29 Dec 2026). Beside the artwork's own button,
                  not inside it, so a tap on one does not also open the title. */}
              <View>
                <TouchableOpacity style={styles.newsArt} activeOpacity={0.85} onPress={post.onOpenTitle} accessibilityRole="button" accessibilityLabel={HOME_STAGE_B.feed.open(post.title)}>
                  {/* TMDB has no picture for some titles that are only announced: the title's name stands in. */}
                  {uri ? <Image source={{ uri }} style={StyleSheet.absoluteFill} resizeMode="cover" /> : <Text style={styles.newsNoArt} numberOfLines={3}>{post.title}</Text>}
                  {/* A scrim on the trailing side only, so the two white actions stay legible on a bright picture. */}
                  <LinearGradient colors={NEWS_SCRIM} start={{ x: 0.45, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} pointerEvents="none" />
                </TouchableOpacity>
                <View style={styles.newsRail}>
                  {post.actions.map(action => (
                    <TouchableOpacity key={action.label} style={styles.newsAction} activeOpacity={0.75} onPress={action.onPress} hitSlop={{ top: 3, bottom: 3, left: 8, right: 8 }}
                      accessibilityRole="button" accessibilityLabel={action.spoken} accessibilityState={{ selected: !!action.filled }}>
                      <Icon name={action.icon} size={18} color={colors.imageTextPrimary} filled={action.filled} strokeWidth={1.9} />
                      <Text style={styles.newsActionLabel} numberOfLines={1}>{action.label}</Text>
                    </TouchableOpacity>
                  ))}
                  {/* Read, with an arrow out of Plot: the publication's own article. */}
                  <TouchableOpacity style={styles.newsAction} activeOpacity={0.75} onPress={post.onRead} hitSlop={{ top: 3, bottom: 3, left: 8, right: 8 }}
                    accessibilityRole="link" accessibilityLabel={NEWS.opens(post.headline, post.source)}>
                    <Icon name="arrowUpRight" size={18} color={colors.imageTextPrimary} strokeWidth={1.9} />
                    <Text style={styles.newsActionLabel} numberOfLines={1}>{NEWS.read}</Text>
                  </TouchableOpacity>
                </View>
              </View>
              <TouchableOpacity style={styles.newsCopy} activeOpacity={0.7} onPress={post.onRead} accessibilityRole="link" accessibilityLabel={NEWS.opens(post.headline, post.source)}>
                <Text style={styles.newsSource} numberOfLines={1}>{post.source.toUpperCase()}</Text>
                <Text style={styles.newsHeadline}>{post.headline}</Text>
                <Text style={styles.tileCaption} numberOfLines={1}>{post.meta}</Text>
              </TouchableOpacity>
            </View>
          );
        })}
      </ScrollView>
    </View>
  );
}

/* ── Top 10 by platform ── */

export type ChartRow = { id: number; title: string; poster_path: string | null; media_type: 'movie' | 'tv'; _rank: number };
export type ChartPlatform = { key: string; id: string; name: string; logo_path: string | null; movies: ChartRow[]; tv: ChartRow[] };

export function PlatformChartCard({ platforms, onOpen, onCustomize, isSaved, onToggleSave }: {
  /** With both, each row ends in a bookmark. */
  isSaved?: (row: ChartRow) => boolean;
  onToggleSave?: (row: ChartRow) => void;
  platforms: ChartPlatform[]; onOpen: (id: number, mediaType: 'movie' | 'tv') => void;
  /** Opens the services picker. Given while no services are picked: the chart shows the default platforms and says so. */
  onCustomize?: () => void;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const art = useUserArtwork();
  const [pick, setPick] = useState(0);
  const [kind, setKind] = useState<'tv' | 'movies'>('tv');
  if (platforms.length === 0) return null;
  const platform = platforms[Math.min(pick, platforms.length - 1)];
  // A platform with only one kind of chart shows that one.
  const effective: 'tv' | 'movies' = platform[kind].length ? kind : kind === 'tv' ? 'movies' : 'tv';
  const rows = platform[effective].slice(0, 10);
  return (
    <View style={styles.shelf}>
      <View style={styles.shelfTitles}>
        <Text style={styles.shelfTitle} accessibilityRole="header">{P.charts.title}</Text>
        <Text style={styles.shelfSub}>{P.charts.sub}</Text>
      </View>
      <View style={styles.chart}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chartPlatforms}>
          {platforms.map((p, i) => {
            const on = i === pick;
            const logo = p.logo_path ? `https://image.tmdb.org/t/p/w92${p.logo_path}` : null;
            return (
              <TouchableOpacity key={p.key} style={styles.platform} activeOpacity={0.75} onPress={() => setPick(i)} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={p.name}>
                <View style={[styles.platformDot, on && styles.platformDotOn]}>
                  {logo ? <Image source={{ uri: logo }} style={styles.platformLogo} resizeMode="cover" /> : <Text style={styles.platformInitial}>{p.name.charAt(0)}</Text>}
                </View>
                <Text style={[styles.platformName, on && styles.platformNameOn]} numberOfLines={1}>{p.name.replace('Amazon ', '').replace(' Video', '').replace(' Plus', '+')}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
        {/* TV or Movies: two words with a line under the one that is on, the same
            tabs as the top of Home and For You. A kind this platform has no chart
            for is dimmed and cannot be picked. */}
        <View style={styles.kinds} accessibilityRole="tablist">
          {(['tv', 'movies'] as const).map(k => {
            const on = effective === k;
            const none = platform[k].length === 0;
            return (
              <TouchableOpacity key={k} style={[styles.kind, none && styles.kindNone]} activeOpacity={0.75} onPress={() => setKind(k)} disabled={none} hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }} accessibilityRole="tab" accessibilityState={{ selected: on, disabled: none }}>
                <Text style={[styles.kindText, on && styles.kindTextOn]}>{k === 'tv' ? P.charts.tv : P.charts.movies}</Text>
                <View style={[styles.kindLine, on && styles.kindLineOn]} />
              </TouchableOpacity>
            );
          })}
        </View>
        <View style={styles.chartRows}>
          {rows.map((row, i) => {
            const uri = posterUrl(art.path(row.media_type, row.id, 'poster') || row.poster_path, 'w154');
            const rank = row._rank ?? i + 1;
            return (
              <View key={`${row.media_type}-${row.id}`} style={styles.chartRowWrap}>
              <TouchableOpacity style={styles.chartRow} activeOpacity={0.75} onPress={() => onOpen(row.id, row.media_type)} accessibilityRole="button" accessibilityLabel={HOME_STAGE_B.forYou.open(row.title)}>
                <Text style={[styles.chartRank, rank <= 3 && styles.chartRankTop]}>{rank}</Text>
                <View style={styles.chartPoster}>{uri ? <Image source={{ uri }} style={StyleSheet.absoluteFill} resizeMode="cover" /> : null}</View>
                <View style={styles.chartText}>
                  <Text style={styles.chartTitle} numberOfLines={1}>{row.title}</Text>
                  <Text style={styles.chartSub} numberOfLines={1}>{P.charts.rowSub(row.media_type === 'tv' ? P.charts.tv : P.charts.movie)}</Text>
                </View>
              </TouchableOpacity>
              {onToggleSave ? <SaveDot saved={!!isSaved?.(row)} title={row.title} onPress={() => onToggleSave(row)} onImage={false} /> : null}
              </View>
            );
          })}
        </View>
        {/* Under the chart (Savannah, 28 Dec 2026): what is showing, and the way to change it. */}
        {onCustomize ? (
          <View style={styles.chartFoot}>
            <Text style={styles.chartFootText}>{P.charts.customize.body}</Text>
            {/* A round plus beside the line, not a button under it (Savannah, 28 Dec 2026). */}
            <TouchableOpacity style={styles.chartFootAction} activeOpacity={0.75} onPress={onCustomize} hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
              accessibilityRole="button" accessibilityLabel={P.charts.customize.action}>
              <Icon name="plus" size={18} color={colors.onAccentFill} />
            </TouchableOpacity>
          </View>
        ) : null}
      </View>
    </View>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  // All caught up
  caught: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.lg, borderWidth: 1, borderColor: colors.border, borderRadius: 20, backgroundColor: colors.surface },
  caughtDot: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceRaised },
  caughtText: { flex: 1, minWidth: 0, gap: 2 },
  caughtTitle: { fontFamily: fontFamily.sansBold, fontSize: fontSize.md, lineHeight: 22, color: colors.textPrimary },
  caughtBody: { fontFamily: fontFamily.sans, fontSize: fontSize.sm, lineHeight: 18, color: colors.textSecondary },

  // Image card
  imageCard: { height: 320, borderRadius: 28, overflow: 'hidden', backgroundColor: INK, justifyContent: 'flex-end' },
  cardTop: { position: 'absolute', top: spacing.md, left: spacing.md, right: spacing.md, gap: spacing.sm },
  badge: { alignSelf: 'flex-start', paddingVertical: 4, paddingHorizontal: spacing.md, borderRadius: radii.pill, backgroundColor: colors.imageChip },
  badgeText: { fontFamily: fontFamily.sansBold, fontSize: fontSize.xs, lineHeight: 14, letterSpacing: 0.88, color: colors.imageTextPrimary },
  cardRail: { position: 'absolute', right: spacing.md, bottom: spacing.lg, gap: 14, alignItems: 'center' },
  cardAction: { alignItems: 'center', gap: 2, minWidth: 64 },
  cardActionLabel: { fontFamily: fontFamily.sans, fontSize: fontSize.sm, lineHeight: 18, color: colors.imageTextPrimary },
  cardInfo: { paddingLeft: spacing.lg, paddingRight: 96, paddingBottom: spacing.lg, gap: 4 },
  cardKind: { fontFamily: fontFamily.sansBold, fontSize: fontSize.xs, lineHeight: 14, letterSpacing: 0.88, color: colors.imageTextSecondary },
  cardTitle: { fontFamily: fontFamily.display, fontSize: 28, lineHeight: 32, letterSpacing: -0.6, color: colors.imageTextPrimary },
  cardMeta: { fontFamily: fontFamily.sans, fontSize: fontSize.md, lineHeight: 22, color: colors.imageTextSecondary },
  cardLine: { fontFamily: fontFamily.sans, fontSize: fontSize.sm, lineHeight: 18, color: colors.imageTextSecondary },
  cardBar: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 4, backgroundColor: 'rgba(255,255,255,0.22)' },
  cardBarFill: { height: 4, backgroundColor: colors.accentFill },

  // Week strip
  week: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: spacing.xs },
  weekDay: { alignItems: 'center', gap: 2, minWidth: 32 },
  weekLetter: { fontFamily: fontFamily.sansBold, fontSize: fontSize.xs, lineHeight: 14, color: colors.imageTextSecondary },
  weekNum: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  weekNumToday: { backgroundColor: colors.accentFill },
  weekNumText: { fontFamily: fontFamily.sans, fontSize: fontSize.md, lineHeight: 20, color: colors.imageTextPrimary },
  weekNumTextToday: { fontFamily: fontFamily.sansBold, color: colors.onAccentFill },
  weekDot: { width: 4, height: 4, borderRadius: 2, backgroundColor: 'transparent' },
  weekPlus: { height: 4, lineHeight: 12, fontFamily: fontFamily.sansBold, fontSize: fontSize.xs, color: colors.imageTextPrimary, textAlignVertical: 'center' },
  weekDotOn: { backgroundColor: colors.imageTextPrimary },

  // Poster shelf
  shelf: { gap: spacing.lg },
  shelfHead: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: spacing.lg },
  shelfTitles: { flex: 1, minWidth: 0, gap: 4 },
  shelfTitle: { fontFamily: fontFamily.displaySemi, fontSize: 22, lineHeight: 26, letterSpacing: -0.33, color: colors.textPrimary },
  shelfNote: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.sm, lineHeight: 18, color: colors.textSecondary },
  shelfSub: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.sm, lineHeight: 18, color: colors.textMuted },
  seeAll: { minHeight: 32, justifyContent: 'center' },
  railBleed: { marginHorizontal: -spacing.lg },
  rail: { gap: spacing.md, paddingHorizontal: spacing.lg },
  tile: { width: TILE_W, gap: 2 },
  poster: { width: TILE_W, aspectRatio: 0.66, borderRadius: 24, overflow: 'hidden', backgroundColor: INK, justifyContent: 'flex-end', padding: spacing.md, marginBottom: spacing.sm },
  posterTitle: { fontFamily: fontFamily.displaySemi, fontSize: 18, lineHeight: 22, color: colors.imageTextPrimary },
  tileTitle: { fontFamily: fontFamily.sansBold, fontSize: fontSize.md, lineHeight: 20, color: colors.textPrimary },
  tileCaption: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.sm, lineHeight: 18, color: colors.textMuted },
  news: { width: NEWS_W, gap: spacing.sm },
  newsArt: { width: NEWS_W, aspectRatio: 16 / 9, borderRadius: 24, overflow: 'hidden', backgroundColor: INK },
  newsCopy: { gap: 4 },
  newsSource: { fontFamily: fontFamily.sansBold, fontSize: fontSize.xs, lineHeight: 16, letterSpacing: 0.6, color: colors.textMuted },
  newsHeadline: { fontFamily: fontFamily.sansBold, fontSize: fontSize.md, lineHeight: 22, color: colors.textPrimary },
  newsNoArt: { position: 'absolute', left: spacing.lg, right: 72, bottom: spacing.lg, fontFamily: fontFamily.displaySemi, fontSize: 20, lineHeight: 24, color: colors.imageTextPrimary },
  newsRail: { position: 'absolute', right: spacing.sm, top: 0, bottom: 0, justifyContent: 'center', gap: 8, alignItems: 'center' },
  newsAction: { alignItems: 'center', gap: 1, minWidth: 48 },
  newsActionLabel: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.xs, lineHeight: 14, color: colors.imageTextPrimary },


  // Top 10 by platform
  chartFoot: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingTop: spacing.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  chartFootText: { flex: 1, minWidth: 0, fontFamily: fontFamily.sansMedium, fontSize: fontSize.sm, lineHeight: 18, color: colors.textSecondary },
  chartFootAction: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.accentFill },
  chart: { gap: spacing.md, padding: spacing.lg, borderWidth: 1, borderColor: colors.border, borderRadius: 24, backgroundColor: colors.surface },
  chartPlatforms: { gap: spacing.md },
  platform: { alignItems: 'center', gap: 6, width: 64 },
  // A rounded square, the shape of the services' own app icons (it was a circle: Savannah, 26 Dec 2026).
  platformDot: { width: 48, height: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', backgroundColor: colors.surfaceRaised, borderWidth: 2, borderColor: 'transparent' },
  platformDotOn: { borderColor: colors.accentText },
  // The service's own square mark fills the square.
  platformLogo: { width: '100%', height: '100%' },
  platformInitial: { fontFamily: fontFamily.sansBold, fontSize: fontSize.md, lineHeight: 22, color: colors.textSecondary },
  platformName: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.sm, lineHeight: 18, color: colors.textMuted },
  platformNameOn: { fontFamily: fontFamily.sansBold, color: colors.textPrimary },
  kinds: { flexDirection: 'row', gap: spacing.xl, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  kind: { minHeight: 40, justifyContent: 'flex-end', gap: 6 },
  kindNone: { opacity: 0.4 },
  kindText: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.md, lineHeight: 22, color: colors.textMuted },
  kindTextOn: { fontFamily: fontFamily.sansBold, color: colors.textPrimary },
  kindLine: { height: 2, borderRadius: 1, backgroundColor: 'transparent' },
  kindLineOn: { backgroundColor: colors.accentText },
  chartRows: { gap: spacing.sm },
  chartRowWrap: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  chartRow: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 64 },
  chartRank: { width: 22, textAlign: 'center', fontFamily: fontFamily.displaySemi, fontSize: 20, lineHeight: 24, color: colors.textMuted },
  chartRankTop: { color: colors.accentText },
  chartPoster: { width: 40, height: 60, borderRadius: 8, overflow: 'hidden', backgroundColor: colors.surfaceSunken },
  chartText: { flex: 1, minWidth: 0, gap: 2 },
  chartTitle: { fontFamily: fontFamily.sansBold, fontSize: fontSize.md, lineHeight: 20, color: colors.textPrimary },
  chartSub: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.sm, lineHeight: 18, color: colors.textMuted },
});
