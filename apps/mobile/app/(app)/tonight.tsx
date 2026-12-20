/**
 * Just Decide — /(app)/tonight (mirrors web TonightView, Nov 2026 redesign).
 * Laid out like My Lists: the glass title bar, then collapsible sections.
 * Opens on chips and shelves of titles that fit tonight;
 * a bar above the tab bar has Surprise me and Pick one for me, which run the
 * picker on the chips' options. Shelves and chips: @plot/core/tonightShelves.js.
 * Options, the draw and the time-of-day heading: @plot/core/tonightPicker.js;
 * this file only renders. Free viewers get shelves from their own watchlist
 * and one pick a day; after that Pick opens the upgrade pop-up, and Upgrade
 * goes to the in-app Premium preview (Settings), never an external purchase link.
 */
import GlassHeader, { useGlassOnScroll } from '../../components/GlassHeader';
import ScreenHeaderBar, { SCREEN_HEADER_H } from '../../components/ScreenHeaderBar';
import CollapsibleSection from '../../components/CollapsibleSection';
import Button, { TextLink } from '../../components/Button';
import Chip, { Tag } from '../../components/Chip';
import BottomSheet from '../../components/BottomSheet';
import SearchField from '../../components/SearchField';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity, StyleSheet, Image, Animated, Easing, AccessibilityInfo, Keyboard,
} from 'react-native';
import { useRouter } from 'expo-router';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { IconClose, IconCheck, IconChevronRight } from '../../components/icons';
import { useTheme } from '../../contexts/ThemeContext';
import { useAppData } from '../../contexts/AppDataContext';
import { useMediaPanel } from '../../contexts/MediaPanelContext';
import {
  useTonightPicker, pickerTimeOfDay, savedSearchDate, PICKER_LANGUAGES, pickResultMeta,
  type PickerCandidate,
} from '@plot/core/tonightPicker.js';
import {
  useTonightShelves, TYPE_CHIPS, SWITCH_CHIPS, MOODS, chipOn, chipLabel, toggleChip,
  moodOn, toggleMood, moodRows, moodFiltersOn, clearMoodFilters, activeMoodChoices,
} from '@plot/core/tonightShelves.js';
import EmptyState from '../../components/EmptyState';
import { isPremiumProfile } from '@plot/core/premium.js';
import { imageScrimStops } from '@plot/core/tokens.js';
import { DEFAULT_REGION } from '@plot/core/regions.js';
import { titleForView } from '@plot/core/navigation.js';
import { TONIGHT_PICKER as T } from '@plot/core/copy/tonightPicker.js';
import { COMMON } from '@plot/core/copy/common.js';
import { PLANS_PAGE } from '@plot/core/copy/plansPage.js';
import { useCardTrialOffered } from '@plot/core/useBillingStatus.js';
import { Palette, fontFamily, fontSize, radii, spacing, posterUrl, backdropUrl } from '../../lib/tokens';
import { TAB_BAR_HEIGHT, tabBarBottom } from '../../lib/tabBar';
import PlotWordmark from '../../components/PlotWordmark';
import { PosterArt, PosterCaption, posterColumnWidth } from '../../components/PosterCard';
import PremiumMark from '../../components/PremiumMark';
import { EVENTS, track } from '../../lib/analytics';
import { describePickerRequest, PICKER_TEXT_MAX } from '@plot/core/pickerFromText.js';
import { fillForm, getLanguageModelStatus } from '../../modules/plot-language-model';

type Styles = ReturnType<typeof makeStyles>;

// The shared image fade (core imageScrimStops), top to bottom for LinearGradient.
const SCRIM_COLORS = [...imageScrimStops].reverse().map(([, c]) => c) as unknown as readonly [string, string, ...string[]];
const SCRIM_LOCATIONS = [...imageScrimStops].reverse().map(([o]) => 1 - o) as unknown as readonly [number, number, ...number[]];

// Keeps a Free viewer's answers through upgrading (key and format: core).
const PICKER_STORAGE = {
  getItem: (key: string) => AsyncStorage.getItem(key),
  setItem: (key: string, value: string) => AsyncStorage.setItem(key, value),
  removeItem: (key: string) => AsyncStorage.removeItem(key),
};
type Picker = ReturnType<typeof useTonightPicker>;

function useReduceMotion() {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduce).catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduce);
    return () => sub.remove();
  }, []);
  return reduce;
}

/* The same request, typed as a sentence (Dec 2026, iPhone only). Core reads it
   (pickerFromText.js): plain rules for the clear parts, and the phone's own
   language model for a mood the rules cannot find, where the phone has one
   (Apple Intelligence). Without it the field still works on the rules alone.
   A sentence that is understood sets the card's chips and draws, exactly as
   Pick would; one that is not says so under the field and changes nothing. */
function DescribeField({ picker, premium, styles }: { picker: Picker; premium: boolean; styles: Styles }) {
  const { watchlist } = useAppData();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [missed, setMissed] = useState(false);
  const [modelReady, setModelReady] = useState(false);
  // What the sentence was about ("movies about zoos"), kept as a chip while
  // it is part of the request. Pressing the chip takes it off.
  const subjects = picker.options.subjects ?? [];
  // "Like Succession": the title a search found, with its year so a wrong match shows.
  const like = picker.options.like ?? null;
  useEffect(() => {
    let alive = true;
    getLanguageModelStatus().then(status => { if (alive) setModelReady(status === 'available'); });
    return () => { alive = false; };
  }, []);
  const submit = async () => {
    if (busy || !text.trim()) return;
    setBusy(true);
    setMissed(false);
    const request = await describePickerRequest(text, {
      hasServices: picker.hasServices,
      hasWatchlist: (watchlist.items?.length ?? 0) > 0,
      askModel: modelReady ? fillForm : null,
    });
    setBusy(false);
    if (!request) { setMissed(true); return; }
    Keyboard.dismiss();
    setText('');
    picker.applyRequest(request.options, premium ? 'five' : 'surprise');
  };
  return (
    <View style={{ gap: spacing.xs }}>
      <SearchField
        value={text}
        onChangeText={(next) => { setText(next); if (missed) setMissed(false); }}
        placeholder={T.describe.placeholder}
        accessibilityLabel={T.describe.label}
        maxLength={PICKER_TEXT_MAX}
        autoCapitalize="sentences"
        autoCorrect
        returnKeyType="go"
        editable={!busy}
        onSubmitEditing={submit}
      />
      {(busy || missed) && (
        <Text style={styles.describeNote} accessibilityLiveRegion="polite">
          {busy ? T.describe.working : T.describe.notUnderstood}
        </Text>
      )}
      {(subjects.length > 0 || like) && (
        <View style={styles.chipWrap}>
          {like && <Chip size="sm" label={T.chips.like(like.title, like.year)} selected accessibilityRole="checkbox" onPress={() => picker.setOption('like', null)} />}
          {subjects.map(s => (
            <Chip key={s.name} size="sm" label={T.chips.about(s.name)} selected accessibilityRole="checkbox"
              onPress={() => picker.setOption('subjects', subjects.filter(x => x !== s))} />
          ))}
        </View>
      )}
    </View>
  );
}

/* The request, as one card (Nov 16, labelled rows, like web). A phone has no
   room for every row, so the moods swipe sideways on the card and the one-of
   rows (score, length, release, where, kids, language) sit in a Filters
   sheet opened from the button beside Movies / Shows. Whatever is set there
   shows under the moods as chips that clear on a tap. Pick is the only
   filled button. Web draws every row on the card (TonightView.jsx). */
function MoodCard({ picker, premium, styles, colors }: { picker: Picker; premium: boolean; styles: Styles; colors: Palette }) {
  const [sheet, setSheet] = useState(false);
  const { options, setOption } = picker;
  const set = (next: unknown) => {
    const to = next as Record<string, unknown>;
    const cur = options as unknown as Record<string, unknown>;
    for (const key of Object.keys(to)) if (to[key] !== cur[key]) setOption(key as keyof typeof options, to[key] as never);
  };
  const where = SWITCH_CHIPS.filter(c => (c === 'services' && picker.hasServices) || (c === 'watchlist' && picker.hasWatchlist));
  const whereOn = where.filter(c => chipOn(c, options));
  const active = activeMoodChoices(options);
  // One plain line for what the sheet has set, so the card keeps its size.
  const filterSummary = [...active.map(a => a.summary), ...whereOn.map(c => T.summary[c as 'services' | 'watchlist'])].join(', ') || T.filtersNone;
  const locked = !premium && !picker.freePickLeft;
  const sheetRow = (label: string, children: ReactNode) => (
    <View style={styles.sheetRow} key={label}>
      <Text style={styles.rowLabel}>{label}</Text>
      {children}
    </View>
  );
  return (
    <View style={styles.moodCard}>
      <Text style={styles.moodTitle} accessibilityRole="header">{T.moodTitle}</Text>
      <DescribeField picker={picker} premium={premium} styles={styles} />
      <View style={styles.typeRail} accessibilityRole="radiogroup" accessibilityLabel={T.steps.type.shortTitle}>
        {TYPE_CHIPS.map(c => {
          const on = chipOn(c, options);
          return (
            <TouchableOpacity key={c} style={[styles.typeTab, on && styles.typeTabOn]} onPress={() => set(toggleChip(c, options))}
              accessibilityRole="radio" accessibilityState={{ checked: on }} activeOpacity={0.8}>
              <Text style={[styles.typeTabText, on && styles.typeTabTextOn]}>{chipLabel(c, options.mediaType)}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
      <View style={styles.sheetRow}>
        <Text style={styles.rowLabel}>{T.chips.rows.mood}</Text>
        <View style={styles.chipWrap}>
          {MOODS.map(m => <Chip key={m} size="sm" label={T.chips.moods[m]} selected={moodOn(m, options)} onPress={() => set(toggleMood(m, options))} accessibilityRole="checkbox" />)}
        </View>
      </View>
      <TouchableOpacity style={styles.filtersLine} onPress={() => setSheet(true)} accessibilityRole="button"
        accessibilityLabel={`${T.filtersTitle}: ${filterSummary}. ${T.changeOptions}`} activeOpacity={0.7}>
        <Text style={styles.filtersText} numberOfLines={1}>
          <Text style={styles.filtersLabel}>{T.filtersTitle}{'  '}</Text>{filterSummary}
        </Text>
        <Text style={styles.filtersEdit}>{T.changeOptions}</Text>
        <IconChevronRight size={14} color={colors.textSecondary} />
      </TouchableOpacity>
      <View style={styles.pickRow}>
        <Button
          variant="primary"
          label={T.pickForMe}
          onPress={() => picker.go(premium ? 'five' : 'surprise')}
          icon={locked ? <PremiumMark color={colors.onAccentFill} size={16} /> : undefined}
          accessibilityLabel={locked ? `${T.pickForMe}, ${T.gate.locked}` : undefined}
        />
        <TextLink quiet label={T.surpriseMe} onPress={() => picker.go('surprise')} />
      </View>

      <BottomSheet visible={sheet} onClose={() => setSheet(false)} title={T.filtersTitle} closeLabel={COMMON.done}>
        {moodRows(options.mediaType).map(row => sheetRow(row.label, (
          <View style={styles.chipWrap} accessibilityRole="radiogroup" accessibilityLabel={row.label}>
            {row.choices.map((choice, i) => (
              <Chip key={String(choice.value)} size="sm" label={choice.label} quiet={i === 0} accessibilityRole="radio"
                selected={(options as unknown as Record<string, unknown>)[row.key] === choice.value}
                onPress={() => setOption(row.key, choice.value as never)} />
            ))}
          </View>
        )))}
        {where.length > 0 && sheetRow(T.chips.rows.where, (
          <View style={styles.chipWrap}>
            {where.map(c => <Chip key={c} size="sm" label={T.summary[c as 'services' | 'watchlist']} selected={chipOn(c, options)} onPress={() => set(toggleChip(c, options))} accessibilityRole="checkbox" />)}
          </View>
        ))}
        {sheetRow(T.chips.rows.other, (
          <View style={styles.chipWrap}>
            <Chip size="sm" label={T.hideKids} selected={options.hideKids} onPress={() => setOption('hideKids', !options.hideKids)} accessibilityRole="checkbox" />
          </View>
        ))}
        {sheetRow(T.languageLabel, (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }} accessibilityRole="radiogroup">
            {PICKER_LANGUAGES.map(code => (
              <Chip key={String(code)} size="sm" label={T.languages[(code ?? 'any') as keyof typeof T.languages]} quiet={code == null} selected={options.language === code} onPress={() => setOption('language', code)} accessibilityRole="radio" />
            ))}
          </ScrollView>
        ))}
        {moodFiltersOn(options) && <TextLink quiet label={T.chips.clearAll} onPress={() => set(clearMoodFilters(options))} />}
      </BottomSheet>
    </View>
  );
}

/* "Finding…": the viewer's sentence, answered phrases highlighted one by one
   while picks load, in the spot the Top pick will fill. */
function FindingSentence({ parts, styles, reduceMotion, allLit = false }: {
  parts: Picker['sentence']; styles: Styles; reduceMotion: boolean; allLit?: boolean;
}) {
  const total = parts.filter(p => p.kind === 'filled').length;
  const [lit, setLit] = useState(allLit || reduceMotion ? total : 0);
  useEffect(() => {
    if (allLit || reduceMotion) return undefined;
    const t = setInterval(() => setLit(n => (n >= total ? n : n + 1)), 300);
    return () => clearInterval(t);
  }, [allLit, reduceMotion, total]);
  let filled = 0;
  return (
    <Text style={styles.finding}>
      {parts.map((p, i) => {
        const text = i === 0 ? T.sentence.finding : p.text;
        const on = p.kind === 'filled' && filled++ < lit;
        return <Text key={i}>{i > 0 ? ' ' : ''}<Text style={on ? styles.findingHl : undefined}>{text}</Text></Text>;
      })}
    </Text>
  );
}

function Finding({ picker, styles, reduceMotion }: { picker: Picker; styles: Styles; reduceMotion: boolean }) {
  return (
    <View accessibilityLiveRegion="polite">
      <View style={[styles.resultsHead, { opacity: 0 }]} importantForAccessibility="no-hide-descendants">
        <Text style={styles.resultsTitle}>{T.heading[pickerTimeOfDay()]}</Text>
      </View>
      <View style={styles.findingSlot}>
        <FindingSentence parts={picker.sentence} styles={styles} reduceMotion={reduceMotion} />
      </View>
    </View>
  );
}

/* Fade from 1 to 0 (out) or 0 to 1 (in) after a delay. Opacity only; RN has
   no cheap blur, so the dissolve here is a straight fade. */
function Dissolve({ out = false, delay = 0, duration = 500, reduceMotion, style, children }: {
  out?: boolean; delay?: number; duration?: number; reduceMotion: boolean; style?: object; children: ReactNode;
}) {
  const [v] = useState(() => new Animated.Value(reduceMotion ? (out ? 0 : 1) : (out ? 1 : 0)));
  useEffect(() => {
    if (reduceMotion) return undefined;
    const a = Animated.timing(v, { toValue: out ? 0 : 1, delay, duration, easing: Easing.out(Easing.quad), useNativeDriver: true });
    a.start();
    return () => a.stop();
  }, [v, out, delay, duration, reduceMotion]);
  return <Animated.View pointerEvents={out ? 'none' : 'auto'} style={[style, { opacity: v }]}>{children}</Animated.View>;
}

function Reveal({ index, reduceMotion, children }: { index: number; reduceMotion: boolean; children: ReactNode }) {
  const [reveal] = useState(() => new Animated.Value(reduceMotion ? 1 : 0));
  useEffect(() => {
    reveal.stopAnimation();
    if (reduceMotion) {
      reveal.setValue(1);
      return undefined;
    }
    reveal.setValue(0);
    const animation = Animated.spring(reveal, { toValue: 1, delay: index * 90, useNativeDriver: true, damping: 12, stiffness: 160 });
    animation.start();
    return () => animation.stop();
  }, [reveal, index, reduceMotion]);
  return (
    <Animated.View style={{ opacity: reveal, transform: [{ translateY: reveal.interpolate({ inputRange: [0, 1], outputRange: [14, 0] }) }] }}>
      {children}
    </Animated.View>
  );
}

// A pin, not the bookmark: the bookmark means the watchlist everywhere else.
function Pin({ color, filled }: { color: string; filled: boolean }) {
  return (
    <Svg width={16} height={16} viewBox="0 0 24 24" fill={filled ? color : 'none'} stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M12 17v5M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z" />
    </Svg>
  );
}

/* Saved searches, listed under the questions. */
function SavedSearches({ picker, styles, colors }: { picker: Picker; styles: Styles; colors: Palette }) {
  if (!picker.savedSearches.length) return null;
  return (
    <View style={styles.saved}>
      <Text style={styles.savedTitle} accessibilityRole="header">{T.savedTitle}</Text>
      {picker.savedSearches.map((item, i) => (
        <View key={item.id} style={[styles.savedRow, i > 0 && styles.savedRowRule]}>
          <TouchableOpacity style={{ flex: 1, paddingVertical: 12, gap: 3 }} onPress={() => picker.openSavedSearch(item.id)} accessibilityRole="button">
            <Text style={styles.savedLabel} numberOfLines={2}>{item.label}</Text>
            <Text style={styles.savedMeta}>{T.savedMeta(item.results.length, savedSearchDate(item.savedAt))}</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => picker.removeSavedSearch(item.id)} style={styles.savedRemove} accessibilityRole="button" accessibilityLabel={T.removeSaved(item.label)}>
            <IconClose size={16} color={colors.textSecondary} />
          </TouchableOpacity>
        </View>
      ))}
    </View>
  );
}

// Cards after a pick fade in one by one; otherwise the usual entrance.
function CardEntrance({ reveal, index, reduceMotion, children }: { reveal: boolean; index: number; reduceMotion: boolean; children: ReactNode }) {
  return reveal
    ? <Dissolve delay={600 + index * 250} duration={450} reduceMotion={reduceMotion}>{children}</Dissolve>
    : <Reveal index={index + 1} reduceMotion={reduceMotion}>{children}</Reveal>;
}

/* `reveal`: straight after a pick, the Finding sentence fades out over the
   Top pick fading in, the heading and Save are simply there, and the cards
   fade in one by one. Reopened or restored picks use the usual entrance. */
function Results({ picker, onOpen, styles, colors, reduceMotion, reveal }: { picker: Picker; onOpen: (i: PickerCandidate) => void; styles: Styles; colors: Palette; reduceMotion: boolean; reveal: boolean }) {
  if (picker.phase !== 'results') {
    return (
      <EmptyState title={picker.phase === 'error' ? T.loadError : T.emptyTitle} body={picker.phase === 'empty' ? T.emptyBody : undefined} />
    );
  }
  const [top, ...rest] = picker.results;
  const bg = top ? (backdropUrl(top.backdrop_path) || posterUrl(top.poster_path, 'w780')) : null;
  return (
    <View>
      <View style={styles.resultsHead}>
        <Text style={styles.resultsTitle} accessibilityRole="header">{T.heading[pickerTimeOfDay()]}</Text>
        {picker.canSave && (
          <Chip label={picker.isSaved ? T.saved : T.save} selected={picker.isSaved} onPress={picker.toggleSaveSearch}
            accessibilityLabel={picker.isSaved ? T.savedLabel : T.saveLabel}
            icon={<Pin color={picker.isSaved ? colors.onAccentFill : colors.textSecondary} filled={picker.isSaved} />} />
        )}
      </View>
      <View style={{ gap: 12, marginTop: spacing.lg }}>
        {top && (() => {
          const hero = (
            <TouchableOpacity style={styles.hero} onPress={() => onOpen(top)} accessibilityRole="button" accessibilityLabel={top.title}>
              {bg ? <Image source={{ uri: bg }} style={StyleSheet.absoluteFill} /> : null}
              {/* Same fade as the Home hero: dark at the foot, clear by the top, no hard edge. */}
              <LinearGradient colors={SCRIM_COLORS} locations={SCRIM_LOCATIONS} style={StyleSheet.absoluteFill} pointerEvents="none" />
              <View style={{ gap: 6 }}>
                <Text style={styles.heroChip}>{T.topPick}</Text>
                <Text style={styles.heroTitle}>{top.title}</Text>
                <Text style={styles.heroMeta}>{pickResultMeta(top)}</Text>
                {!!picker.topReason && <Text style={styles.heroWhy}>{picker.topReason}</Text>}
                {!!picker.topWhere && <Text style={styles.heroWhere}>{picker.topWhere}</Text>}
              </View>
            </TouchableOpacity>
          );
          if (!reveal) return <Reveal index={0} reduceMotion={reduceMotion}>{hero}</Reveal>;
          return (
            <View>
              <Dissolve delay={50} duration={600} reduceMotion={reduceMotion}>{hero}</Dissolve>
              <Dissolve out duration={550} reduceMotion={reduceMotion} style={styles.findingOverlay}>
                <FindingSentence parts={picker.sentence} styles={styles} reduceMotion={reduceMotion} allLit />
              </Dissolve>
            </View>
          );
        })()}
        {rest.map((item, i) => {
          const uri = posterUrl(item.poster_path, 'w185');
          return (
            <CardEntrance key={item.id} reveal={reveal} index={i} reduceMotion={reduceMotion}>
              <TouchableOpacity style={styles.card} onPress={() => onOpen(item)} accessibilityRole="button" accessibilityLabel={item.title}>
                {uri ? <Image source={{ uri }} style={styles.cardPoster} /> : <View style={styles.cardPoster} />}
                <View style={{ flex: 1, gap: 6 }}>
                  <Text style={styles.cardTitle}>{item.title}</Text>
                  <Text style={styles.cardMeta}>{pickResultMeta(item)}</Text>
                  {item.onWatchlist && <Tag tone="sage" label={T.onYourWatchlist} />}
                </View>
              </TouchableOpacity>
            </CardEntrance>
          );
        })}
      </View>
    </View>
  );
}

const SHELF_W = posterColumnWidth();

/** Chips that narrow every shelf, then the shelves themselves (core: tonightShelves.js). */
/** Laid out like My Lists: collapsible sections, rails edge to edge, everything
 *  else held to the page gutter. `between` (filters, saved searches) sits
 *  under the chips, as in web's left column, before the shelves. */
function Shelves({ picker, premium, onOpen, onUpgrade, styles, colors, between }: {
  picker: Picker; premium: boolean; onOpen: (i: PickerCandidate) => void; onUpgrade: () => void; styles: Styles; colors: Palette; between?: React.ReactNode;
}) {
  const { userId, profile, watchlist } = useAppData();
  const { shelves, loading, error } = useTonightShelves({
    options: picker.options,
    premium,
    userId,
    watchlistItems: watchlist.items,
    watchlistReady: !watchlist.loading,
    streamingProviders: profile?.streaming_providers,
    region: profile?.region || DEFAULT_REGION,
  });
  const filled = shelves.filter(s => s.items.length);
  // One shelf first: the best match. The rest wait behind a link.
  const [moreShelves, setMoreShelves] = useState(false);
  const shown = moreShelves ? shelves : shelves.slice(0, 1);
  const gutter = { paddingHorizontal: spacing.xl };
  return (
    <View>
      <View style={[gutter, { gap: spacing.xl, marginBottom: spacing.xl }]}>
        <MoodCard picker={picker} premium={premium} styles={styles} colors={colors} />
        {between}
      </View>
      {error ? <EmptyState title={T.loadError} />
        : !loading && !filled.length && !shelves.some(s => s.locked)
          ? <EmptyState body={watchlist.items?.length ? T.shelves.empty : T.shelves.emptyWatchlist} />
          : shown.map(shelf => (
            <CollapsibleSection key={shelf.id} id={`tonight-${shelf.id}`} label={shelf.title} count={shelf.locked ? undefined : shelf.items.length}>
              {!!shelf.note && <Text style={[styles.shelfNote, gutter, { marginBottom: spacing.sm }]}>{shelf.note}</Text>}
              {shelf.locked ? (
                <View style={gutter}>
                  <View style={styles.shelfLocked}>
                    <Text style={styles.shelfNote}>{T.shelves.servicesLocked}</Text>
                    <Button label={PLANS_PAGE.upgradeAction} onPress={onUpgrade} variant="secondary" size="sm" />
                  </View>
                </View>
              ) : (
                <ScrollView horizontal showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{ paddingHorizontal: spacing.xl, gap: spacing.md }}>
                  {shelf.items.map(item => (
                    <TouchableOpacity key={`${item.media_type}:${item.id}`} onPress={() => onOpen(item)} accessibilityRole="button"
                      accessibilityLabel={item.title} style={{ width: SHELF_W }}>
                      <PosterArt uri={posterUrl(item.poster_path, 'w185')} width={SHELF_W} style={{ height: SHELF_W * 1.5 }} />
                      <PosterCaption title={item.title} meta={pickResultMeta(item)} />
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              )}
            </CollapsibleSection>
          ))}
      {!error && shelves.length > 1 && (
        <View style={gutter}><TextLink quiet label={moreShelves ? T.fewerShelves : T.moreShelves} onPress={() => setMoreShelves(v => !v)} /></View>
      )}
    </View>
  );
}


/* The upgrade pop-up over the results layout with no titles or images,
   blurred. Nothing behind it is fetched. */
function Locked({ picker, onUpgrade, styles, colors, dark }: {
  picker: Picker; onUpgrade: () => void; styles: Styles; colors: Palette; dark: boolean;
}) {
  // No trial sentence once the 14 days of everything are on.
  const cardTrial = useCardTrialOffered(useAppData().userId);
  useEffect(() => {
    track(EVENTS.PREMIUM_GATE_HIT, { feature: 'tonight_picker' });
    track(EVENTS.PREMIUM_GATE_VIEWED, { feature: 'tonight_picker', surface: 'page' });
  }, []);
  return (
    <View style={styles.locked}>
      <View style={{ gap: 12 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Text style={styles.qTitle}>{T.heading[pickerTimeOfDay()]}</Text>
        <View style={[styles.hero, { backgroundColor: colors.textSecondary }]} />
        {[0, 1, 2, 3].map(i => (
          <View key={i} style={styles.card}>
            <View style={styles.cardPoster} />
            <View style={{ flex: 1, gap: 8 }}>
              <View style={styles.placeholderLine} />
              <View style={[styles.placeholderLine, { width: '50%', height: 10 }]} />
            </View>
          </View>
        ))}
      </View>
      <BlurView intensity={28} tint={dark ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
      <View style={styles.unlock} accessibilityViewIsModal>
        <TouchableOpacity onPress={picker.closeLock} style={styles.unlockClose} accessibilityRole="button" accessibilityLabel={T.gate.close} hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}>
          <IconClose size={18} color={colors.textSecondary} />
        </TouchableOpacity>
        <View style={styles.unlockBadge} accessible accessibilityLabel={T.gate.label}>
          <PlotWordmark size={16} color={colors.onAccentFill} label={T.gate.brand} style={styles.unlockBrand} />
          <Text style={styles.unlockPremium}>{T.gate.premium}</Text>
        </View>
        <Text style={styles.unlockTitle} accessibilityRole="header">{T.gate.title}</Text>
        <Text style={styles.unlockBody}>{T.gate.body}</Text>
        <View style={{ gap: 12 }}>
          {T.gate.benefits.map(b => (
            <View key={b.title} style={{ flexDirection: 'row', gap: 10 }}>
              <IconCheck size={18} color={colors.textPrimary} strokeWidth={2.2} style={{ marginTop: 2 }} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={styles.unlockBenefitTitle}>{b.title}</Text>
                <Text style={styles.unlockBenefitBody}>{b.body}</Text>
              </View>
            </View>
          ))}
        </View>
        <Button variant="primary" label={PLANS_PAGE.upgradeAction} onPress={onUpgrade} style={styles.unlockCta} />
        <Text style={styles.unlockPrice}>{PLANS_PAGE.premium.priceTerms}</Text>
        {cardTrial && <Text style={styles.unlockPrice}>{PLANS_PAGE.premium.trialNote}</Text>}
      </View>
    </View>
  );
}

export default function TonightScreen() {
  const { colors, resolved } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const reduceMotion = useReduceMotion();
  const { userId, profile, watchlist } = useAppData();
  const { open: openPanel } = useMediaPanel();
  const premium = isPremiumProfile(profile);

  const picker = useTonightPicker({
    enabled: premium,
    storage: PICKER_STORAGE,
    userId,
    watchlistItems: watchlist.items,
    watchlistReady: !watchlist.loading,
    streamingProviders: profile?.streaming_providers,
    region: profile?.region || DEFAULT_REGION,
  });
  const open = (item: PickerCandidate) => { picker.openPick(item); openPanel(item.id, item.media_type); };
  const inResults = picker.phase === 'results' || picker.phase === 'empty' || picker.phase === 'error';
  const spinning = picker.phase === 'spinning';
  // Picks straight from a spin get the reveal; a saved search or restored page does not.
  const [lastPhase, setLastPhase] = useState(picker.phase);
  const [reveal, setReveal] = useState(false);
  if (picker.phase !== lastPhase) {
    setLastPhase(picker.phase);
    setReveal(picker.phase === 'results' ? lastPhase === 'spinning' || reveal : false);
  }
  const locked = picker.phase === 'locked';
  const glass = useGlassOnScroll();
  const headerH = insets.top + SCREEN_HEADER_H;
  const upgrade = () => router.push({ pathname: '/(app)/settings', params: { premium: '1' } });

  const btn = (label: string, onPress: () => void, primary: boolean, icon?: React.ReactNode) => (
    <Button label={label} onPress={onPress} variant={primary ? 'primary' : 'secondary'} icon={icon} />
  );

  return (
    <View style={styles.screen}>
      {/* My Lists' page: content scrolls under the glass title bar. */}
      <ScrollView style={{ flex: 1 }} showsVerticalScrollIndicator={false} scrollEventThrottle={16} onScroll={glass.onScroll}
        contentContainerStyle={{ paddingTop: headerH + spacing.sm, paddingBottom: spacing.xl }}>
        {locked ? (
          <View style={{ paddingHorizontal: spacing.xl }}>
            <Locked
              picker={picker}
              onUpgrade={upgrade}
              styles={styles}
              colors={colors}
              dark={resolved === 'dark'}
            />
          </View>
        ) : spinning ? (
          <View style={{ paddingHorizontal: spacing.xl }}><Finding picker={picker} styles={styles} reduceMotion={reduceMotion} /></View>
        ) : inResults ? (
          <View style={{ paddingHorizontal: spacing.xl }}>
            <Results picker={picker} onOpen={open} styles={styles} colors={colors} reduceMotion={reduceMotion} reveal={reveal} />
          </View>
        ) : (
          <Shelves picker={picker} premium={premium} onOpen={open} onUpgrade={upgrade} styles={styles} colors={colors}
            between={<SavedSearches picker={picker} styles={styles} colors={colors} />} />
        )}
      </ScrollView>
      <GlassHeader scrollY={glass.scrollY} height={headerH}>
        <ScreenHeaderBar title={titleForView('tonight')} showSearch={false} />
      </GlassHeader>

      {/* After a pick: Edit and Regenerate stay in reach above the tab bar. The
          request itself has its one button in the card. */}
      {inResults && (
        <View style={[styles.bar, { marginBottom: tabBarBottom(insets.bottom) + TAB_BAR_HEIGHT }]}>
          <View style={styles.barActions}>
            {btn(T.changeOptions, picker.backToOptions, false)}
            {picker.canSpinAgain ? btn(T.spinAgain, picker.spinAgain, true) : null}
          </View>
        </View>
      )}
    </View>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  moodCard: {
    gap: spacing.md, padding: spacing.lg, borderRadius: radii.md,
    borderWidth: StyleSheet.hairlineWidth, borderColor: colors.borderStrong, backgroundColor: colors.surface,
  },
  moodTitle: { fontFamily: fontFamily.display, fontSize: fontSize.xl, lineHeight: 24, color: colors.textPrimary },
  qTitle: { fontFamily: fontFamily.display, fontSize: fontSize.xxl, lineHeight: 30, color: colors.textPrimary },
  shelfNote: { fontFamily: fontFamily.sans, fontSize: fontSize.xs, color: colors.textMuted },
  shelfLocked: {
    flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.md, padding: spacing.md,
    borderRadius: radii.md, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.borderStrong, backgroundColor: colors.surface,
  },
  screen: { flex: 1, backgroundColor: colors.bg },



  // Movie or show: the segmented rail from Settings > Appearance, sized to its two words.
  typeRail: {
    flexDirection: 'row', alignSelf: 'flex-start', gap: spacing.xs, padding: 3,
    backgroundColor: colors.surfaceSunken, borderRadius: radii.pill,
  },
  typeTab: { paddingVertical: 6, paddingHorizontal: spacing.lg, borderRadius: radii.pill },
  typeTabOn: { backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.borderStrong },
  typeTabText: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.sm, color: colors.textSecondary },
  typeTabTextOn: { color: colors.textPrimary },
  filtersLine: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.xs, minHeight: 44,
    borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border,
  },
  filtersText: { flex: 1, minWidth: 0, fontFamily: fontFamily.sans, fontSize: fontSize.sm, color: colors.textPrimary },
  filtersLabel: { color: colors.textMuted },
  filtersEdit: { fontFamily: fontFamily.sans, fontSize: fontSize.sm, color: colors.textSecondary },
  pickRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  sheetRow: { gap: spacing.sm },
  rowLabel: { fontFamily: fontFamily.sans, fontSize: fontSize.sm, color: colors.textMuted },
  describeNote: { fontFamily: fontFamily.sans, fontSize: fontSize.sm, lineHeight: 18, color: colors.textSecondary },


  bar: {
    paddingHorizontal: spacing.lg, paddingTop: spacing.xl, paddingBottom: spacing.lg, gap: spacing.xxl,
    backgroundColor: colors.bg, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border,
  },
  barActions: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.md },


  findingSlot: { minHeight: 210, justifyContent: 'center', marginTop: spacing.lg },
  finding: { fontFamily: fontFamily.display, fontSize: fontSize.xxl, lineHeight: 34, color: colors.textPrimary },
  findingHl: { backgroundColor: colors.accentFill, color: colors.onAccentFill },
  findingOverlay: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, justifyContent: 'center' },
  hero: { height: 210, borderRadius: radii.lg, overflow: 'hidden', backgroundColor: colors.textPrimary, justifyContent: 'flex-end', padding: spacing.lg },
  // Legibility scrim behind the title, per the design system's text-over-image rule.
  heroChip: {
    alignSelf: 'flex-start', overflow: 'hidden', borderRadius: radii.pill, paddingHorizontal: 10, paddingVertical: 3,
    backgroundColor: colors.accentFill, color: colors.onAccentFill, fontFamily: fontFamily.sansBold, fontSize: fontSize.xs,
  },
  heroTitle: { fontFamily: fontFamily.display, fontSize: fontSize.xxl, color: colors.imageTextPrimary },
  heroMeta: { fontFamily: fontFamily.sans, fontSize: fontSize.xs, color: colors.imageTextSecondary },
  // Why it was picked and where it streams (web: .tonight-hero-why / -where).
  heroWhy: { fontFamily: fontFamily.sans, fontSize: fontSize.sm, lineHeight: 19, color: colors.imageTextPrimary },
  heroWhere: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.xs, color: colors.imageTextPrimary },
  card: { flexDirection: 'row', gap: 14, alignItems: 'center', padding: spacing.md, borderRadius: radii.md, backgroundColor: colors.surfaceSunken },
  cardPoster: { width: 84, height: 126, borderRadius: radii.badge, backgroundColor: colors.borderStrong },
  cardTitle: { fontFamily: fontFamily.display, fontSize: fontSize.xl, color: colors.textPrimary },
  cardMeta: { fontFamily: fontFamily.sans, fontSize: fontSize.xs, color: colors.textSecondary },

  locked: { position: 'relative', minHeight: 640 },
  placeholderLine: { height: 14, width: '80%', borderRadius: radii.pill, backgroundColor: colors.borderStrong },
  unlock: {
    position: 'absolute', top: 48, left: 0, right: 0, gap: 16, padding: 22,
    backgroundColor: colors.surface, borderRadius: radii.lg, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border,
  },
  unlockClose: { position: 'absolute', top: 10, right: 10, width: 40, height: 40, borderRadius: radii.pill, alignItems: 'center', justifyContent: 'center', zIndex: 1 },
  // "plot Premium": the wordmark in Gabarito, both words on one baseline.
  unlockBadge: {
    alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'baseline', gap: 3,
    paddingHorizontal: 12, paddingTop: 4, paddingBottom: 5, borderRadius: radii.pill, backgroundColor: colors.accentFill,
  },
  // Outlines have no text baseline: drop the descender so the ink sits on Premium's baseline.
  unlockBrand: { transform: [{ translateY: 16 * 0.19 }] },
  unlockPremium: { fontFamily: fontFamily.sansBold, fontSize: fontSize.xs, color: colors.onAccentFill },
  unlockTitle: { fontFamily: fontFamily.display, fontSize: fontSize.xxl, lineHeight: 28, color: colors.textPrimary, paddingRight: 32 },
  unlockBody: { fontFamily: fontFamily.sans, fontSize: fontSize.md, lineHeight: 23, color: colors.textSecondary },
  unlockBenefitTitle: { fontFamily: fontFamily.sansBold, fontSize: fontSize.md, color: colors.textPrimary },
  unlockBenefitBody: { fontFamily: fontFamily.sans, fontSize: fontSize.sm, lineHeight: 21, color: colors.textSecondary },
  unlockCta: { marginTop: 4 },
  unlockPrice: { fontFamily: fontFamily.sans, fontSize: fontSize.sm, color: colors.textSecondary, textAlign: 'center', marginTop: -6 },

  resultsHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
  // Same size as the section headings on Home and Calendar.
  resultsTitle: { flex: 1, fontFamily: fontFamily.display, fontSize: fontSize.xl, lineHeight: 23, color: colors.textPrimary },
  saved: { marginTop: spacing.xl, padding: spacing.md, paddingBottom: spacing.xs, borderRadius: radii.md, backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  savedTitle: { fontFamily: fontFamily.display, fontSize: fontSize.lg, color: colors.textPrimary, marginBottom: spacing.xs },
  savedRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 4 },
  savedRowRule: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  savedLabel: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.sm, lineHeight: 20, color: colors.textPrimary },
  savedMeta: { fontFamily: fontFamily.sans, fontSize: fontSize.xs, color: colors.textSecondary },
  savedRemove: { width: 40, height: 40, marginTop: 4, alignItems: 'center', justifyContent: 'center', borderRadius: radii.pill },

});
