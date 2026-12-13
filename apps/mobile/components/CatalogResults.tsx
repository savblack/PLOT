/**
 * Books, audiobooks and games under search's title results. Hidden while
 * MEDIA_CATALOG_ENABLED is off, signed out, or there is nothing to show. The
 * RN counterpart of web's CatalogResults.jsx: fetching, saving and each row's
 * words come from @plot/core (useCatalogSearch, useCatalogSaves,
 * catalogResultCard), so the two apps list the same results.
 *
 * A row opens the item's own page (app/(app)/media/[id].tsx). Its button
 * saves it as "Want to read", and is left out for a media the person's free
 * plan keeps read-only.
 */
import { useMemo } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { useCatalogSearch, useCatalogSaves } from '@plot/core/useCatalogSearch.js';
import { catalogResultCard } from '@plot/core/mediaShelves.js';
import { useFreePlan } from '@plot/core/useFreePlan.js';
import { canTrack } from '@plot/core/freeType.js';
import { isPremiumProfile } from '@plot/core/premium.js';
import { CATALOG_SEARCH } from '@plot/core/copy/searchPalette.js';
import { useAppData } from '../contexts/AppDataContext';
import { useTheme } from '../contexts/ThemeContext';
import { Palette, fontFamily, fontSize, spacing } from '../lib/tokens';
import Button from './Button';

export default function CatalogResults({ term, onOpen }: {
  /** Already trimmed and scope-stripped (useUnifiedSearch's `term`). */
  term: string;
  /** A result was opened: search remembers the query. */
  onOpen?: () => void;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const router = useRouter();
  const { userId, profile } = useAppData();
  const { results, failed, active } = useCatalogSearch(term, { signedIn: Boolean(userId) });
  const { saveState, save } = useCatalogSaves();
  const { access } = useFreePlan({ userId, isPremium: profile ? isPremiumProfile(profile) : null });

  if (!active || (!results.length && !failed.length)) return null;

  return (
    <View style={styles.wrap}>
      <Text style={styles.heading} accessibilityRole="header">{CATALOG_SEARCH.heading}</Text>
      {failed.length > 0 && <Text style={styles.note}>{CATALOG_SEARCH.searchFailed}</Text>}
      {results.map((item) => {
        const card = catalogResultCard(item);
        if (!card) return null;
        const state = saveState[card.id];
        return (
          <View key={card.id} style={styles.row}>
            <Pressable
              style={({ pressed }) => [styles.open, pressed && styles.openPressed]}
              accessibilityRole="button"
              accessibilityLabel={[card.title, card.meta].filter(Boolean).join(', ')}
              onPress={() => {
                onOpen?.();
                router.push({ pathname: '/(app)/media/[id]', params: { id: card.id } } as unknown as Href);
              }}
            >
              <View style={styles.thumb}>
                {card.coverUrl
                  ? <Image source={{ uri: card.coverUrl }} style={StyleSheet.absoluteFill} resizeMode="cover" />
                  : <Text style={styles.initial}>{card.title.charAt(0).toUpperCase()}</Text>}
              </View>
              <View style={styles.info}>
                <Text style={styles.title} numberOfLines={1}>{card.title}</Text>
                {!!card.meta && <Text style={styles.meta} numberOfLines={1}>{card.meta}</Text>}
                {state === 'failed' && <Text style={styles.error} accessibilityRole="alert">{CATALOG_SEARCH.saveFailed}</Text>}
              </View>
            </Pressable>
            {canTrack(access, card.kind) && (
              <Button
                variant="secondary"
                size="sm"
                label={state === 'saved' ? CATALOG_SEARCH.saved : state === 'saving' ? CATALOG_SEARCH.saving : card.saveLabel}
                disabled={state === 'saving' || state === 'saved'}
                onPress={() => { void save(item); }}
              />
            )}
          </View>
        );
      })}
    </View>
  );
}

// The row matches a title result in app/(app)/search.tsx (thumb, two lines),
// so the two lists read as one.
const makeStyles = (colors: Palette) => StyleSheet.create({
  wrap: { marginTop: spacing.sm, paddingTop: spacing.sm, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  heading: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.xs, color: colors.textSecondary, marginHorizontal: spacing.md, marginTop: spacing.sm, marginBottom: spacing.xs },
  note: { fontFamily: fontFamily.sans, fontSize: fontSize.xs, color: colors.textSecondary, marginHorizontal: spacing.md, marginBottom: spacing.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingRight: spacing.md },
  open: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm, paddingLeft: spacing.md, borderRadius: 12 },
  openPressed: { backgroundColor: colors.surfaceSunken },
  thumb: { width: 30, height: 45, borderRadius: 5, overflow: 'hidden', backgroundColor: colors.surfaceSunken, alignItems: 'center', justifyContent: 'center' },
  initial: { fontFamily: fontFamily.display, fontSize: fontSize.md, color: colors.textMuted },
  info: { flex: 1, minWidth: 0 },
  title: { fontFamily: fontFamily.sansMedium, fontSize: 14, color: colors.textPrimary },
  meta: { marginTop: 2, fontFamily: fontFamily.sans, fontSize: 12, color: colors.textSecondary },
  error: { fontFamily: fontFamily.sans, fontSize: fontSize.xs, color: colors.danger, marginTop: 2 },
});
