/**
 * The title page's sections (Figma "Mobile / Title / Movie", "TV" and
 * "Anime"; Stage B). Render only: TitleStageB.tsx owns the data and the
 * saves. The iPhone counterpart of web's stageB/TitleStageBView.jsx, with the
 * same wording (copy/titleStageB.js) and the same rows (@plot/core/titleStageB.js).
 */
import { useState } from 'react';
import { Image, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import type { TitleCastMember, TitleDetailRow, TitleEpisodeRow, TitleKind, TitleOffer, TitleStatus } from '@plot/core/titleStageB.js';
import { titleWriting } from '@plot/core/titleStageB.js';
import type { SignupLink } from '@plot/core/signupLinks.js';
import { TITLE_STAGE_B } from '@plot/core/copy/titleStageB.js';
import { alsoAsFolds, alsoAsShown } from '@plot/core/mediaItemPage.js';
import { PEOPLE as P } from '@plot/core/copy/people.js';
import { Palette, alpha, fontFamily, fontSize, palettes, radii, spacing } from '../../lib/tokens';
import { GlassRoundButton } from '../GlassSurface';
import Icon from '../Icon';
import { IconChevronLeft } from '../icons';
import Stars from '../Stars';
import { CastFollowCard, FollowPill } from '../people/FollowControls';
import { TrailerPlayer } from '../TrailerPlayer';
import { DISPLAY_MAX_FONT_SCALE, useAccessibilityTextSize } from '../../lib/a11y';

const T = TITLE_STAGE_B;
const KIND_NAMES: Record<TitleKind, string> = T.kinds;
const DETAIL_LABELS: Record<TitleDetailRow['key'], string> = T.detailRows;
// Charcoal behind a title with no artwork, so the cream text still reads (web's .tb-hero).
const HERO_GROUND = palettes.light.imageHeroGround;
// A scrim so the buttons and the title read on any artwork (web's .tb-hero-scrim).
const SCRIM_SOLID = palettes.light.imageScrimSolid;
const SCRIM = [alpha(SCRIM_SOLID, 0.45), alpha(SCRIM_SOLID, 0.05), alpha(SCRIM_SOLID, 0.58), alpha(SCRIM_SOLID, 0.92)] as const;
const SCRIM_STOPS = [0, 0.3, 0.7, 1] as const;
// Similar titles on the rail before "See all".
const SIMILAR_COUNT = 8;
const CARD_W = 132;
const HIT = { top: 8, bottom: 8, left: 8, right: 8 };

export type Styles = ReturnType<typeof makeTitleStyles>;
type Common = { styles: Styles; colors: Palette };

export type HeroTitle = {
  name: string; facts: string; backdrop: string | null;
  /** A movie's, show's or anime's kind. A book, audiobook, game or manga page passes `kindLabel` instead. */
  kind?: TitleKind;
  kindLabel?: string;
  /**
   * Softens the artwork. For a book's or a game's cover, which is upright: cut to
   * this wide frame it would show a sharp strip of its middle, lettering and all,
   * under the title. Blurred, it is the cover's colours, as a backdrop is.
   */
  blurRadius?: number;
};

export function Hero({ title, topInset = 0, onBack, onShare, onMore, favorite = null, styles, colors }: Common & {
  title: HeroTitle | null; onBack: () => void; onShare: (() => void) | null; onMore: (() => void) | null;
  /** The heart beside Share (Savannah, 29 Dec 2026). Null where Favorites is off or cannot be changed. */
  favorite?: { on: boolean; label: string; onToggle: () => void } | null;
  /** The status bar's height: the artwork runs up behind it and the buttons start below it. */
  topInset?: number;
}) {
  return (
    <View style={[styles.hero, { minHeight: styles.hero.minHeight + topInset, paddingTop: spacing.md + topInset }]}>
      {title?.backdrop ? (
        <>
          {/* Behind the status bar the artwork's own top edge is stretched upward, so its
              colours carry on into the bar and the picture's focus starts below it. */}
          {topInset > 0 ? (
            <View style={[styles.heroEdge, { height: topInset + 2 }]} pointerEvents="none">
              <Image source={{ uri: title.backdrop }} style={styles.heroEdgeArt} blurRadius={8} resizeMode="cover" />
            </View>
          ) : null}
          <Image
            source={{ uri: title.backdrop }}
            style={topInset > 0 ? [styles.heroArt, { top: topInset }] : StyleSheet.absoluteFill}
            resizeMode="cover"
            blurRadius={title.blurRadius}
          />
        </>
      ) : null}
      <LinearGradient colors={SCRIM} locations={SCRIM_STOPS} style={StyleSheet.absoluteFill} pointerEvents="none" />
      <View style={styles.heroTop}>
        <GlassRoundButton onPress={onBack} accessibilityLabel={T.back}>
          <IconChevronLeft size={20} color={colors.imageTextPrimary} />
        </GlassRoundButton>
        <View style={styles.heroActions}>
          {/* Clear glass until it is a favorite, then the accent: favourite is one of
              the accent's own uses. Share and More stay glass. */}
          {favorite ? (favorite.on ? (
            <TouchableOpacity style={styles.heroHeartOn} activeOpacity={0.75} onPress={favorite.onToggle} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityRole="button" accessibilityLabel={favorite.label} accessibilityState={{ selected: true }}>
              <Icon name="heart" size={20} color={colors.onAccentFill} filled />
            </TouchableOpacity>
          ) : (
            <GlassRoundButton onPress={favorite.onToggle} accessibilityLabel={favorite.label}>
              <Icon name="heart" size={20} color={colors.imageTextPrimary} />
            </GlassRoundButton>
          )) : null}
          {onShare ? (
            <GlassRoundButton onPress={onShare} accessibilityLabel={T.share}>
              <Icon name="upload" size={20} color={colors.imageTextPrimary} />
            </GlassRoundButton>
          ) : null}
          {onMore ? (
            <GlassRoundButton onPress={onMore} accessibilityLabel={T.more}>
              <Icon name="more" size={20} color={colors.imageTextPrimary} strokeWidth={2.4} />
            </GlassRoundButton>
          ) : null}
        </View>
      </View>
      {title ? (
        <View style={styles.heroText}>
          <Text style={styles.title} accessibilityRole="header" maxFontSizeMultiplier={DISPLAY_MAX_FONT_SCALE}>{title.name}</Text>
          {/* No kind chip over the artwork (Savannah, 27 Dec 2026): the kind leads the facts line. */}
          <Text style={styles.facts}>{[title.kindLabel ?? (title.kind ? KIND_NAMES[title.kind] : ''), title.facts].filter(Boolean).join(' · ')}</Text>
        </View>
      ) : null}
    </View>
  );
}

export type StatusProps = {
  value: TitleStatus; isMovie: boolean; readOnly: boolean; busy: boolean; error: string;
  rating: number;
  /** The review as stored, '' when there is none. */
  review: string;
  /** The private note as stored ('' when there is none), or null when this viewer cannot have one. */
  note: string | null;
  onToggleWant: () => void; onMarkWatched: () => void;
  /** Opens the menu of every other status, or null when there is nothing to choose. */
  onStatus: (() => void) | null;
  onRate: (picked: number) => void; onReview: () => void; onNote: () => void;
};

/** The status a title has, as the pill that opens the menu to change it. */
const STATUS_PILL = {
  watching: { label: T.watching, icon: 'play' },
  watched: { label: T.watched, icon: 'check' },
  dnf: { label: T.didntFinish, icon: null },
} as const;

/** A down arrow: the set has none, so the right arrow is turned a quarter. */
function Down({ color }: { color: string }) {
  return <View style={{ transform: [{ rotate: '90deg' }] }}><Icon name="chevronRight" size={14} color={color} strokeWidth={2.25} /></View>;
}

export function Status({ status, styles, colors }: Common & { status: StatusProps }) {
  const { value, readOnly, busy } = status;
  const saved = value === 'want';
  // Which writing buttons show is core's rule, shared with web.
  const writing = titleWriting({ status: value, readOnly, notesReady: status.note != null });
  // At the accessibility text sizes the two buttons stack, each as wide as its
  // label needs, instead of sharing one line and cutting both labels off.
  const half = useAccessibilityTextSize() ? null : styles.btnHalf;
  const pill = value === 'watching' || value === 'watched' || value === 'dnf' ? STATUS_PILL[value] : null;
  const pillTone = value === 'watching'
    ? { ground: colors.accentDim, ink: colors.accentText }
    : value === 'watched'
      ? { ground: colors.accentSecondaryDim, ink: colors.accentSecondary }
      : { ground: colors.surfaceSunken, ink: colors.textSecondary };
  const canReview = writing.review && !status.review;
  const canNote = writing.note && !status.note;
  return (
    <View style={styles.status}>
      {(value === 'none' || value === 'want') && (!readOnly || saved) ? (
        // Two equal buttons side by side: save it, or say where you are with it.
        // No bookmark on Want to watch (Savannah, 26 Dec 2026): the words are the button.
        <View style={[styles.statusPair, !half && styles.statusPairStacked]}>
          <TouchableOpacity
            style={[styles.btn, saved ? styles.btnSecondary : styles.btnPrimary, half, busy && styles.off]}
            activeOpacity={0.75}
            onPress={status.onToggleWant}
            disabled={busy}
            accessibilityRole="button"
            accessibilityState={{ selected: saved, disabled: busy }}
          >
            {saved ? <Icon name="check" size={16} color={colors.accentSecondary} strokeWidth={2.4} /> : null}
            <Text style={[styles.btnText, !saved && { color: colors.onAccentFill }]} numberOfLines={1}>{T.want}</Text>
          </TouchableOpacity>
          {status.onStatus ? (
            <TouchableOpacity
              style={[styles.btn, styles.btnSecondary, half, busy && styles.off]}
              activeOpacity={0.75}
              onPress={status.onStatus}
              disabled={busy}
              accessibilityRole="button"
              accessibilityState={{ disabled: busy }}
            >
              <Text style={styles.btnText} numberOfLines={1}>{T.watchStatus}</Text>
              <Down color={colors.textPrimary} />
            </TouchableOpacity>
          ) : null}
        </View>
      ) : null}

      {pill ? (
        <View style={styles.statusRow}>
          {/* The status is the button that changes it: Watching, Watched, Didn't finish, Want to watch or Clear. */}
          <TouchableOpacity
            style={[styles.statusPill, { backgroundColor: pillTone.ground }, busy && styles.off]}
            activeOpacity={0.75}
            onPress={status.onStatus ?? undefined}
            disabled={busy || !status.onStatus}
            accessibilityRole="button"
            accessibilityLabel={T.changeStatus(pill.label)}
            accessibilityState={{ disabled: busy || !status.onStatus }}
          >
            {pill.icon ? <Icon name={pill.icon} size={14} color={pillTone.ink} filled={pill.icon === 'play'} strokeWidth={2.4} /> : null}
            <Text style={[styles.statusPillText, { color: pillTone.ink }]} numberOfLines={1}>{pill.label}</Text>
            {status.onStatus ? <Down color={pillTone.ink} /> : null}
          </TouchableOpacity>
          {value === 'watching' && !readOnly ? (
            <TouchableOpacity style={[styles.btn, styles.btnPrimary, busy && styles.off]} activeOpacity={0.75} onPress={status.onMarkWatched} disabled={busy} accessibilityRole="button" accessibilityState={{ disabled: busy }}>
              <Icon name="check" size={16} color={colors.onAccentFill} strokeWidth={2.4} />
              <Text style={[styles.btnText, { color: colors.onAccentFill }]} numberOfLines={1}>{T.markWatched}</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      ) : null}

      {value === 'watched' || value === 'dnf' ? (
        // Stars a thumb can hit: 32pt glyphs in 44pt targets, on a line of their own.
        <View style={styles.rating}>
          <Text style={styles.overline}>{T.yourRating}</Text>
          <Stars value={status.rating} disabled={busy || readOnly} label={T.yourRating} onPick={status.onRate} starWidth={44} size={32} />
        </View>
      ) : null}

      {/* What has been written shows in full, and a tap edits it. */}
      {status.review ? (
        <TouchableOpacity style={styles.noteBox} activeOpacity={0.8} onPress={status.onReview} disabled={busy || !writing.review} accessibilityRole="button" accessibilityLabel={`${T.editReview}. ${status.review}`}>
          <View style={styles.noteHead}>
            <Text style={styles.overline}>{T.reviewBoxTitle}</Text>
            {writing.review ? <Text style={styles.noteEdit}>{T.editReview}</Text> : null}
          </View>
          <Text style={styles.noteText}>{status.review}</Text>
        </TouchableOpacity>
      ) : null}
      {status.note ? (
        <TouchableOpacity style={styles.noteBox} activeOpacity={0.8} onPress={status.onNote} disabled={!writing.note} accessibilityRole="button" accessibilityLabel={`${T.editNote}. ${status.note}`}>
          <View style={styles.noteHead}>
            <Text style={styles.overline}>{T.noteTitle}{T.factsSeparator}{T.notePrivacy}</Text>
            {writing.note ? <Text style={styles.noteEdit}>{T.editNote}</Text> : null}
          </View>
          <Text style={styles.noteText}>{status.note}</Text>
        </TouchableOpacity>
      ) : null}

      {/* Writing: a review once it has been watched, a private note at any time.
          Full-height buttons with a plus, where two small grey pills were easy to miss. */}
      {canReview || canNote ? (
        <View style={[styles.statusPair, !half && styles.statusPairStacked]}>
          {canReview ? (
            <TouchableOpacity style={[styles.btn, styles.btnOutline, half, busy && styles.off]} activeOpacity={0.75} onPress={status.onReview} disabled={busy} accessibilityRole="button" accessibilityState={{ disabled: busy }}>
              <Icon name="plus" size={16} color={colors.textPrimary} strokeWidth={2.25} />
              <Text style={styles.btnText} numberOfLines={1}>{T.writeReview}</Text>
            </TouchableOpacity>
          ) : null}
          {canNote ? (
            <TouchableOpacity style={[styles.btn, styles.btnOutline, half]} activeOpacity={0.75} onPress={status.onNote} accessibilityRole="button">
              <Icon name="plus" size={16} color={colors.textPrimary} strokeWidth={2.25} />
              <Text style={styles.btnText} numberOfLines={1}>{T.addNote}</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      ) : null}

      {readOnly ? <Text style={styles.readOnly}>{T.readOnly}</Text> : null}
      {status.error ? <Text style={styles.error} accessibilityRole="alert">{status.error}</Text> : null}
    </View>
  );
}

export type WatchProps = {
  yours: TitleOffer[]; others: TitleOffer[]; rentBuy: TitleOffer[]; networks: TitleOffer[];
  inTheaters: boolean; region: string | null;
  logo: (path: string | null) => string | null;
  signupFor: (offer: TitleOffer) => SignupLink | null;
  onSignup: (offer: TitleOffer, link: SignupLink) => void;
};

function ProviderChip({ offer, yours, watch, styles, colors }: Common & { offer: TitleOffer; yours: boolean; watch: WatchProps }) {
  const src = watch.logo(offer.logoPath);
  const link = watch.signupFor(offer);
  const inner = (
    <>
      <View style={[styles.providerMark, yours && { backgroundColor: colors.accentSecondaryFill }]}>
        {src
          ? <Image source={{ uri: src }} style={StyleSheet.absoluteFill} resizeMode="cover" />
          : <Text style={[styles.providerInitial, yours && { color: colors.onAccentSecondaryFill }]}>{offer.providerName.charAt(0).toUpperCase()}</Text>}
      </View>
      <Text style={styles.providerName} numberOfLines={1}>{offer.providerName}</Text>
      {yours ? <Text style={styles.providerNote} numberOfLines={1}>{T.included}</Text> : null}
    </>
  );
  const chip = [styles.provider, yours && styles.providerYours];
  // Plain labels. Only a service with a sign-up link (core/signupLinks.js) opens anything.
  if (!link) return <View style={chip}>{inner}</View>;
  return (
    <TouchableOpacity style={chip} activeOpacity={0.75} onPress={() => watch.onSignup(offer, link)} hitSlop={{ top: 6, bottom: 6 }} accessibilityRole="button" accessibilityLabel={T.signUpChip(offer.providerName)}>
      {inner}
    </TouchableOpacity>
  );
}

export function WhereToWatch({ watch, styles, colors }: Common & { watch: WatchProps }) {
  const { yours, others, rentBuy, networks, inTheaters, region } = watch;
  const group = (label: string, offers: TitleOffer[], mine = false) => (offers.length > 0 ? (
    <View style={styles.watchGroup}>
      <Text style={[styles.overline, mine && { color: colors.accentSecondary }]}>{label}</Text>
      <View style={styles.providers}>
        {offers.map(offer => <ProviderChip key={offer.providerId} offer={offer} yours={mine} watch={watch} styles={styles} colors={colors} />)}
      </View>
    </View>
  ) : null);
  const none = !yours.length && !others.length && !rentBuy.length;
  return (
    <View style={styles.watch}>
      <Text style={styles.watchTitle} accessibilityRole="header">{T.whereToWatch}</Text>
      {group(T.onYourServices, yours, true)}
      {group(yours.length ? T.otherServices : T.streaming, others)}
      {group(T.rentOrBuy, rentBuy)}
      {none && inTheaters ? (
        <View style={[styles.chip, { backgroundColor: colors.accentSecondaryDim }]}>
          <Text style={[styles.chipText, { color: colors.accentSecondary }]} numberOfLines={1}>{T.inTheaters}</Text>
        </View>
      ) : null}
      {none && !inTheaters ? group(T.airsOn, networks) : null}
      {none && !inTheaters && !networks.length ? <Text style={styles.small}>{T.noOffers(region)}</Text> : null}
      {/* The JustWatch line is not shown here (Savannah, 28 Dec 2026): the Terms page carries the credit. Web still shows it. */}
    </View>
  );
}

/** The trailer: the title's artwork with a play button, then YouTube's player in its place. */
export function Trailer({ videoKey, backdrop, styles, colors }: Common & { videoKey: string; backdrop: string | null }) {
  const [playing, setPlaying] = useState(false);
  return (
    <View style={styles.section}>
      <Text style={styles.h2} accessibilityRole="header">{T.trailer}</Text>
      {playing ? (
        // The player fills the frame. Directly inside styles.trailer it got no
        // width (that box centres its child), so the trailer never showed.
        <View style={styles.trailer}><View style={StyleSheet.absoluteFill}><TrailerPlayer videoKey={videoKey} /></View></View>
      ) : (
        <TouchableOpacity style={styles.trailer} activeOpacity={0.85} onPress={() => setPlaying(true)} accessibilityRole="button" accessibilityLabel={T.playTrailer}>
          {backdrop ? <Image source={{ uri: backdrop }} style={StyleSheet.absoluteFill} resizeMode="cover" /> : null}
          {/* A scrim so the button reads on any artwork. */}
          <View style={[StyleSheet.absoluteFill, { backgroundColor: alpha(SCRIM_SOLID, 0.35) }]} />
          <View style={styles.trailerPlay}>
            <Icon name="play" size={24} color={colors.imageTextPrimary} filled />
          </View>
        </TouchableOpacity>
      )}
    </View>
  );
}

/** The directors row's actions: open the person, and a compact Follow (Premium; useFollowPerson opens the sheet for Free). */
export type DetailPeopleActions = {
  canFollow: boolean;
  isFollowing: (id: number) => boolean;
  busyId: number | null;
  onToggle: (person: TitlePerson | TitleCastMember) => void;
  onOpen: ((person: TitlePerson | TitleCastMember) => void) | null;
};
type TitlePerson = NonNullable<TitleDetailRow['people']>[number];

/** The Cast row: round faces that open the person, each with a + / tick Follow badge (Premium, as Follow). */
export function CastRow({ cast, styles, people }: { cast: TitleCastMember[]; styles: Styles; people: DetailPeopleActions }) {
  if (!cast.length) return null;
  return (
    <View style={styles.section}>
      <Text style={styles.h2} accessibilityRole="header">{T.cast}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.castRail} contentContainerStyle={styles.castRow}>
        {cast.map(person => (
          <CastFollowCard
            key={person.id}
            person={{ ...person, character: person.character ?? undefined }}
            following={people.isFollowing(person.id)}
            busy={people.busyId === person.id}
            showFollow={people.canFollow}
            onOpen={people.onOpen ? () => people.onOpen?.(person) : undefined}
            onToggle={() => people.onToggle(person)}
          />
        ))}
      </ScrollView>
    </View>
  );
}

/** A row whose label the caller already has in words (a book's Author, an audiobook's Narrator). */
export type NamedDetailRow = { key: string; label: string; value: string; people?: undefined };
const detailLabel = (row: TitleDetailRow | NamedDetailRow) => ('label' in row ? row.label : DETAIL_LABELS[row.key]);

export function DetailsTable({ rows, styles, people = null }: { rows: Array<TitleDetailRow | NamedDetailRow>; styles: Styles; people?: DetailPeopleActions | null }) {
  return (
    <View style={styles.section}>
      <Text style={styles.h2} accessibilityRole="header">{T.details}</Text>
      <View>
        {rows.map(row => (row.people?.length && people ? (
          <View key={row.key} style={styles.tableRow}>
            <Text style={styles.tableLabel}>{detailLabel(row)}</Text>
            <View style={styles.tablePeople}>
              {row.people.map(person => (
                <View key={person.id} style={styles.tablePerson}>
                  {people.onOpen ? (
                    <TouchableOpacity onPress={() => people.onOpen?.(person)} accessibilityRole="button" accessibilityLabel={P.viewLabel(person.name)} hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }} style={styles.tablePersonName}>
                      <Text style={[styles.tableValue, styles.tableLink]} numberOfLines={2}>{person.name}</Text>
                    </TouchableOpacity>
                  ) : (
                    <Text style={[styles.tableValue, styles.tablePersonName]} numberOfLines={2}>{person.name}</Text>
                  )}
                  {people.canFollow ? (
                    <FollowPill following={people.isFollowing(person.id)} busy={people.busyId === person.id} name={person.name} onPress={() => people.onToggle(person)} />
                  ) : null}
                </View>
              ))}
            </View>
          </View>
        ) : (
          <View key={row.key} style={styles.tableRow} accessible>
            <Text style={styles.tableLabel}>{detailLabel(row)}</Text>
            <Text style={styles.tableValue}>{row.value}</Text>
          </View>
        )))}
      </View>
    </View>
  );
}

export type EpisodesProps = {
  season: number; seasons: number[]; onSeason: (season: number) => void;
  rows: TitleEpisodeRow[]; loading: boolean; error: boolean;
  canTick: boolean; busy: number | null; tickError: string;
  onTick: (row: TitleEpisodeRow) => void;
  /** Every episode of the season is drawn, not the three around the next one. */
  all: boolean; canShowAll: boolean; onToggleAll: () => void;
  /** Opens the grid of every episode's score, or null when the show has no numbered seasons. */
  onRatings: (() => void) | null;
};

export function Episodes({ episodes, styles, colors }: Common & { episodes: EpisodesProps }) {
  const { season, seasons, rows, loading, error, canTick, busy, all } = episodes;
  const many = seasons.length > 1;
  return (
    <View style={styles.section}>
      <View style={styles.sectionHead}>
        {/* A show with one season is headed by it (the Anime frame); several get the chips (the TV frame). */}
        <Text style={styles.h2} accessibilityRole="header">{many ? T.episodes : T.seasonLabel(season)}</Text>
        {episodes.canShowAll ? (
          <TouchableOpacity style={styles.seeAll} onPress={episodes.onToggleAll} hitSlop={HIT} accessibilityRole="button" accessibilityState={{ expanded: all }}>
            <Text style={styles.seeAllText} numberOfLines={1}>{all ? T.showLess : T.allEpisodes}</Text>
            <Icon name="chevronRight" size={16} color={colors.textSecondary} />
          </TouchableOpacity>
        ) : null}
      </View>
      {many ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.bleed} contentContainerStyle={styles.seasons} accessibilityRole="radiogroup" accessibilityLabel={T.chooseSeason}>
          {seasons.map(n => {
            const on = n === season;
            return (
              <TouchableOpacity key={n} style={[styles.season, on && styles.seasonOn]} activeOpacity={0.75} onPress={() => episodes.onSeason(n)} hitSlop={{ top: 7, bottom: 7 }} accessibilityRole="radio" accessibilityState={{ selected: on }}>
                <Text style={[styles.seasonText, on && styles.seasonTextOn]} numberOfLines={1}>{T.seasonLabel(n)}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      ) : null}
      {episodes.tickError ? <Text style={styles.error} accessibilityRole="alert">{episodes.tickError}</Text> : null}
      {loading ? (
        <View accessible accessibilityRole="progressbar" accessibilityLabel={T.loading}>
          {[0, 1, 2].map(i => <View key={i} style={[styles.ep, styles.epSkeleton]} />)}
        </View>
      ) : rows.length === 0 ? (
        <Text style={styles.note}>{error ? T.episodesError : T.noEpisodes}</Text>
      ) : (
        <View>
          {rows.map(row => {
            const watched = row.state === 'watched';
            const meta = T.episodeMeta(row.date, row.runtime);
            return (
              <View key={row.number} style={[styles.ep, row.state === 'next' && styles.epNext]}>
                <Text style={[styles.epNum, watched && { color: colors.textMuted }]}>{T.episodeNumber(row.number)}</Text>
                <View style={styles.epBody}>
                  <Text style={[styles.epName, watched && { color: colors.textSecondary }]}>{row.name || T.episodeName(row.number)}</Text>
                  {meta ? <Text style={styles.epMeta}>{meta}</Text> : null}
                </View>
                {row.state === 'next' ? <View style={styles.upNext}><Text style={styles.upNextText} numberOfLines={1}>{T.upNext}</Text></View> : null}
                {canTick ? (
                  <TouchableOpacity
                    style={styles.tick}
                    onPress={() => episodes.onTick(row)}
                    disabled={busy != null}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: watched, disabled: busy != null }}
                    accessibilityLabel={watched ? T.unmarkEpisode(row.number) : T.markEpisode(row.number)}
                  >
                    <View style={[styles.tickRing, watched && styles.tickRingOn]}>
                      {watched ? <Icon name="check" size={14} color={colors.accentSecondary} strokeWidth={2.4} /> : null}
                    </View>
                  </TouchableOpacity>
                ) : watched ? (
                  <View style={styles.tick} accessible accessibilityLabel={T.watched}>
                    <View style={[styles.tickRing, styles.tickRingOn]}>
                      <Icon name="check" size={14} color={colors.accentSecondary} strokeWidth={2.4} />
                    </View>
                  </View>
                ) : null}
              </View>
            );
          })}
        </View>
      )}
      {episodes.onRatings ? (
        <TouchableOpacity style={styles.ratingsRow} activeOpacity={0.75} onPress={episodes.onRatings} accessibilityRole="button">
          <Text style={styles.ratingsText}>{T.episodeRatings}</Text>
          <Icon name="chevronRight" size={16} color={colors.textSecondary} />
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

export type AlsoAsRow = { key: string; title: string; label: string };

/** The same story in another format (a book, an audiobook, a game). Drawn only when there is one. */
export function AlsoAs<Row extends AlsoAsRow>({ links, onOpen, styles, colors }: Common & { links: Row[]; onOpen: (link: Row) => void }) {
  // A much-filmed book has a dozen links: the first few, then "See all" (alsoAsShown in core).
  const [all, setAll] = useState(false);
  return (
    <View style={styles.section}>
      <View style={styles.sectionHead}>
        <Text style={styles.h2} accessibilityRole="header">{T.alsoAs}</Text>
        {alsoAsFolds(links) ? (
          <TouchableOpacity style={styles.seeAll} onPress={() => setAll(v => !v)} hitSlop={HIT} accessibilityRole="button" accessibilityState={{ expanded: all }}>
            <Text style={styles.seeAllText} numberOfLines={1}>{all ? T.showLess : T.seeAll}</Text>
            <Icon name="chevronRight" size={16} color={colors.textSecondary} />
          </TouchableOpacity>
        ) : null}
      </View>
      <View>
        {(alsoAsShown(links, all) as Row[]).map(link => (
          <TouchableOpacity key={link.key} style={styles.alsoRow} activeOpacity={0.7} onPress={() => onOpen(link)} accessibilityRole="button" accessibilityLabel={`${link.title}, ${link.label}`}>
            <Text style={styles.alsoTitle}>{link.title}</Text>
            <Text style={styles.small}>{link.label}</Text>
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );
}

export type SimilarItem = { id: number; media_type: 'movie' | 'tv'; title: string; year: string; kind: TitleKind; poster: string | null };
export type SimilarProps = {
  items: SimilarItem[]; isSaved: (item: SimilarItem) => boolean; canSave: boolean;
  onOpen: (item: SimilarItem) => void; onToggleSave: (item: SimilarItem) => void;
};

export function Similar({ similar, styles, colors }: Common & { similar: SimilarProps }) {
  const [all, setAll] = useState(false);
  const shown = all ? similar.items : similar.items.slice(0, SIMILAR_COUNT);
  const cards = shown.map(item => {
    const saved = similar.isSaved(item);
    return (
      <View key={`${item.media_type}-${item.id}`} style={styles.card}>
        <View>
          <TouchableOpacity activeOpacity={0.85} onPress={() => similar.onOpen(item)} accessibilityRole="button" accessibilityLabel={T.open(item.title)}>
            <View style={styles.cover}>
              {/* A real poster carries its own title; only a bare cover prints one. */}
              {item.poster
                ? <Image source={{ uri: item.poster }} style={StyleSheet.absoluteFill} resizeMode="cover" />
                : <Text style={styles.coverTitle} numberOfLines={4}>{item.title}</Text>}
            </View>
          </TouchableOpacity>
          {similar.canSave || saved ? (
            <TouchableOpacity
              style={[styles.cardSave, saved && { backgroundColor: colors.accentFill }]}
              onPress={() => similar.onToggleSave(item)}
              hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
              accessibilityRole="button"
              accessibilityState={{ selected: saved }}
              accessibilityLabel={saved ? T.unsaveTitle(item.title) : T.saveTitle(item.title)}
            >
              <Icon name="bookmark" size={16} color={saved ? colors.onAccentFill : colors.imageTextPrimary} filled={saved} />
            </TouchableOpacity>
          ) : null}
        </View>
        <Text style={styles.cardTitle} numberOfLines={2}>{item.title}</Text>
        <Text style={styles.cardMeta} numberOfLines={1}>{T.cardMeta(item.year, KIND_NAMES[item.kind])}</Text>
      </View>
    );
  });
  return (
    <View style={styles.section}>
      <View style={styles.sectionHead}>
        <Text style={styles.h2} accessibilityRole="header">{T.moreLikeThis}</Text>
        {similar.items.length > SIMILAR_COUNT ? (
          <TouchableOpacity style={styles.seeAll} onPress={() => setAll(v => !v)} hitSlop={HIT} accessibilityRole="button" accessibilityState={{ expanded: all }}>
            <Text style={styles.seeAllText} numberOfLines={1}>{all ? T.showLess : T.seeAll}</Text>
            <Icon name="chevronRight" size={16} color={colors.textSecondary} />
          </TouchableOpacity>
        ) : null}
      </View>
      {all
        ? <View style={styles.cardsAll}>{cards}</View>
        : <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.bleed} contentContainerStyle={styles.cards}>{cards}</ScrollView>}
    </View>
  );
}

const TAG = { fontFamily: fontFamily.sansBold, fontSize: fontSize.xs, lineHeight: 14, letterSpacing: 0.88, textTransform: 'uppercase' } as const;

export const makeTitleStyles = (colors: Palette) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { gap: spacing.lg, padding: spacing.lg },
  // A sideways row runs to the screen's edges; its first item lines up with the page.
  bleed: { flexGrow: 0, marginHorizontal: -spacing.lg },
  note: { fontFamily: fontFamily.sans, fontSize: fontSize.md, lineHeight: 22, color: colors.textSecondary },
  small: { fontFamily: fontFamily.sans, fontSize: fontSize.sm, lineHeight: 18, color: colors.textSecondary },
  error: { fontFamily: fontFamily.sans, fontSize: fontSize.sm, lineHeight: 18, color: colors.danger },
  wait: { height: 22, borderRadius: radii.badge, backgroundColor: colors.surfaceSunken },
  waitShort: { width: '60%' },
  off: { opacity: 0.6 },

  // ── Hero ──
  // A floor, not a fixed height: at the largest text sizes the title, kind and facts
  // need more room, and the hero grows (over the plain ground) instead of clipping them.
  hero: { minHeight: 320, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, justifyContent: 'space-between', backgroundColor: HERO_GROUND, overflow: 'hidden' },
  // The stretched top edge: the picture's first rows, 16 times taller, from its top. The copy
  // starts 14pt above the strip so the blur's soft edge falls off screen.
  heroEdge: { position: 'absolute', top: 0, left: 0, right: 0, overflow: 'hidden' },
  heroEdgeArt: { position: 'absolute', top: -14, left: 0, right: 0, height: 320, transform: [{ scaleY: 16 }], transformOrigin: 'top' },
  // Runs to the hero's bottom: 320pt at the default size, taller when the text grows.
  heroArt: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  heroTop: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' },
  heroActions: { flexDirection: 'row', gap: spacing.sm },
  heroHeartOn: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.accentFill },
  heroText: { alignItems: 'flex-start', gap: 6 },
  title: { fontFamily: fontFamily.display, fontSize: 32, lineHeight: 36, letterSpacing: -0.64, color: colors.imageTextPrimary },
  facts: { fontFamily: fontFamily.sans, fontSize: fontSize.md, lineHeight: 22, color: colors.imageTextSecondary },

  // ── Status ──
  status: { alignItems: 'flex-start', gap: 10 },
  readOnly: { fontFamily: fontFamily.sans, fontSize: fontSize.sm, lineHeight: 18, color: colors.textMuted },
  statusPair: { flexDirection: 'row', gap: spacing.sm, alignSelf: 'stretch' },
  statusPairStacked: { flexDirection: 'column', alignItems: 'flex-start' },
  statusRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md, alignSelf: 'stretch' },
  btn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, minHeight: 44, paddingVertical: 10, paddingHorizontal: 20, borderWidth: 1, borderColor: 'transparent', borderRadius: radii.pill },
  btnHalf: { flex: 1, minWidth: 0, paddingHorizontal: spacing.md },
  btnPrimary: { backgroundColor: colors.accentFill },
  btnSecondary: { backgroundColor: colors.surfaceRaised, borderColor: colors.borderStrong },
  btnText: { fontFamily: fontFamily.sansBold, fontSize: fontSize.md, lineHeight: 22, color: colors.textPrimary },
  btnOutline: { borderColor: colors.borderStrong },
  // The status, as a button: 44pt high like the buttons beside it.
  statusPill: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, paddingVertical: 10, paddingHorizontal: spacing.lg, borderRadius: radii.pill },
  statusPillText: { fontFamily: fontFamily.sansBold, fontSize: fontSize.md, lineHeight: 22 },
  rating: { alignSelf: 'stretch', gap: 2 },
  noteBox: { alignSelf: 'stretch', gap: 6, padding: spacing.md, borderRadius: radii.md, backgroundColor: colors.surface },
  noteHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
  noteEdit: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.sm, lineHeight: 18, color: colors.textSecondary },
  noteText: { fontFamily: fontFamily.sans, fontSize: fontSize.md, lineHeight: 22, color: colors.textPrimary },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingVertical: 4, paddingHorizontal: 10, borderRadius: radii.pill },
  chipText: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.sm, lineHeight: 18 },

  // ── Where to watch ──
  watch: { alignItems: 'flex-start', gap: spacing.md },
  watchTitle: { fontFamily: fontFamily.sansBold, fontSize: fontSize.md, lineHeight: 22, color: colors.textPrimary },
  watchGroup: { alignSelf: 'stretch', gap: 6 },
  overline: { ...TAG, color: colors.textSecondary },
  providers: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  provider: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 32, maxWidth: '100%', paddingLeft: 4, paddingRight: spacing.md, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radii.pill, backgroundColor: colors.surfaceRaised },
  providerYours: { borderColor: 'transparent', backgroundColor: colors.accentSecondaryDim },
  providerMark: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', backgroundColor: colors.surfaceRaised },
  providerInitial: { fontFamily: fontFamily.sansBold, fontSize: fontSize.xs, color: colors.textPrimary },
  providerName: { flexShrink: 1, fontFamily: fontFamily.sansMedium, fontSize: fontSize.sm, lineHeight: 18, color: colors.textPrimary },
  providerNote: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.sm, lineHeight: 18, color: colors.accentSecondary },

  // ── Tags and overview ──
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tag: { paddingVertical: 3, paddingHorizontal: spacing.sm, borderRadius: radii.badge, backgroundColor: colors.accentDim },
  tagText: { ...TAG, color: colors.textPrimary },
  overview: { fontFamily: fontFamily.sans, fontSize: fontSize.md, lineHeight: 22, color: colors.textSecondary },

  // ── Sections ──
  section: { gap: spacing.md },
  sectionHead: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: spacing.lg },
  h2: { flexShrink: 1, fontFamily: fontFamily.displaySemi, fontSize: 24, lineHeight: 28, letterSpacing: -0.36, color: colors.textPrimary },
  seeAll: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, minHeight: 28 },
  seeAllText: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.sm, lineHeight: 18, color: colors.textSecondary },

  // ── Trailer ──
  trailer: { aspectRatio: 16 / 9, borderRadius: radii.md, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: HERO_GROUND },
  trailerPlay: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.imageScrim },

  // ── Details ──
  tableRow: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.lg, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: colors.border },
  tableLabel: { fontFamily: fontFamily.sans, fontSize: fontSize.md, lineHeight: 22, color: colors.textPrimary },
  tableValue: { flex: 1, fontFamily: fontFamily.sans, fontSize: fontSize.md, lineHeight: 22, color: colors.textSecondary, textAlign: 'right' },
  castRail: { marginHorizontal: -spacing.lg },
  castRow: { paddingHorizontal: spacing.lg, gap: spacing.md },
  tablePeople: { flex: 1, alignItems: 'flex-end', gap: spacing.sm },
  tablePerson: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: spacing.sm, maxWidth: '100%' },
  tablePersonName: { flexShrink: 1 },
  tableLink: { color: colors.textPrimary, textDecorationLine: 'underline' },

  // ── Episodes ──
  seasons: { flexDirection: 'row', gap: spacing.sm, paddingHorizontal: spacing.lg },
  season: { minHeight: 30, justifyContent: 'center', paddingVertical: 5, paddingHorizontal: 10, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radii.pill },
  seasonOn: { backgroundColor: colors.textPrimary, borderColor: colors.textPrimary },
  seasonText: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.sm, lineHeight: 18, color: colors.textSecondary },
  seasonTextOn: { color: colors.bg },
  ep: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 66, padding: spacing.md, borderRadius: radii.md },
  epNext: { backgroundColor: colors.surface },
  epSkeleton: { marginBottom: spacing.xs, backgroundColor: colors.surface },
  epNum: { width: 28, fontFamily: fontFamily.sansBold, fontSize: fontSize.md, lineHeight: 22, color: colors.textSecondary },
  epBody: { flex: 1, minWidth: 0, gap: 2 },
  epName: { fontFamily: fontFamily.sansBold, fontSize: fontSize.md, lineHeight: 22, color: colors.textPrimary },
  epMeta: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.sm, lineHeight: 18, color: colors.textMuted },
  upNext: { paddingVertical: 3, paddingHorizontal: spacing.sm, borderRadius: radii.badge, backgroundColor: colors.accentFill },
  upNextText: { ...TAG, color: colors.onAccentFill },
  // The ring is drawn 28 x 28 inside a 44 x 44 hit area.
  tick: { width: 44, height: 44, margin: -8, alignItems: 'center', justifyContent: 'center' },
  tickRing: { width: 28, height: 28, borderRadius: 14, borderWidth: 1, borderColor: colors.borderStrong, alignItems: 'center', justifyContent: 'center' },
  tickRingOn: { borderColor: 'transparent', backgroundColor: colors.accentSecondaryDim },
  // A row to tap, as wide as the page, with a hairline above it.
  ratingsRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md, minHeight: 48, borderTopWidth: 1, borderTopColor: colors.border },
  ratingsText: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.md, lineHeight: 22, color: colors.textPrimary },

  // ── More like this ──
  cards: { flexDirection: 'row', gap: spacing.md, paddingHorizontal: spacing.lg },
  cardsAll: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.md, rowGap: 20 },
  card: { width: CARD_W },
  cover: { width: CARD_W, aspectRatio: 2 / 3, borderRadius: radii.md, overflow: 'hidden', backgroundColor: colors.surfaceSunken },
  coverTitle: { position: 'absolute', left: spacing.md, right: spacing.md, bottom: spacing.md, fontFamily: fontFamily.displaySemi, fontSize: 16, lineHeight: 22, color: colors.textPrimary },
  cardSave: { position: 'absolute', top: spacing.sm, right: spacing.sm, width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.imageScrim },
  cardTitle: { marginTop: spacing.sm, fontFamily: fontFamily.sansBold, fontSize: fontSize.md, lineHeight: 22, color: colors.textPrimary },
  cardMeta: { marginTop: 2, fontFamily: fontFamily.sansMedium, fontSize: fontSize.sm, lineHeight: 18, color: colors.textMuted },

  // ── Sheets (Add to list) ──
  alsoRow: { gap: 2, paddingVertical: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.border },
  alsoTitle: { fontFamily: fontFamily.sansBold, fontSize: fontSize.md, lineHeight: 22, color: colors.textPrimary },
  listRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md, minHeight: 48, paddingVertical: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.border },
  listName: { flex: 1, fontFamily: fontFamily.sans, fontSize: fontSize.md, lineHeight: 22, color: colors.textPrimary },
});
