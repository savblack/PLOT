/**
 * Custom artwork (Premium) on the iPhone's Stage B title page: pick a
 * different poster, backdrop or logo for a title, or a season's poster. The
 * choices, the order they are offered in and the save rules are
 * @plot/core/artwork.js; the saved choice lives in user_artwork through
 * @plot/core/useUserArtwork.js, the same rows web reads, and every iPhone
 * surface that draws the title applies it.
 *
 * System UI: a page sheet with Done, a heading per group and a row of
 * pictures to tap. A pick saves at once (as on web), so there is no Save
 * button. The title page decides who may open it (Premium only) and offers
 * the paywall to a Free viewer instead.
 */
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Image, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { loadArtworkCatalog } from '@plot/core/artwork.js';
import { ARTWORK } from '@plot/core/copy/artwork.js';
import { COMMON } from '@plot/core/copy/common.js';
import { useUserArtwork } from '@plot/core/useUserArtwork.js';
import { useTheme } from '../../contexts/ThemeContext';
import { tmdb } from '../../lib/tmdb';
import { backdropUrl, fontFamily, fontSize, logoUrl, Palette, posterUrl, radii, spacing } from '../../lib/tokens';
import Icon from '../Icon';
import PageSheet from '../PageSheet';

type ArtworkKind = 'poster' | 'backdrop' | 'logo' | 'profile';
type Section = {
  key: string;
  labelKey: string;
  subjectType: string;
  tmdbId: number;
  seasonNumber: number;
  kind: ArtworkKind;
  options: { file_path: string }[];
};

function tileUrl(kind: ArtworkKind, path?: string | null) {
  if (!path) return null;
  if (kind === 'backdrop') return backdropUrl(path, 'w300');
  if (kind === 'logo') return logoUrl(path, 'w300');
  return posterUrl(path, 'w185');
}

function sectionTitle(section: Section) {
  if (section.labelKey === 'seasonPosters') return ARTWORK.seasonPosters(section.seasonNumber);
  if (section.labelKey === 'backdrops') return ARTWORK.backdrops;
  if (section.labelKey === 'logos') return ARTWORK.logos;
  if (section.labelKey === 'photos') return ARTWORK.photos;
  return ARTWORK.posters;
}

export default function ArtworkSheetStageB({ visible, onClose, mediaType, tmdbId, seasonNumber, defaults }: {
  visible: boolean;
  onClose: () => void;
  /** 'person': a person's page, offering their photos (profiles). */
  mediaType: 'movie' | 'tv' | 'person';
  tmdbId: number;
  /** A show's current season, to offer that season's posters too. */
  seasonNumber?: number | null;
  /** The standard artwork, for the "Use the default" tile. */
  defaults: { poster?: string | null; backdrop?: string | null; profile?: string | null };
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const art = useUserArtwork();
  const [loaded, setLoaded] = useState<{ key: string; sections: Section[]; failed: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const key = `${mediaType}:${tmdbId}:${seasonNumber ?? ''}`;

  useEffect(() => {
    if (!visible) return undefined;
    let cancelled = false;
    loadArtworkCatalog(tmdb, { mediaType, tmdbId, seasonNumber: seasonNumber ?? undefined }).then(result => {
      if (!cancelled) setLoaded({ key, sections: result.sections as Section[], failed: result.failed });
    });
    return () => { cancelled = true; };
  }, [visible, key, mediaType, tmdbId, seasonNumber]);

  if (!visible) return null;
  const current = loaded?.key === key ? loaded : null;

  const choose = async (section: Section, filePath: string | null) => {
    if (busy) return;
    setBusy(true);
    const choice = { subjectType: section.subjectType, tmdbId: section.tmdbId, seasonNumber: section.seasonNumber, kind: section.kind };
    if (filePath) await art.save({ ...choice, filePath });
    else await art.clear(choice);
    setBusy(false);
  };

  return (
    <PageSheet title={ARTWORK.customize} onClose={onClose} closeLabel={COMMON.done}>
      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        {art.error ? <Text style={styles.error} accessibilityRole="alert">{art.error}</Text> : null}
        {!current ? (
          <ActivityIndicator style={styles.wait} color={colors.textSecondary} accessibilityLabel={COMMON.loading} />
        ) : current.failed ? (
          <Text style={styles.error} accessibilityRole="alert">{ARTWORK.couldNotLoad}</Text>
        ) : current.sections.map(section => {
          const saved = art.path(section.subjectType, section.tmdbId, section.kind, section.seasonNumber);
          const fallback = section.kind === 'backdrop' ? defaults.backdrop : section.kind === 'logo' ? null : section.kind === 'profile' ? defaults.profile : defaults.poster;
          const title = sectionTitle(section);
          const wide = section.kind === 'backdrop' || section.kind === 'logo';
          return (
            <View key={section.key} style={styles.group}>
              <Text style={styles.groupTitle} accessibilityRole="header">{title}</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
                <Tile
                  styles={styles}
                  colors={colors}
                  wide={wide}
                  logo={section.kind === 'logo'}
                  selected={!saved}
                  label={ARTWORK.useDefault}
                  uri={tileUrl(section.kind, fallback)}
                  disabled={busy}
                  onPress={() => { void choose(section, null); }}
                />
                {section.options.map((option, i) => (
                  <Tile
                    key={option.file_path}
                    styles={styles}
                    colors={colors}
                    wide={wide}
                    logo={section.kind === 'logo'}
                    selected={saved === option.file_path}
                    spoken={`${title} ${i + 1}`}
                    uri={tileUrl(section.kind, option.file_path)}
                    disabled={busy}
                    onPress={() => { void choose(section, option.file_path); }}
                  />
                ))}
              </ScrollView>
              {section.options.length === 0 ? <Text style={styles.note}>{ARTWORK.empty}</Text> : null}
            </View>
          );
        })}
      </ScrollView>
    </PageSheet>
  );
}

function Tile({ styles, colors, wide, logo, selected, label, spoken, uri, disabled, onPress }: {
  styles: ReturnType<typeof makeStyles>;
  colors: Palette;
  wide: boolean;
  logo: boolean;
  selected: boolean;
  label?: string;
  spoken?: string;
  uri?: string | null;
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled}
      activeOpacity={0.8}
      accessibilityRole="button"
      accessibilityState={{ selected, disabled }}
      accessibilityLabel={label ?? spoken}
      style={[styles.tile, wide && styles.tileWide]}
    >
      <View style={[styles.frame, wide && styles.frameWide, selected && styles.frameOn]}>
        {uri ? <Image source={{ uri }} style={[StyleSheet.absoluteFill, logo && styles.logo]} resizeMode={logo ? 'contain' : 'cover'} /> : null}
        {selected ? (
          <View style={styles.check} pointerEvents="none">
            <Icon name="check" size={14} color={colors.onAccentFill} strokeWidth={2.5} />
          </View>
        ) : null}
      </View>
      {label ? <Text style={styles.tileLabel} numberOfLines={1}>{label}</Text> : null}
    </TouchableOpacity>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  body: { paddingHorizontal: spacing.lg, paddingTop: spacing.md, paddingBottom: spacing.xxl },
  wait: { marginTop: spacing.xl },
  error: { fontFamily: fontFamily.sans, fontSize: fontSize.sm, lineHeight: 20, color: colors.danger, marginBottom: spacing.md },
  note: { fontFamily: fontFamily.sans, fontSize: fontSize.xs, lineHeight: 16, color: colors.textMuted, marginTop: spacing.sm },
  group: { marginBottom: spacing.xl },
  groupTitle: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.xs, letterSpacing: 0.4, textTransform: 'uppercase', color: colors.textMuted, marginBottom: spacing.sm },
  row: { gap: spacing.sm },
  tile: { width: 92, gap: 4 },
  tileWide: { width: 164 },
  frame: { width: '100%', aspectRatio: 2 / 3, borderRadius: radii.sm, overflow: 'hidden', backgroundColor: colors.surfaceSunken, borderWidth: 2, borderColor: 'transparent' },
  frameWide: { aspectRatio: 16 / 9 },
  // The picked tile: the selection ring (an approved accent use) and a tick.
  frameOn: { borderColor: colors.accent },
  logo: { margin: spacing.sm },
  check: { position: 'absolute', right: 4, bottom: 4, width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.accentFill },
  tileLabel: { fontFamily: fontFamily.sans, fontSize: fontSize.xs, color: colors.textSecondary },
});
