/**
 * The share sheet (Figma "Mobile / Share card"; Stage B). The iPhone
 * counterpart of web's components/stageB/ShareCardStageB.jsx and
 * ShareCardStageBView.jsx. It takes the same props as the current sheet
 * (components/share/ShareCardSheet.tsx), which shows this one in its place
 * while STAGE_B_ENABLED is on.
 *
 * Nothing about the cards is new. They come from buildShareCards /
 * useShareCards (@plot/core), the picture is the current ShareCardView, and
 * the PNG, the system share sheet and Save to Photos are lib/shareCardImage,
 * exactly as before. The sheet's title, the line under a locked card, the
 * order Share tries things in and the link are @plot/core/shareCardStageB.js,
 * and the wording is PROFILE_STAGE_B.sheet, so the two apps say the same.
 *
 * Where it departs from web, because this is a phone: there is no image
 * clipboard, so Share hands the picture to the system share sheet and falls
 * back to Photos; Save image is a text link under the two buttons (the frame
 * draws Share and Copy link only). Copy link copies through lib/clipboard.ts;
 * in an app build older than that module it opens the system share sheet with
 * the link instead, where Copy is the first action.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, useWindowDimensions, View, type ViewInstance } from 'react-native';
import { CARD_FORMATS, presetIndex, shareCaption } from '@plot/core/shareCards.js';
import { copyText } from '../../lib/clipboard';
import { shareRoutes, shareSheetLink, shareSheetTitle, shareStep, shareUnlockLine, type ShareRoute } from '@plot/core/shareCardStageB.js';
import { SHARE_CARDS } from '@plot/core/copy/shareCards.js';
import { PROFILE_STAGE_B } from '@plot/core/copy/profileStageB.js';
import { EVENTS } from '@plot/core/analyticsEvents.js';
import { track } from '../../lib/analytics';
import { shareLink } from '../../lib/share';
import { captureShareCard, saveCardToPhotos, shareCardFile } from '../../lib/shareCardImage';
import { Palette, fontFamily, fontSize, radii, spacing } from '../../lib/tokens';
import { useTheme } from '../../contexts/ThemeContext';
import BottomSheet, { SheetActions } from '../BottomSheet';
import Button, { TextLink } from '../Button';
import Icon from '../Icon';
import { IconChevronLeft, IconChevronRight } from '../icons';
import Loader from '../Loader';
import ShareCardView, { type ShareCardModel } from '../share/ShareCardView';

const S = PROFILE_STAGE_B.sheet;
type Format = 'post' | 'story';
const FORMATS: { id: Format; label: string }[] = [{ id: 'post', label: S.post }, { id: 'story', label: S.story }];
const HIT = { top: 7, bottom: 7 };

export default function ShareCardStageB({ cards, preset, profile, source, loading = false, onClose }: {
  cards: ShareCardModel[];
  preset?: string | null;
  profile: { username?: string | null } | null;
  source: string;
  loading?: boolean;
  onClose: () => void;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  // Until a card is chosen the sheet sits on the preset, also when the cards arrive after it opened.
  const [picked, setPicked] = useState<number | null>(null);
  const [format, setFormat] = useState<Format>('post');
  const [busy, setBusy] = useState<'share' | 'save' | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [stageWidth, setStageWidth] = useState(0);
  const shotRef = useRef<ViewInstance>(null);
  const opened = useRef(false);

  const count = cards.length;
  const index = Math.min(picked ?? presetIndex(cards, preset || undefined), Math.max(count - 1, 0));
  const card: ShareCardModel | undefined = cards[index];
  const size = CARD_FORMATS[format];
  const locked = !!card && !card.available;
  const ready = !!card && !locked;

  // The card is drawn at its real size and scaled down to the sheet's width.
  const width = stageWidth || windowWidth - spacing.xl * 2;
  const maxHeight = format === 'story' ? windowHeight * 0.42 : windowHeight * 0.34;
  const scale = Math.min(width / size.width, maxHeight / size.height);

  useEffect(() => {
    if (opened.current || !card) return;
    opened.current = true;
    track(EVENTS.SHARE_CARD_OPENED, { source, card: card.id });
  }, [card, source]);

  const step = (by: -1 | 1) => { setStatus(null); setPicked(shareStep(index, by, count)); };

  const send = async (button: 'share' | 'save') => {
    if (busy || !card || !ready || !shotRef.current) return;
    setBusy(button);
    setStatus(null);
    let uri: string;
    try {
      uri = await captureShareCard(shotRef);
    } catch (err) {
      console.error('[share card]', err);
      setStatus(S.failed);
      setBusy(null);
      return;
    }
    // Best first: the system share sheet, else Photos. A phone has no image clipboard.
    const routes: ShareRoute[] = button === 'save' ? ['download'] : shareRoutes({ canShareFiles: true });
    let sent: 'share' | 'save' | null = null;
    for (const route of routes) {
      if (route === 'native') {
        try {
          // Closing the system share sheet is a choice, not a failure: stop, and do not save behind their back.
          if (!(await shareCardFile(uri, shareCaption(card, profile || {}, SHARE_CARDS.captions)))) break;
          sent = 'share';
        } catch {
          continue;
        }
      } else if (route === 'download') {
        try {
          await saveCardToPhotos(uri);
          setStatus(button === 'save' ? S.imageSaved : S.imageSavedInstead);
          sent = 'save';
        } catch (err) {
          console.error('[share card]', err);
          setStatus(S.failed);
        }
      } else {
        continue;
      }
      break;
    }
    if (sent) track(EVENTS.SHARE_CARD_SENT, { card: card.id, format, target: sent });
    setBusy(null);
  };

  // The tap that closes the system share sheet also lands on this sheet's
  // backdrop or Cancel. Closing this sheet while the system one is still on top
  // of it left the app deaf to touch until it was restarted (SUH-719), so the
  // sheet stays until the share or save has finished.
  const closeSheet = () => { if (!busy) onClose(); };

  const copyLink = async () => {
    setStatus(null);
    const url = shareSheetLink(profile);
    const eventProps = { card: card?.id, format, target: 'link' };
    // An app build from before the clipboard module was added cannot copy
    // (lib/clipboard.ts), so there the link goes to the system share sheet.
    if (await copyText(url)) {
      track(EVENTS.SHARE_CARD_SENT, eventProps);
      setStatus(S.linkCopied);
      return;
    }
    void shareLink({ url, event: EVENTS.SHARE_CARD_SENT, eventProps });
  };

  return (
    <BottomSheet visible onClose={closeSheet} title={S.titles[shareSheetTitle(card)]} maxHeight="92%">
      <View style={styles.head}>
        <View style={styles.formats} accessibilityRole="radiogroup" accessibilityLabel={S.formatLabel}>
          {FORMATS.map(option => {
            const on = format === option.id;
            return (
              <TouchableOpacity
                key={option.id}
                style={[styles.format, on && styles.formatOn]}
                activeOpacity={0.75}
                onPress={() => { setStatus(null); setFormat(option.id); }}
                hitSlop={HIT}
                accessibilityRole="radio"
                accessibilityState={{ selected: on }}
              >
                <Text style={[styles.formatText, on && styles.formatTextOn]} numberOfLines={1}>{option.label}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
        {count > 1 ? (
          <View style={styles.pager}>
            <TouchableOpacity style={[styles.step, index === 0 && styles.stepOff]} onPress={() => step(-1)} disabled={index === 0} hitSlop={HIT} accessibilityRole="button" accessibilityLabel={S.previousCard}>
              <IconChevronLeft size={16} color={colors.textPrimary} />
            </TouchableOpacity>
            <Text style={styles.pagerText} numberOfLines={1} accessibilityLabel={S.cardOf(index + 1, count)} accessibilityLiveRegion="polite">{S.pager(index + 1, count)}</Text>
            <TouchableOpacity style={[styles.step, index === count - 1 && styles.stepOff]} onPress={() => step(1)} disabled={index === count - 1} hitSlop={HIT} accessibilityRole="button" accessibilityLabel={S.nextCard}>
              <IconChevronRight size={16} color={colors.textPrimary} />
            </TouchableOpacity>
          </View>
        ) : null}
      </View>

      <View style={styles.stage} onLayout={event => setStageWidth(event.nativeEvent.layout.width)}>
        {card ? (
          <View style={[styles.preview, { width: size.width * scale, height: size.height * scale }]}>
            <View style={[{ width: size.width, height: size.height, transform: [{ scale }], transformOrigin: 'top left' }, locked && styles.dimmed]}>
              <ShareCardView card={card} format={format} width={size.width} />
            </View>
            {locked ? (
              <View style={styles.lock}>
                <View style={styles.lockNote}>
                  <Text style={styles.lockTitle}>{S.locked}</Text>
                  <Text style={styles.lockLine}>{shareUnlockLine({ ...card, monthName: card.monthName || '' }, SHARE_CARDS)}</Text>
                </View>
              </View>
            ) : null}
          </View>
        ) : (
          <View style={styles.loading} accessible accessibilityRole="progressbar" accessibilityLabel={S.loading}>
            <Loader fill={false} style={styles.loader} />
            <Text style={styles.loadingText}>{loading ? S.loading : S.failed}</Text>
          </View>
        )}
      </View>

      <SheetActions>
        <Button variant="primary" flex label={busy === 'share' ? S.working : S.share} accessibilityLabel={S.share} disabled={!ready || !!busy} onPress={() => { void send('share'); }}
          icon={<Icon name="upload" size={16} color={colors.onAccentFill} />} />
        <Button flex label={S.copyLink} onPress={copyLink} icon={<Icon name="copy" size={16} color={colors.textPrimary} />} />
      </SheetActions>
      <TextLink quiet label={busy === 'save' ? S.working : S.saveImage} accessibilityLabel={S.saveImage} disabled={!ready || !!busy} onPress={() => { void send('save'); }} style={styles.save} />

      {status ? <Text style={styles.status} accessibilityLiveRegion="polite">{status}</Text> : null}

      {/* The card at its real size, off the sheet, so the PNG is 1200 or 1080 wide rather than the scaled preview. */}
      {ready && card ? (
        <View pointerEvents="none" style={styles.capture}>
          <View ref={shotRef} collapsable={false}>
            <ShareCardView card={card} format={format} width={size.width} />
          </View>
        </View>
      ) : null}
    </BottomSheet>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
  // ── Post / Story ──
  formats: { flexDirection: 'row', gap: spacing.xs, padding: spacing.xs, borderRadius: radii.pill, backgroundColor: colors.surfaceSunken },
  format: { paddingVertical: 6, paddingHorizontal: 14, borderRadius: radii.pill },
  formatOn: { backgroundColor: colors.surfaceRaised },
  formatText: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.sm, lineHeight: 18, color: colors.textSecondary },
  formatTextOn: { color: colors.textPrimary },
  // ── Which card ──
  pager: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  step: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceRaised },
  stepOff: { opacity: 0.35 },
  pagerText: { fontFamily: fontFamily.sansTabular, fontSize: fontSize.sm, lineHeight: 18, color: colors.textSecondary },
  // ── The card ──
  stage: { alignItems: 'center' },
  preview: { overflow: 'hidden', borderRadius: 24 },
  // The "Not yet" note sat straight on the faded sample card's own words, so
  // neither could be read (seen on an iPhone, 22 Dec 2026). The sample fades
  // further and the note gets its own surface.
  dimmed: { opacity: 0.25 },
  lock: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', padding: spacing.lg },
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
  lockTitle: { fontFamily: fontFamily.displaySemi, fontSize: 18, lineHeight: 24, letterSpacing: -0.18, color: colors.textPrimary, textAlign: 'center' },
  lockLine: { maxWidth: 260, fontFamily: fontFamily.sans, fontSize: fontSize.sm, lineHeight: 18, color: colors.textSecondary, textAlign: 'center' },
  loading: { alignItems: 'center', gap: spacing.md, paddingVertical: spacing.xl * 2 },
  loader: { paddingVertical: 0 },
  loadingText: { fontFamily: fontFamily.sans, fontSize: fontSize.sm, lineHeight: 18, color: colors.textSecondary },
  // ── Under the buttons ──
  save: { alignSelf: 'center' },
  status: { fontFamily: fontFamily.sans, fontSize: fontSize.sm, lineHeight: 18, color: colors.textSecondary, textAlign: 'center' },
  capture: { position: 'absolute', left: -4000, top: 0 },
});
