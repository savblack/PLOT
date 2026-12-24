import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Dimensions, Image, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { PosterCaption, posterColumnWidth } from '../../../components/PosterCard';
import { Redirect, useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { CUSTOM_LOOKS_ENABLED, TALENT_PAGES_ENABLED } from '@plot/core/features.js';
import { isPremiumProfile } from '@plot/core/premium.js';
import { ARTWORK } from '@plot/core/copy/artwork.js';
import { COMMON } from '@plot/core/copy/common.js';
import { TITLE_STAGE_B } from '@plot/core/copy/titleStageB.js';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { IconChevronLeft } from '../../../components/icons';
import Loader from '../../../components/Loader';
import { TextLink } from '../../../components/Button';
import { tmdb } from '../../../lib/tmdb';
import { posterUrl, profileUrl, fontFamily, fontSize, spacing, radii } from '../../../lib/tokens';
import { displayPosterPath } from '@plot/core/artwork.js';
import { useUserArtwork } from '@plot/core/useUserArtwork.js';
import ArtworkSheetStageB from '../../../components/stageB/ArtworkSheetStageB';
import UpgradeSheet from '../../../components/UpgradeSheet';
import Icon from '../../../components/Icon';
import { chooseAction } from '../../../lib/actionSheet';
import { PREMIUM_SETTINGS_PATH } from '../../../lib/premium';
import { useAppData } from '../../../contexts/AppDataContext';
import { useTheme } from '../../../contexts/ThemeContext';
import { useMediaPanel } from '../../../contexts/MediaPanelContext';
import { TAB_BAR_CLEARANCE } from '../../../lib/tabBar';
import { PEOPLE as P } from '@plot/core/copy/people.js';
import { MEDIA_PANEL } from '@plot/core/copy/mediaPanel.js';
import { comingUpFromCredits } from '@plot/core/peopleFeed.js';
import {
  creditTitle,
  mediaType,
  creditMeta,
  shortBiography,
  dedupedScreenCredits,
  personWorkCredits,
} from '@plot/core/talentCredits.js';
import { localDateStr, shortDayMonth } from '@plot/core/date.js';
import { FollowPill, PeopleChip } from '../../../components/people/FollowControls';
import { useFollowPerson, type FollowTarget } from '../../../components/people/useFollowPerson';

const SCREEN_W = Dimensions.get('window').width;
const CARD_W = posterColumnWidth(SCREEN_W);

interface Credit {
  id?: number;
  title?: string;
  name?: string;
  media_type?: string;
  release_date?: string;
  first_air_date?: string;
  poster_path?: string | null;
  character?: string;
  job?: string;
  roles?: { character?: string }[];
  popularity?: number;
}

interface PersonDetails extends FollowTarget {
  biography?: string;
  birthday?: string | null;
}

/** Follow as a compact capsule in the navigation bar, beside •••. */
function PersonFollow({ follow, person }: { follow: ReturnType<typeof useFollowPerson>; person: PersonDetails }) {
  if (!follow.signedIn || !person?.id || !person?.name) return null;
  // Wrapped so the nav bar centres it: Button hugs with alignSelf 'flex-start', which sat it 4pt above •••.
  return (
    <View>
      <FollowPill following={follow.isFollowing(person.id)} busy={follow.busyId === person.id} name={person.name} onPress={() => { void follow.toggle(person); }} />
    </View>
  );
}

function CreditCard({ title, image, role, meta, onPress }: {
  title: string;
  image: string | null;
  role?: string | null;
  meta: ReactNode;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  return (
    <TouchableOpacity style={{ width: CARD_W }} onPress={onPress} accessibilityRole="button" accessibilityLabel={title}>
      <View style={{ width: CARD_W, aspectRatio: 2 / 3, borderRadius: radii.md, overflow: 'hidden', backgroundColor: colors.surfaceSunken }}>
        {image ? <Image source={{ uri: image }} style={{ width: '100%', height: '100%' }} resizeMode="cover" /> : (
          <View style={{ flex: 1, padding: spacing.xs, justifyContent: 'flex-end' }}>
            <Text style={{ fontFamily: fontFamily.sans, fontSize: 10, color: colors.textMuted }} numberOfLines={4}>{title}</Text>
          </View>
        )}
      </View>
      <PosterCaption title={title} meta={[role, typeof meta === 'string' ? meta : null].filter(Boolean).join(' · ') || null} metaLines={2} />
      {typeof meta !== 'string' && <View style={{ marginTop: 2 }}>{meta}</View>}
    </TouchableOpacity>
  );
}

export default function PersonScreen() {
  const { personId } = useLocalSearchParams<{ personId: string }>();
  const raw = Array.isArray(personId) ? personId[0] : personId;
  // Hidden while TALENT_PAGES_ENABLED is off (@plot/core/features.js): a link here goes Home.
  if (!TALENT_PAGES_ENABLED) return <Redirect href="/(app)" />;
  return <PersonBody key={raw ?? ''} personId={raw ?? ''} />;
}

function PersonBody({ personId }: { personId: string }) {
  const id = Number(personId);
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const { open } = useMediaPanel();
  const [person, setPerson] = useState<PersonDetails | null>(null);
  const [credits, setCredits] = useState<{ cast?: Credit[]; crew?: Credit[] } | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!Number.isFinite(id)) return;
    let cancelled = false;
    Promise.all([tmdb.getPersonDetails(id), tmdb.getPersonCredits(id)]).then(([details, work]) => {
      if (cancelled) return;
      if (!details || !work) { setError(true); return; }
      setPerson(details);
      setCredits(work);
    }).catch(() => { if (!cancelled) setError(true); });
    return () => { cancelled = true; };
  }, [id]);

  // A director's page is their films and series (core personWorkCredits).
  const work = useMemo(() => personWorkCredits(credits, person?.known_for_department), [credits, person]);
  const actingCredits = useMemo(() => dedupedScreenCredits(work), [work]);
  const comingUp = useMemo(() => comingUpFromCredits(work, localDateStr()), [work]);
  const art = useUserArtwork();
  const follow = useFollowPerson();
  const { profile } = useAppData();
  const [artworkOpen, setArtworkOpen] = useState(false);
  const [artworkUpgrade, setArtworkUpgrade] = useState(false);
  // •••: the system action sheet, as on a title page. Customize artwork is
  // Premium; a Free viewer gets the upgrade sheet.
  const openMore = async () => {
    const picked = await chooseAction({ options: [{ label: ARTWORK.customize }] });
    if (picked !== 0) return;
    if (isPremiumProfile(profile)) setArtworkOpen(true); else setArtworkUpgrade(true);
  };

  if (!Number.isFinite(id) || error) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg, paddingTop: insets.top, paddingHorizontal: spacing.xl, justifyContent: 'center' }}>
        <Text style={{ fontFamily: fontFamily.display, fontSize: fontSize.xl, color: colors.textPrimary }}>Couldn’t load talent</Text>
        <Text style={{ marginTop: spacing.sm, fontFamily: fontFamily.sans, fontSize: fontSize.sm, color: colors.textSecondary }}>Check your connection and try again.</Text>
        <TextLink tone="accent" label="Go back" onPress={() => router.back()} style={{ marginTop: spacing.lg, alignSelf: 'flex-start' }} />
      </View>
    );
  }

  if (!person) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        <Loader />
      </View>
    );
  }

  const image = profileUrl(art.path('person', person.id, 'profile') || person.profile_path, 'h632');
  const knownFor = person.known_for_department || MEDIA_PANEL.talentFallback;
  const biography = shortBiography(person.biography);
  // birthday is YYYY-MM-DD. new Date() reads that as UTC midnight, the day
  // before anywhere west of UTC, so build the local date from its digits.
  const [bornY, bornM, bornD] = String(person.birthday ?? '').slice(0, 10).split('-').map(Number);
  const born = bornY && bornM && bornD
    ? new Date(bornY, bornM - 1, bornD).toLocaleDateString('en', { month: 'long', day: 'numeric', year: 'numeric' })
    : '';

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.bg }}
      contentContainerStyle={{ paddingTop: insets.top, paddingBottom: insets.bottom + TAB_BAR_CLEARANCE }}
    >
      {/* Navigation bar: back on the left; Follow and ••• (Customize artwork) on the right. */}
      <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 44, paddingLeft: spacing.md, paddingRight: spacing.xl, marginVertical: spacing.xs, gap: spacing.sm }}>
        <TouchableOpacity
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/(app)' as Href))}
          accessibilityRole="button"
          accessibilityLabel={COMMON.back}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          style={{ width: 36, height: 36, alignItems: 'center', justifyContent: 'center' }}
        >
          <IconChevronLeft size={24} color={colors.textPrimary} />
        </TouchableOpacity>
        <View style={{ flex: 1 }} />
        <PersonFollow follow={follow} person={person} />
        {CUSTOM_LOOKS_ENABLED ? (
          <TouchableOpacity
            onPress={() => { void openMore(); }}
            accessibilityRole="button"
            accessibilityLabel={TITLE_STAGE_B.more}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            style={{ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.borderStrong, backgroundColor: colors.surfaceRaised }}
          >
            <Icon name="more" size={18} color={colors.textPrimary} strokeWidth={2.4} />
          </TouchableOpacity>
        ) : null}
      </View>
      {follow.failed ? <Text style={{ paddingHorizontal: spacing.xl, marginBottom: spacing.sm, fontFamily: fontFamily.sans, fontSize: fontSize.sm, color: colors.textSecondary }} accessibilityRole="alert">{P.error}</Text> : null}
      <View style={{ flexDirection: 'row', gap: spacing.lg, paddingHorizontal: spacing.xl }}>
        <View style={{ width: 100, height: 150, borderRadius: radii.md, overflow: 'hidden', backgroundColor: colors.surfaceSunken }}>
          {image
            ? <Image source={{ uri: image }} style={{ width: '100%', height: '100%' }} resizeMode="cover" accessibilityLabel={person.name} />
            : <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><Text style={{ fontFamily: fontFamily.display, fontSize: fontSize.xxl, color: colors.textMuted }}>{person.name?.charAt(0)}</Text></View>}
        </View>
        <View style={{ flex: 1, justifyContent: 'center' }}>
          <Text style={{ fontFamily: fontFamily.sansBold, fontSize: 10, letterSpacing: 0.8, textTransform: 'uppercase', color: colors.textMuted }}>{knownFor}</Text>
          <Text style={{ marginTop: spacing.xs, fontFamily: fontFamily.display, fontSize: 28, lineHeight: 32, letterSpacing: -0.5, color: colors.textPrimary }} accessibilityRole="header">{person.name}</Text>
          {!!born && <Text style={{ marginTop: spacing.xs, fontFamily: fontFamily.sans, fontSize: fontSize.sm, color: colors.textSecondary }}>Born {born}</Text>}
        </View>
      </View>
      {!!biography && (
        <Text style={{ marginTop: spacing.lg, paddingHorizontal: spacing.xl, fontFamily: fontFamily.sans, fontSize: fontSize.sm, lineHeight: 20, color: colors.textSecondary }}>{biography}</Text>
      )}
      {comingUp.length > 0 && (
        <View style={{ marginTop: spacing.xl }}>
          <View style={{ paddingHorizontal: spacing.xl, marginBottom: spacing.sm }}>
            <Text style={{ fontFamily: fontFamily.sansBold, fontSize: fontSize.sm, letterSpacing: 0.5, textTransform: 'uppercase', color: colors.textPrimary }}>{P.person.comingUp}</Text>
            <Text style={{ marginTop: 2, fontFamily: fontFamily.sans, fontSize: fontSize.sm, color: colors.textSecondary }}>{P.person.comingUpNote}</Text>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: spacing.xl, gap: spacing.md }}>
            {comingUp.map(item => (
              <CreditCard
                key={`${item.mediaType}-${item.tmdbId}`}
                title={item.title}
                image={posterUrl(displayPosterPath(art.apply(item)), 'w185')}
                role={item.role}
                meta={item.today ? <PeopleChip label={P.chips.outToday} tone="today" /> : shortDayMonth(item.date)}
                onPress={() => open(item.tmdbId, item.mediaType)}
              />
            ))}
          </ScrollView>
        </View>
      )}
      <View style={{ marginTop: spacing.xl, paddingHorizontal: spacing.xl }}>
        {actingCredits.length > 0 && (
          <Text style={{ fontFamily: fontFamily.sansBold, fontSize: fontSize.sm, letterSpacing: 0.5, textTransform: 'uppercase', color: colors.textPrimary, marginBottom: spacing.md }}>{P.person.allCredits}</Text>
        )}
        {actingCredits.length > 0 ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md }}>
            {actingCredits.map((credit: Credit) => {
              const type = mediaType(credit);
              const title = creditTitle(credit);
              const role = credit.character || credit.roles?.[0]?.character || (credit.job === 'Director' ? P.director : credit.job === 'Creator' ? P.creator : undefined);
              return (
                <CreditCard
                  key={`${type}-${credit.id}`}
                  title={title}
                  image={posterUrl(displayPosterPath(art.apply({ ...credit, media_type: type })), 'w185')}
                  role={role}
                  meta={creditMeta(credit, type)}
                  onPress={() => credit.id && open(credit.id, type)}
                />
              );
            })}
          </View>
        ) : (
          <Text style={{ fontFamily: fontFamily.sans, fontSize: fontSize.sm, color: colors.textMuted }}>No screen credits available.</Text>
        )}
      </View>
      {follow.sheet}
      {CUSTOM_LOOKS_ENABLED ? (
        <ArtworkSheetStageB
          visible={artworkOpen}
          onClose={() => setArtworkOpen(false)}
          mediaType="person"
          tmdbId={person.id}
          defaults={{ profile: person.profile_path ?? null }}
        />
      ) : null}
      <UpgradeSheet visible={artworkUpgrade} reason="artwork" onClose={() => setArtworkUpgrade(false)} onCompare={() => { setArtworkUpgrade(false); router.push(PREMIUM_SETTINGS_PATH as Href); }} />
    </ScrollView>
  );
}
