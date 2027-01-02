/**
 * A book's, audiobook's, game's, anime's or manga's own page. Hidden while MEDIA_CATALOG_ENABLED
 * is off (the screen sends you to Library). The RN counterpart of web's
 * MediaItemPage.jsx: loading, saving and every fact shown come from
 * @plot/core (useMediaItem, mediaItemPage, mediaLibrary).
 *
 * It is drawn with the movie and TV page's own pieces (stageB/TitleStageBView:
 * the hero, the buttons, the tags, the Details table, Also as), after Figma's
 * "Mobile / Title / Book" and "Audiobook" (Savannah, 2 Jan 2027: these pages
 * should match a movie's). Like a movie's it has no kind chip on the artwork
 * and no bookmark on the first button; the kind leads the line under the title.
 * The design's "Where to read" and "Where to listen" are not drawn: nothing
 * Plot uses says where a book is sold or what it costs.
 *
 * The cover is the hero's artwork, softened (see HeroTitle.blurRadius).
 */
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Redirect, useRouter, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useMediaItem } from '@plot/core/useMediaItem.js';
import { reportAlsoAsOpen } from '@plot/core/mediaLibrary.js';
import { useFreePlan } from '@plot/core/useFreePlan.js';
import { canTrack, typeGroupFor } from '@plot/core/freeType.js';
import { isPremiumProfile } from '@plot/core/premium.js';
import { alsoAsInCatalog, alsoAsLabel, itemDetails, itemFacts, itemHeroLine, itemNoteState, parseProgressInput, progressInput, progressText, ratingFromTen, ratingToTen } from '@plot/core/mediaItemPage.js';
import { MEDIA_STATUSES, statusLabel } from '@plot/core/mediaCatalog.js';
import { MEDIA_CATALOG_ENABLED } from '@plot/core/features.js';
import { LIBRARY_TAB_PARAM } from '@plot/core/navigation.js';
import { nextRating } from '@plot/core/ratings.js';
import { MEDIA_ITEM } from '@plot/core/copy/mediaItemPage.js';
import { FREE_PLAN } from '@plot/core/copy/freePlan.js';
import { PRIVATE_NOTES } from '@plot/core/copy/privateNotes.js';
import { PRIVATE_NOTE_LIMIT, noteLength } from '@plot/core/privateNotes.js';
import { useAppData } from '../contexts/AppDataContext';
import { useMediaPanel } from '../contexts/MediaPanelContext';
import { useTheme } from '../contexts/ThemeContext';
import { TAB_BAR_CLEARANCE } from '../lib/tabBar';
import { Palette, fontFamily, fontSize, radii, spacing } from '../lib/tokens';
import { useAccessibilityTextSize } from '../lib/a11y';
import { AlsoAs, DetailsTable, Hero, makeTitleStyles } from './stageB/TitleStageBView';
import BackBar from './BackBar';
import Button, { TextLink } from './Button';
import Chip from './Chip';
import ComposeSheet from './ComposeSheet';
import EmptyState from './EmptyState';
import Loader from './Loader';
import Stars from './Stars';
import { TextInput } from './TextInput';

// How far the cover is softened behind the title (HeroTitle.blurRadius).
const COVER_BLUR = 24;

/** An "Also as" link: a movie or show TMDB confirmed, or a book, audiobook, game, anime or manga in the catalog. */
type AlsoAsLink = { kind: 'movie' | 'tv' | 'book' | 'audiobook' | 'game' | 'anime' | 'manga'; title: string; year: number | null; id?: string; tmdbId?: number };
type AlsoAsRow = AlsoAsLink & { key: string; label: string };
/** A catalog item opens its own page here; a movie or show opens the title. */
const inCatalog = (link: AlsoAsLink) => alsoAsInCatalog(link);

type ProgressUnit = 'percent' | 'minutes' | 'hours' | 'episodes' | 'chapters';

/** The progress box: a book with a page count asks for the page (core progressInput), the rest in the row's unit. */
function Progress({ item, row, disabled, onSave }: {
  item: Parameters<typeof progressInput>[0]; row: { progress_unit: string | null; progress_value: number | null }; disabled: boolean; onSave: (value: number | null) => void;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const input = progressInput(item, row);
  const byPage = input.kind === 'page';
  const [text, setText] = useState(progressText(input, row.progress_value));
  const [invalid, setInvalid] = useState(false);
  const label = input.kind === 'page' ? MEDIA_ITEM.pageLabel : MEDIA_ITEM.progressLabel[input.unit as ProgressUnit];
  const error = input.kind === 'page' ? MEDIA_ITEM.pageInvalid(input.pages) : MEDIA_ITEM.progressInvalid[input.unit as ProgressUnit];
  const submit = () => {
    const parsed = parseProgressInput(text, input);
    setInvalid(parsed === undefined);
    if (parsed !== undefined) onSave(parsed);
  };
  return (
    <View>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.progressRow}>
        <TextInput
          style={[styles.input, invalid && styles.inputInvalid]}
          value={text}
          onChangeText={(next) => { setText(next); setInvalid(false); }}
          onSubmitEditing={submit}
          keyboardType={byPage ? 'number-pad' : 'decimal-pad'}
          returnKeyType="done"
          accessibilityLabel={input.kind === 'page' ? `${label} ${MEDIA_ITEM.pageOf(input.pages)}` : label}
        />
        {input.kind === 'page' && <Text style={styles.progressOf}>{MEDIA_ITEM.pageOf(input.pages)}</Text>}
        <Button label={MEDIA_ITEM.progressSave} size="sm" disabled={disabled} onPress={submit} />
      </View>
      {invalid && <Text style={styles.error} accessibilityRole="alert">{error}</Text>}
    </View>
  );
}

export default function MediaItemView({ itemId }: { itemId: string }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const shared = useMemo(() => makeTitleStyles(colors), [colors]);
  // At the accessibility text sizes the two buttons stack, as a movie's do.
  const half = useAccessibilityTextSize() ? null : shared.btnHalf;
  const insets = useSafeAreaInsets();
  const router = useRouter();
  // Always to Library's Books, games and anime view, as web's link does. Going
  // back through the tab history lands on Home whenever this page was opened
  // from a link.
  const back = () => router.navigate(`/(app)/my-lists?${LIBRARY_TAB_PARAM}=media` as Href);
  const { userId, profile } = useAppData();
  const { open } = useMediaPanel();
  const { access } = useFreePlan({ userId, isPremium: profile ? isPremiumProfile(profile) : null });
  const signedIn = Boolean(userId);
  const page = useMediaItem(itemId, { signedIn });
  // The note being written, or null while the sheet is shut. It is the row's own
  // `note`, which only its owner can read, so it is worded as the private note is.
  const [noteDraft, setNoteDraft] = useState<string | null>(null);

  if (!MEDIA_CATALOG_ENABLED) return <Redirect href={'/(app)/my-lists' as Href} />;

  const { item, row } = page;
  const busy = Boolean(page.saving);
  // Until there is an item to draw, the plain bar and a message.
  let plain = null;
  if (page.loading) plain = <Loader />;
  else if (page.error) plain = <EmptyState title={MEDIA_ITEM.loadFailedTitle} action={<Button label={MEDIA_ITEM.retry} size="sm" onPress={page.reload} />} />;
  else if (!item) plain = <EmptyState title={MEDIA_ITEM.notFoundTitle} body={MEDIA_ITEM.notFoundBody} />;
  if (plain || !item) {
    return (
      <View style={[styles.screen, { paddingTop: insets.top }]}>
        <BackBar label={MEDIA_ITEM.back} onBack={back} />
        {plain}
      </View>
    );
  }

  const { kindLabel, genres } = itemFacts(item);
  const details = itemDetails(item).map((fact: { label: string; value: string }) => ({ key: fact.label, ...fact }));
  const ten = ratingToTen(row?.rating);
  const tracked = row && row.id && row.status !== 'planned';
  // Their free plan keeps something else: show what they saved and why it
  // cannot change. Removing it is still allowed.
  const readOnly = !canTrack(access, item.kind);
  // The note's rule (any time; read-only shows a saved note) is core's, shared with web.
  const note = itemNoteState(row, { readOnly });
  const group = typeGroupFor(item.kind) as 'screen' | 'books' | 'games' | 'anime' | null;
  const links: AlsoAsRow[] = (page.links as AlsoAsLink[]).map((link) => ({ ...link, key: `${link.kind}:${link.id ?? link.tmdbId}`, label: alsoAsLabel(link) }));
  const openLink = (link: AlsoAsRow) => {
    reportAlsoAsOpen(item.kind, link);
    if (inCatalog(link)) router.push({ pathname: '/(app)/media/[id]', params: { id: link.id } } as unknown as Href);
    else if (link.tmdbId != null && (link.kind === 'movie' || link.kind === 'tv')) open(link.tmdbId, link.kind);
  };

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + TAB_BAR_CLEARANCE }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <Hero
          topInset={insets.top}
          title={{ name: item.title, kindLabel, facts: itemHeroLine(item), backdrop: item.cover_url || null, blurRadius: COVER_BLUR }}
          onBack={back}
          onShare={null}
          onMore={null}
          styles={shared}
          colors={colors}
        />
        <View style={shared.content}>
          {signedIn ? (
            <View style={shared.status}>
              {readOnly && (
                <>
                  {!!row && <Text style={shared.small}>{statusLabel(item.kind, row.status)}</Text>}
                  <Text style={shared.readOnly}>{group ? FREE_PLAN.readOnly[group] : FREE_PLAN.readOnly.any}</Text>
                </>
              )}
              {!readOnly && !row && (
                // Two equal buttons, as on a movie: save it, or say you have started it.
                <View style={[shared.statusPair, !half && shared.statusPairStacked]}>
                  <TouchableOpacity
                    style={[shared.btn, shared.btnPrimary, half, busy && shared.off]}
                    activeOpacity={0.75}
                    onPress={() => page.setStatus('planned')}
                    disabled={busy}
                    accessibilityRole="button"
                    accessibilityState={{ disabled: busy }}
                  >
                    <Text style={[shared.btnText, { color: colors.onAccentFill }]} numberOfLines={1}>{statusLabel(item.kind, 'planned')}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[shared.btn, shared.btnSecondary, half, busy && shared.off]}
                    activeOpacity={0.75}
                    onPress={() => page.setStatus('in_progress')}
                    disabled={busy}
                    accessibilityRole="button"
                    accessibilityState={{ disabled: busy }}
                  >
                    <Text style={shared.btnText} numberOfLines={1}>{MEDIA_ITEM.start[item.kind as keyof typeof MEDIA_ITEM.start]}</Text>
                  </TouchableOpacity>
                </View>
              )}
              {!readOnly && !!row && (
                <View style={styles.block}>
                  <Text style={shared.overline}>{MEDIA_ITEM.statusHeading}</Text>
                  <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel={MEDIA_ITEM.statusHeading}>
                    {MEDIA_STATUSES.map((status: string) => (
                      <Chip
                        key={status}
                        size="sm"
                        accessibilityRole="radio"
                        label={statusLabel(item.kind, status)}
                        selected={row.status === status}
                        disabled={busy}
                        onPress={() => { if (row.status !== status) page.setStatus(status); }}
                      />
                    ))}
                  </View>
                </View>
              )}
              {!readOnly && tracked && (
                <>
                  <Progress
                    key={`${row.id}:${row.progress_value}`}
                    item={item}
                    row={row}
                    disabled={busy}
                    onSave={page.setProgress}
                  />
                  <View style={shared.rating}>
                    <Text style={shared.overline}>{MEDIA_ITEM.ratingHeading}</Text>
                    <Stars value={ten} disabled={busy} label={MEDIA_ITEM.ratingLabel} onPick={(picked) => page.setRating(ratingFromTen(nextRating(ten, picked)))} starWidth={44} size={32} />
                  </View>
                </>
              )}
              {note.show && !!note.note && (
                <TouchableOpacity style={shared.noteBox} activeOpacity={0.8} onPress={() => setNoteDraft(note.note)} disabled={busy || !note.canEdit} accessibilityRole="button" accessibilityLabel={`${PRIVATE_NOTES.edit}. ${note.note}`}>
                  <View style={shared.noteHead}>
                    <Text style={shared.overline}>{PRIVATE_NOTES.label}</Text>
                    {note.canEdit ? <Text style={shared.noteEdit}>{PRIVATE_NOTES.edit}</Text> : null}
                  </View>
                  <Text style={shared.noteText}>{note.note}</Text>
                </TouchableOpacity>
              )}
              {note.show && !note.note && note.canEdit && (
                <TouchableOpacity style={[shared.btn, shared.btnOutline, busy && shared.off]} activeOpacity={0.75} onPress={() => setNoteDraft(note.note)} disabled={busy} accessibilityRole="button" accessibilityState={{ disabled: busy }}>
                  <Text style={shared.btnText} numberOfLines={1}>{PRIVATE_NOTES.add}</Text>
                </TouchableOpacity>
              )}
              {note.show && note.addsToLibrary && <Text style={shared.small}>{MEDIA_ITEM.noteAddsToLibrary(statusLabel(item.kind, 'planned'))}</Text>}
              {page.failed && noteDraft == null && <Text style={shared.error} accessibilityRole="alert">{MEDIA_ITEM.saveFailed}</Text>}
              {!!row?.id && (
                <TextLink
                  quiet
                  disabled={busy}
                  label={page.saving === 'remove' ? MEDIA_ITEM.removing : MEDIA_ITEM.remove}
                  onPress={page.remove}
                />
              )}
            </View>
          ) : (
            <Text style={shared.note}>{MEDIA_ITEM.signedOut}</Text>
          )}

          {genres.length > 0 && (
            <View style={shared.tags}>
              {genres.map((genre: string) => <View key={genre} style={shared.tag}><Text style={shared.tagText} numberOfLines={1}>{genre}</Text></View>)}
            </View>
          )}
          {item.description
            ? <Text style={shared.overview}>{item.description}</Text>
            : <Text style={shared.small}>{page.detailsPending ? MEDIA_ITEM.detailsPending : MEDIA_ITEM.noDescription}</Text>}

          {details.length > 0 && <DetailsTable rows={details} styles={shared} />}
          {links.length > 0 && <AlsoAs links={links} onOpen={openLink} styles={shared} colors={colors} />}
        </View>
      </ScrollView>
      {noteDraft != null && (
        <ComposeSheet
          title={PRIVATE_NOTES.label}
          value={noteDraft}
          saved={row?.note || ''}
          onChangeText={setNoteDraft}
          limit={PRIVATE_NOTE_LIMIT}
          length={noteLength(noteDraft)}
          placeholder={PRIVATE_NOTES.placeholder}
          hint={PRIVATE_NOTES.privacy}
          saveLabel={PRIVATE_NOTES.save}
          saving={page.saving === 'note'}
          error={noteLength(noteDraft) > PRIVATE_NOTE_LIMIT ? PRIVATE_NOTES.tooLong : page.failed ? MEDIA_ITEM.saveFailed : ''}
          // A failed save keeps the sheet and the draft.
          onSave={() => { void page.setNote(noteDraft.trim() || null).then((ok: boolean) => { if (ok) setNoteDraft(null); }); }}
          onClose={() => setNoteDraft(null)}
        />
      )}
    </View>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  block: { alignSelf: 'stretch', gap: spacing.sm },
  label: { marginBottom: spacing.sm, fontFamily: fontFamily.sansBold, fontSize: fontSize.xs, color: colors.textSecondary },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  progressRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  progressOf: { fontFamily: fontFamily.sans, fontSize: fontSize.sm, color: colors.textSecondary },
  input: {
    width: 96, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: radii.sm, borderWidth: 1,
    borderColor: colors.borderControl, backgroundColor: colors.surface, fontFamily: fontFamily.sans, fontSize: fontSize.md, color: colors.textPrimary,
  },
  inputInvalid: { borderColor: colors.danger },
  error: { marginTop: spacing.xs, fontFamily: fontFamily.sans, fontSize: fontSize.xs, color: colors.danger },
});
