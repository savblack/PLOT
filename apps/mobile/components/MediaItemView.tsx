/**
 * A book's, audiobook's, game's, anime's or manga's own page. Hidden while MEDIA_CATALOG_ENABLED
 * is off (the screen sends you to Library). The RN counterpart of web's
 * MediaItemPage.jsx: loading, saving and every fact shown come from
 * @plot/core (useMediaItem, mediaItemPage, mediaLibrary).
 *
 * The cover is the same poster a movie gets (PosterArt: 2:3, cover filling the
 * frame). "One poster for every media", docs/design/shared-design-system.md.
 */
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Redirect, useRouter, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useMediaItem } from '@plot/core/useMediaItem.js';
import { reportAlsoAsOpen } from '@plot/core/mediaLibrary.js';
import { useFreePlan } from '@plot/core/useFreePlan.js';
import { canTrack, typeGroupFor } from '@plot/core/freeType.js';
import { isPremiumProfile } from '@plot/core/premium.js';
import { alsoAsFolds, alsoAsInCatalog, alsoAsLabel, alsoAsShown, itemFacts, itemNoteState, parseProgressInput, progressInput, progressText, ratingFromTen, ratingToTen } from '@plot/core/mediaItemPage.js';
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
import BackBar from './BackBar';
import Button, { TextLink } from './Button';
import Chip, { Tag } from './Chip';
import ComposeSheet from './ComposeSheet';
import EmptyState from './EmptyState';
import Waiting from './Waiting';
import { PosterArt } from './PosterCard';
import Stars from './Stars';
import { TextInput } from './TextInput';

const POSTER_W = 132;

/** An "Also as" link: a movie or show TMDB confirmed, or a book, audiobook, game, anime or manga in the catalog. */
type AlsoAsLink = { kind: 'movie' | 'tv' | 'book' | 'audiobook' | 'game' | 'anime' | 'manga'; title: string; year: number | null; id?: string; tmdbId?: number };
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
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { userId, profile } = useAppData();
  const { open } = useMediaPanel();
  const { access } = useFreePlan({ userId, isPremium: profile ? isPremiumProfile(profile) : null });
  const signedIn = Boolean(userId);
  const page = useMediaItem(itemId, { signedIn });
  // The note being written, or null while the sheet is shut. It is the row's own
  // `note`, which only its owner can read, so it is worded as the private note is.
  const [noteDraft, setNoteDraft] = useState<string | null>(null);
  const [allLinks, setAllLinks] = useState(false);

  if (!MEDIA_CATALOG_ENABLED) return <Redirect href={'/(app)/my-lists' as Href} />;

  const { item, row } = page;
  const busy = Boolean(page.saving);
  let body;
  if (page.loading) {
    body = <Waiting />;
  } else if (page.error) {
    body = <EmptyState title={MEDIA_ITEM.loadFailedTitle} action={<Button label={MEDIA_ITEM.retry} size="sm" onPress={page.reload} />} />;
  } else if (!item) {
    body = <EmptyState title={MEDIA_ITEM.notFoundTitle} body={MEDIA_ITEM.notFoundBody} />;
  } else {
    const { kindLabel, year, credits, facts, genres } = itemFacts(item);
    const ten = ratingToTen(row?.rating);
    const tracked = row && row.id && row.status !== 'planned';
    // Their free plan keeps something else: show what they saved and why it
    // cannot change. Removing it is still allowed.
    const readOnly = !canTrack(access, item.kind);
    // The note's rule (any time; read-only shows a saved note) is core's, shared with web.
    const note = itemNoteState(row, { readOnly });
    const group = typeGroupFor(item.kind) as 'screen' | 'books' | 'games' | 'anime' | null;
    body = (
      <ScrollView contentContainerStyle={{ paddingHorizontal: spacing.xl, paddingBottom: insets.bottom + TAB_BAR_CLEARANCE }} keyboardShouldPersistTaps="handled">
        <View style={styles.head}>
          <PosterArt uri={item.cover_url} width={POSTER_W}>
            {!item.cover_url && <View style={styles.blank}><Text style={styles.initial}>{String(item.title).charAt(0).toUpperCase()}</Text></View>}
          </PosterArt>
          <View style={styles.info}>
            {/* No kind chip (Savannah, 27 Dec 2026): the kind leads the line under the title, as on a movie's page. */}
            <Text style={styles.title} accessibilityRole="header">{item.title}</Text>
            <Text style={styles.meta}>{[kindLabel, year, ...credits].filter(Boolean).join(' · ')}</Text>
            {facts.length > 0 && <Text style={styles.meta}>{facts.join(' · ')}</Text>}
          </View>
        </View>

        {signedIn ? (
          <View style={styles.track}>
            {readOnly && (
              <>
                {!!row && <Text style={styles.meta}>{statusLabel(item.kind, row.status)}</Text>}
                <Text style={styles.meta}>{group ? FREE_PLAN.readOnly[group] : FREE_PLAN.readOnly.any}</Text>
              </>
            )}
            {!readOnly && <Text style={styles.label}>{row ? MEDIA_ITEM.statusHeading : MEDIA_ITEM.saveHeading}</Text>}
            {!readOnly && <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel={row ? MEDIA_ITEM.statusHeading : MEDIA_ITEM.saveHeading}>
              {MEDIA_STATUSES.map((status: string) => (
                <Chip
                  key={status}
                  size="sm"
                  accessibilityRole="radio"
                  label={statusLabel(item.kind, status)}
                  selected={row?.status === status}
                  disabled={busy}
                  onPress={() => { if (row?.status !== status) page.setStatus(status); }}
                />
              ))}
            </View>}
            {!readOnly && tracked && (
              <>
                <Progress
                  key={`${row.id}:${row.progress_value}`}
                  item={item}
                  row={row}
                  disabled={busy}
                  onSave={page.setProgress}
                />
                <Text style={styles.label}>{MEDIA_ITEM.ratingHeading}</Text>
                <Stars value={ten} disabled={busy} label={MEDIA_ITEM.ratingLabel} onPick={(picked) => page.setRating(ratingFromTen(nextRating(ten, picked)))} />
              </>
            )}
            {note.show && (
              <>
                <Text style={styles.label}>{PRIVATE_NOTES.label}</Text>
                {!!note.note && <Text style={styles.description}>{note.note}</Text>}
                {note.canEdit && (
                  <Button
                    size="sm"
                    disabled={busy}
                    label={note.note ? PRIVATE_NOTES.edit : PRIVATE_NOTES.add}
                    onPress={() => setNoteDraft(note.note)}
                    style={styles.note}
                  />
                )}
                {note.addsToLibrary && <Text style={[styles.meta, styles.noteHint]}>{MEDIA_ITEM.noteAddsToLibrary(statusLabel(item.kind, 'planned'))}</Text>}
              </>
            )}
            {page.failed && noteDraft == null && <Text style={styles.error} accessibilityRole="alert">{MEDIA_ITEM.saveFailed}</Text>}
            {!!row?.id && (
              <TextLink
                quiet
                disabled={busy}
                label={page.saving === 'remove' ? MEDIA_ITEM.removing : MEDIA_ITEM.remove}
                onPress={page.remove}
                style={styles.remove}
              />
            )}
          </View>
        ) : (
          <Text style={[styles.meta, styles.track]}>{MEDIA_ITEM.signedOut}</Text>
        )}

        <View style={styles.section}>
          <Text style={styles.heading} accessibilityRole="header">{MEDIA_ITEM.aboutHeading}</Text>
          {item.description
            ? <Text style={styles.description}>{item.description}</Text>
            : <Text style={styles.meta}>{page.detailsPending ? MEDIA_ITEM.detailsPending : MEDIA_ITEM.noDescription}</Text>}
          {genres.length > 0 && (
            <View style={styles.chips}>
              {genres.map((genre: string) => <Tag key={genre} label={genre} tone="genre" />)}
            </View>
          )}
        </View>

        {page.links.length > 0 && (
          <View style={styles.section}>
            <View style={styles.headingRow}>
              <Text style={styles.heading} accessibilityRole="header">{MEDIA_ITEM.alsoAsHeading}</Text>
              {/* A much-filmed book has a dozen links: the first few, then "See all" (alsoAsShown in core). */}
              {alsoAsFolds(page.links) ? (
                <TextLink quiet label={allLinks ? MEDIA_ITEM.alsoAsShowLess : MEDIA_ITEM.alsoAsSeeAll} onPress={() => setAllLinks(v => !v)} />
              ) : null}
            </View>
            {(alsoAsShown(page.links, allLinks) as AlsoAsLink[]).map((link) => (
              <Pressable
                key={`${link.kind}:${link.id ?? link.tmdbId}`}
                style={styles.link}
                accessibilityRole="button"
                onPress={() => {
                  reportAlsoAsOpen(item.kind, link);
                  if (inCatalog(link)) router.push({ pathname: '/(app)/media/[id]', params: { id: link.id } } as unknown as Href);
                  else if (link.tmdbId != null && (link.kind === 'movie' || link.kind === 'tv')) open(link.tmdbId, link.kind);
                }}
              >
                <Text style={styles.linkTitle}>{link.title}</Text>
                <Text style={styles.meta}>{alsoAsLabel(link)}</Text>
              </Pressable>
            ))}
          </View>
        )}
      </ScrollView>
    );
  }

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      {/* Always to Library's Books, games and anime view, as web's link does. Going
          back through the tab history lands on Home whenever this page was
          opened from a link, and the button says where it goes. */}
      <BackBar label={MEDIA_ITEM.back} onBack={() => router.navigate(`/(app)/my-lists?${LIBRARY_TAB_PARAM}=media` as Href)} />
      {body}
      {noteDraft != null && !!item && (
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
  head: { flexDirection: 'row', gap: spacing.lg, alignItems: 'flex-start' },
  info: { flex: 1, minWidth: 0 },
  blank: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center' },
  initial: { fontFamily: fontFamily.display, fontSize: fontSize.hero, color: colors.textMuted },
  title: { marginTop: spacing.sm, marginBottom: spacing.xs, fontFamily: fontFamily.display, fontSize: fontSize.xxl, lineHeight: 30, color: colors.textPrimary },
  meta: { fontFamily: fontFamily.sans, fontSize: fontSize.sm, lineHeight: 19, color: colors.textSecondary },
  track: { marginTop: spacing.xl },
  label: { marginTop: spacing.lg, marginBottom: spacing.sm, fontFamily: fontFamily.sansBold, fontSize: fontSize.xs, color: colors.textSecondary },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  progressRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  progressOf: { fontFamily: fontFamily.sans, fontSize: fontSize.sm, color: colors.textSecondary },
  input: {
    width: 96, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: radii.sm, borderWidth: 1,
    borderColor: colors.borderControl, backgroundColor: colors.surface, fontFamily: fontFamily.sans, fontSize: fontSize.md, color: colors.textPrimary,
  },
  inputInvalid: { borderColor: colors.danger },
  error: { marginTop: spacing.xs, fontFamily: fontFamily.sans, fontSize: fontSize.xs, color: colors.danger },
  remove: { marginTop: spacing.md, alignSelf: 'flex-start' },
  note: { marginTop: spacing.sm, alignSelf: 'flex-start' },
  noteHint: { marginTop: spacing.sm },
  section: { marginTop: spacing.xxl, paddingTop: spacing.lg, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, gap: spacing.sm },
  heading: { fontFamily: fontFamily.displaySemi, fontSize: fontSize.lg, color: colors.textPrimary },
  headingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
  description: { fontFamily: fontFamily.sans, fontSize: fontSize.md, lineHeight: 22, color: colors.textPrimary },
  link: { paddingVertical: spacing.md, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  linkTitle: { fontFamily: fontFamily.sansBold, fontSize: fontSize.md, color: colors.textPrimary },
});
