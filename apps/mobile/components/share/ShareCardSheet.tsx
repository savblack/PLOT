// Phone share sheet. Web's modal keeps a per-network bar; here the system share
// sheet is the only way out, plus Save to Photos. Captions, thresholds and
// card order come from @plot/core/shareCards.js.
import { STAGE_B_ENABLED } from '../../lib/stageB';
import ShareCardStageB from '../stageB/ShareCardStageB';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  View, Text, Pressable, ScrollView, StyleSheet,
  useWindowDimensions, type ViewInstance,
} from 'react-native';
import AppModal from '../AppModal';
import { TextInput } from '../TextInput';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { IconChevronLeft, IconChevronRight } from '../icons';
import { CARD_FORMATS, presetIndex, shareCaption } from '@plot/core/shareCards.js';
import { SHARE_CARDS as T } from '@plot/core/copy/shareCards.js';
import { COMMON } from '@plot/core/copy/common.js';
import { EVENTS } from '@plot/core/analyticsEvents.js';
import { track } from '../../lib/analytics';
import { captureShareCard, saveCardToPhotos, shareCardFile } from '../../lib/shareCardImage';
import { useTheme } from '../../contexts/ThemeContext';
import { fontFamily, fontSize, spacing, radii, type Palette } from '../../lib/tokens';
import ShareCardView, { type ShareCardModel } from './ShareCardView';
import Button, { TextLink } from '../Button';
import ModalHeader from '../ModalHeader';
import { usePageSheetTop } from '../PageSheet';
import Loader from '../Loader';
import { SheetActions } from '../BottomSheet';

type ShareCardSheetProps = {
  cards: ShareCardModel[];
  preset?: string | null;
  profile: { username?: string | null } | null;
  source: string;
  loading?: boolean;
  onClose: () => void;
};

function unlockLine(card: ShareCardModel) {
  const { have, needed } = card.need;
  if (card.id === 'streak') return T.unlockStreak(needed);
  if (card.id.startsWith('top5')) return T.unlockTop5(have, needed);
  if (card.id === 'month-wrap') return T.unlockMonth(have, needed, card.monthName || '');
  if (card.id === 'activity') return T.unlockActivity(have, needed);
  if (card.id === 'crowd') return T.unlockCrowd(have, needed);
  if (card.id === 'genres') return T.unlockGenres(have, needed);
  if (card.id === 'person') return T.unlockPerson(have, needed);
  return T.unlockTitles(have, needed);
}

function Chevron({ dir, color }: { dir: 'left' | 'right'; color: string }) {
  const Icon = dir === 'left' ? IconChevronLeft : IconChevronRight;
  return <Icon size={16} color={color} />;
}

function LiveShareCardSheet({
  cards, preset, profile, source, loading = false, onClose,
}: ShareCardSheetProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const insets = useSafeAreaInsets();
  const sheetTop = usePageSheetTop();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const [index, setIndex] = useState(() => presetIndex(cards, preset || undefined));
  const [format, setFormat] = useState<'post' | 'story'>('post');
  const [busy, setBusy] = useState<'share' | 'save' | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const shotRef = useRef<ViewInstance>(null);
  const opened = useRef(false);

  const card = cards[Math.min(index, Math.max(cards.length - 1, 0))];
  const size = CARD_FORMATS[format];
  const stageWidth = windowWidth - spacing.xl * 2;
  const maxHeight = format === 'story' ? windowHeight * 0.42 : windowHeight * 0.34;
  const scale = Math.min(stageWidth / size.width, maxHeight / size.height);
  const previewW = size.width * scale;
  const previewH = size.height * scale;

  useEffect(() => {
    if (opened.current || !card) return;
    opened.current = true;
    track(EVENTS.SHARE_CARD_OPENED, { source, card: card.id });
  }, [card, source]);

  const go = (next: number) => {
    setIndex(next);
    setStatus(null);
  };

  const send = async (target: 'share' | 'save') => {
    if (busy || !card?.available || !shotRef.current) return;
    setBusy(target);
    setStatus(null);
    try {
      const uri = await captureShareCard(shotRef);
      if (target === 'save') {
        await saveCardToPhotos(uri);
        setStatus(T.downloaded);
      } else {
        const shared = await shareCardFile(uri, captionNow);
        if (!shared) {
          setBusy(null);
          return;
        }
      }
      track(EVENTS.SHARE_CARD_SENT, { card: card.id, format, target });
    } catch (err) {
      console.error('[share card]', err);
      setStatus(T.failed);
    }
    setBusy(null);
  };

  return (
    <AppModal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={[styles.sheet, { paddingTop: sheetTop, paddingBottom: insets.bottom + spacing.lg }]}>
        <ModalHeader title={T.sheetTitle} action={(
          <View style={styles.headActions}>
          <View style={styles.formats}>
            {(['post', 'story'] as const).map(id => {
              const on = format === id;
              return (
                <Pressable
                  key={id}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: on }}
                  onPress={() => { setFormat(id); setStatus(null); }}
                  style={[styles.format, on && styles.formatOn]}
                >
                  <Text style={[styles.formatText, on && styles.formatTextOn]}>{id === 'post' ? T.post : T.story}</Text>
                </Pressable>
              );
            })}
          </View>
          <TextLink quiet label={COMMON.cancel} onPress={onClose} />
          </View>
        )} />

        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          {!card && (
            <View style={styles.loading} accessibilityRole="progressbar" accessibilityLabel={T.loadingCards}>
              <Loader fill={false} style={styles.loader} />
              <Text style={styles.loadingText}>{loading ? T.loadingCards : T.failed}</Text>
            </View>
          )}

          {card && (
            <View style={styles.stage}>
              {cards.length > 1 && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={T.previousCard}
                  disabled={index === 0}
                  onPress={() => go(Math.max(0, index - 1))}
                  style={[styles.arrow, index === 0 && styles.arrowOff]}
                >
                  <Chevron dir="left" color={colors.textPrimary} />
                </Pressable>
              )}
              <View
                style={[styles.preview, { width: previewW, height: previewH }]}
                accessibilityLabel={T.cardOf(index + 1, cards.length)}
              >
                <View style={[{ width: size.width, height: size.height, transform: [{ scale }], transformOrigin: 'top left' }, !card.available && styles.previewLocked]}>
                  <ShareCardView card={card} format={format} width={size.width} />
                </View>
                {!card.available && (
                  <View style={styles.lock}>
                    <View style={styles.lockNote}>
                      <Text style={styles.lockTitle}>{T.locked}</Text>
                      <Text style={styles.lockLine}>{unlockLine(card)}</Text>
                    </View>
                  </View>
                )}
              </View>
              {cards.length > 1 && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={T.nextCard}
                  disabled={index >= cards.length - 1}
                  onPress={() => go(Math.min(cards.length - 1, index + 1))}
                  style={[styles.arrow, index >= cards.length - 1 && styles.arrowOff]}
                >
                  <Chevron dir="right" color={colors.textPrimary} />
                </Pressable>
              )}
            </View>
          )}

          {cards.length > 1 && (
            <View style={styles.dots} accessibilityElementsHidden>
              {cards.map((item, dot) => (
                <View key={item.id} style={[styles.dot, dot === index && styles.dotOn]} />
              ))}
            </View>
          )}

          {card?.available && (
            <Caption
              key={card.id}
              card={card}
              profile={profile}
              styles={styles}
              busy={busy}
              onShare={() => { void send('share'); }}
              onSave={() => { void send('save'); }}
            />
          )}

          {!!status && (
            <Text style={styles.status} accessibilityLiveRegion="polite">{status}</Text>
          )}
        </ScrollView>

        {/* Native-size card, off the sheet, so the PNG is 1200 or 1080 wide
            rather than the scaled preview. */}
        {card?.available && (
          <View pointerEvents="none" style={styles.capture}>
            <View ref={shotRef} collapsable={false}>
              <ShareCardView card={card} format={format} width={size.width} />
            </View>
          </View>
        )}
      </View>
    </AppModal>
  );
}

function Caption({
  card, profile, styles, busy, onShare, onSave,
}: {
  card: ShareCardModel;
  profile: { username?: string | null } | null;
  styles: ReturnType<typeof makeStyles>;
  busy: 'share' | 'save' | null;
  onShare: () => void;
  onSave: () => void;
}) {
  const written = shareCaption(card, profile || {}, T.captions);
  const [edited, setEdited] = useState<string | null>(null);
  return (
    <View style={styles.captionBlock}>
      <Text style={styles.captionLabel}>{T.caption}</Text>
      <TextInput
        value={edited ?? written}
        onChangeText={setEdited}
        multiline
        style={styles.caption}
        accessibilityLabel={T.caption}
      />
      <SheetActions>
        <Button variant="primary" flex label={busy === 'share' ? T.working : T.shareAction} accessibilityLabel={T.shareAction} disabled={!!busy} onPress={onShare} />
        <Button flex label={busy === 'save' ? T.working : T.saveToPhotos} accessibilityLabel={T.saveToPhotos} disabled={!!busy} onPress={onSave} />
      </SheetActions>
      <CaptionBridge text={edited ?? written} />
    </View>
  );
}

// The share action lives on the sheet, and the caption lives in this field.
// A module slot is the handoff so the field can remount per card without an
// effect copying the text upward.
let captionNow = '';
function CaptionBridge({ text }: { text: string }) {
  captionNow = text;
  return null;
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  sheet: { flex: 1, backgroundColor: colors.surface },
  headActions: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  formats: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceSunken,
    borderRadius: radii.pill,
    padding: 2,
  },
  format: { paddingHorizontal: spacing.md, paddingVertical: spacing.xs + 2, borderRadius: radii.pill },
  formatOn: { backgroundColor: colors.surface },
  formatText: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.sm, color: colors.textMuted },
  formatTextOn: { color: colors.textPrimary },
  body: { paddingHorizontal: spacing.xl, paddingTop: spacing.lg, gap: spacing.lg },
  loading: { alignItems: 'center', gap: spacing.md, paddingVertical: spacing.xl * 2 },
  loader: { paddingVertical: 0 },
  loadingText: { fontFamily: fontFamily.sans, fontSize: fontSize.sm, color: colors.textSecondary },
  stage: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm },
  arrow: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceRaised,
  },
  arrowOff: { opacity: 0.35 },
  preview: { overflow: 'hidden', borderRadius: 14 },
  // Only the sample card fades. The "Not yet" note used to fade with it and sat
  // straight on the sample's own words, so neither could be read.
  previewLocked: { opacity: 0.25 },
  lock: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  lockNote: {
    alignItems: 'center',
    gap: spacing.xs,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  lockTitle: { fontFamily: fontFamily.display, fontSize: fontSize.lg, color: colors.textPrimary },
  lockLine: { fontFamily: fontFamily.sans, fontSize: fontSize.sm, color: colors.textSecondary, textAlign: 'center' },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 6 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.borderStrong },
  dotOn: { backgroundColor: colors.textPrimary },
  captionBlock: { gap: spacing.sm },
  captionLabel: {
    fontFamily: fontFamily.sansBold,
    fontSize: fontSize.xs,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    color: colors.textMuted,
  },
  caption: {
    minHeight: 64,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderControl,
    borderRadius: radii.md,
    padding: spacing.md,
    fontFamily: fontFamily.sans,
    fontSize: fontSize.md,
    color: colors.textPrimary,
    backgroundColor: colors.surface,
    textAlignVertical: 'top',
  },
  status: { fontFamily: fontFamily.sans, fontSize: fontSize.sm, color: colors.textSecondary },
  capture: { position: 'absolute', left: -4000, top: 0 },
});

// Stage B's sheet (components/stageB/ShareCardStageB.tsx) takes this one's place while its switch is on.
export default function ShareCardSheet(props: ShareCardSheetProps) {
  return STAGE_B_ENABLED ? <ShareCardStageB {...props} /> : <LiveShareCardSheet {...props} />;
}
