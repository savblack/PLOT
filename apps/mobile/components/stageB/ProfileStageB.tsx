/**
 * Your own profile (Figma "Mobile / Profile"; Stage B). The iPhone
 * counterpart of web's components/stageB/ProfileStageB.jsx and
 * ProfileStageBView.jsx. PublicProfileStageB.tsx is the screen at
 * /u/:username; it loads the profile once and hands it here when the person
 * looking is its owner.
 *
 * Nothing is read or saved in a new way. The profile comes from
 * usePublicProfile, the counts from useFollows, the share cards from
 * useShareCards, Edit profile is the current EditProfileModal and the people
 * lists are the two the current profile opens. Which shelves show, their
 * order, the tiles and the dates are @plot/core/profileStageB.js and the
 * wording is PROFILE_STAGE_B, so the two apps arrange and say the same things.
 *
 * The top of the page (ProfileTop), the shelves (ProfileShelves), the people
 * sheet and useProfilePage are also what a visitor's page draws, so
 * PublicProfileStageB.tsx imports them from here.
 *
 * Where it departs from web, because this is a phone: a cover has no save
 * button and only a Top 5 cover carries a label (web's own phone layout hides
 * both), a link opens in the browser, and "See all" opens the current
 * profile-section screen.
 */
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Image, Linking, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useFocusEffect, useRouter, type Href } from 'expo-router';
import Svg, { Path } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  profileInitial, profileJoinedYear, profileShelves, profileStats, profileWatchedDate,
  type ProfileCard, type ProfileListCard, type ProfileShelf, type ProfileStat,
} from '@plot/core/profileStageB.js';
import { SOCIAL_LINKS } from '@plot/core/profileFields.js';
import { INSIGHTS_ENABLED, PUBLIC_PROFILES_ENABLED } from '@plot/core/features.js';
import { insightsTypeKey } from '@plot/core/insightsStageB.js';
import { CARD_IDS } from '@plot/core/shareCards.js';
import { useShareCards } from '@plot/core/useShareCards.js';
import { PROFILE_STAGE_B } from '@plot/core/copy/profileStageB.js';
import { supabase } from '../../lib/supabase';
import { readStorage } from '../../lib/storage';
import { favoriteWords } from '../../lib/spelling';
import { TAB_BAR_CLEARANCE } from '../../lib/tabBar';
import { posterUrl, Palette, fontFamily, fontSize, palettes, radii, spacing } from '../../lib/tokens';
import { useTheme } from '../../contexts/ThemeContext';
import { useAppData } from '../../contexts/AppDataContext';
import { useMediaPanel } from '../../contexts/MediaPanelContext';
import type { PublicProfile, PublicProfileState } from '../../hooks/usePublicProfile';
import type { FollowsState } from '../../hooks/useFollows';
import { SupporterBadge } from '../Avatar';
import BottomSheet from '../BottomSheet';
import EditProfileModal from '../EditProfileModal';
import Icon from '../Icon';
import { IconChevronLeft } from '../icons';
import Loader from '../Loader';
import { UserList, type SocialUser } from '../UserList';
import type { ShareCardModel } from '../share/ShareCardView';
import ShareCardStageB from './ShareCardStageB';

const P = PROFILE_STAGE_B;
const KIND_NAMES: Record<ProfileCard['kind'], string> = P.kindNames;
const STAT_LABELS: Record<ProfileStat['id'], string> = P.stats;
// The ink colour behind a label on artwork, in both themes.
const ON_ART = palettes.light.imageChip;
const HIT = { top: 6, bottom: 6, left: 6, right: 6 };
const CARD_W = 120;
const LIST_W = 220;

type Styles = ReturnType<typeof makeStyles>;
export type PeopleKind = 'followers' | 'following';
export type SeeAllSection = 'favourites' | 'lists' | 'history';
type SocialLink = { key: string; label: string; url: (value: string) => string };
export type ProfileLink = { key: string; label: string; href: string };

/**
 * What both profile pages draw from one loaded profile: the name, the links,
 * the shelves, and what a tap on a cover does. The counterpart of web's
 * useProfilePageStageB.js.
 */
export function useProfilePage({ profile, data, locked = false }: { profile: PublicProfile | null; data: PublicProfileState; locked?: boolean }) {
  const router = useRouter();
  const { open: openPanel } = useMediaPanel();
  const { profile: viewerProfile } = useAppData();
  const { topMovies, topTv, favourites, recent, watching, wantToWatch, customLists } = data;
  const sections = profile?.profile_sections;
  const { shelves } = useMemo(
    () => profileShelves({ locked, sections, topMovies, topTv, favourites, recent, watching, wantToWatch, customLists }),
    [locked, sections, topMovies, topTv, favourites, recent, watching, wantToWatch, customLists],
  );
  const username = profile?.username || '';
  const links: ProfileLink[] = (SOCIAL_LINKS as SocialLink[])
    .filter(link => profile?.links?.[link.key])
    .map(link => ({ key: link.key, label: link.label, href: link.url(profile?.links?.[link.key] || '') }));
  return {
    name: profile ? (profile.display_name || profile.username) : '',
    username,
    avatarUrl: profile?.avatar_url || null,
    isPremium: !!profile?.is_premium,
    isSupporter: !!profile?.is_supporter,
    bio: profile?.bio || null,
    links,
    shelves,
    // The viewer's own spelling, not the profile owner's.
    favoritesLabel: favoriteWords(viewerProfile?.region).plural as string,
    onBack: () => { if (router.canGoBack()) router.back(); else router.replace('/(app)' as Href); },
    onOpen: (card: ProfileCard) => openPanel(card.tmdbId, card.mediaType),
    // The three pages behind "See all" are the current ones (app/(app)/profile-section.tsx).
    onSeeAll: (section: SeeAllSection) => router.push({ pathname: '/(app)/profile-section', params: { username, section } } as Href),
  };
}

/** A round 44 point button in the top row: back, or Settings. */
export function TopIconButton({ label, onPress, children }: { label: string; onPress: () => void; children: ReactNode }) {
  return (
    <TouchableOpacity style={topStyles.iconButton} onPress={onPress} accessibilityRole="button" accessibilityLabel={label}>
      {children}
    </TouchableOpacity>
  );
}

/** The small pill beside the name: Edit profile, Share, Follow. Sized to its label, with a 44 point touch area. */
export function PillButton({ label, onPress, icon, primary = false, disabled = false, selected, styles }: {
  label: string; onPress: () => void; icon?: ReactNode; primary?: boolean; disabled?: boolean; selected?: boolean; styles: Styles;
}) {
  return (
    <TouchableOpacity
      style={[styles.pill, primary && styles.pillPrimary, disabled && styles.pillOff]}
      activeOpacity={0.75}
      onPress={onPress}
      disabled={disabled}
      hitSlop={HIT}
      accessibilityRole="button"
      accessibilityState={{ disabled, selected }}
    >
      {icon}
      <Text style={[styles.pillText, primary && styles.pillTextPrimary]} numberOfLines={1}>{label}</Text>
    </TouchableOpacity>
  );
}

/**
 * The top of a profile: who it is, the tiles, and the buttons the page passes
 * in. A visitor's buttons sit above the tiles and the owner's below, as the
 * two frames draw them.
 */
export function ProfileTop({
  name, username, avatarUrl = null, isPremium = false, isSupporter = false, detail = null, onDetail, bio = null, links = [],
  stats, onOpenPeople, actions = null, corner = null, visitor = false, onBack, styles, colors,
}: {
  name: string;
  username: string;
  avatarUrl?: string | null;
  isPremium?: boolean;
  isSupporter?: boolean;
  /** What follows the handle: "Joined 2024", or the follower count. */
  detail?: string | null;
  /** Makes `detail` a button (the follower count opens the people list). */
  onDetail?: () => void;
  bio?: string | null;
  links?: ProfileLink[];
  stats: ProfileStat[];
  onOpenPeople: (kind: PeopleKind) => void;
  actions?: ReactNode;
  /** The top right control: Settings, or the report menu. */
  corner?: ReactNode;
  visitor?: boolean;
  /** Left out on your own page: it is a tab, so there is nothing to go back to. */
  onBack?: () => void;
  styles: Styles;
  colors: Palette;
}) {
  const buttons = actions ? <View style={styles.actions}>{actions}</View> : null;
  return (
    <>
      <View style={styles.bar}>
        {onBack ? <TopIconButton label={P.back} onPress={onBack}><IconChevronLeft size={22} color={colors.textPrimary} /></TopIconButton> : <View style={topStyles.iconButton} />}
        {corner}
      </View>
      <View style={styles.id}>
        <View style={styles.avatar}>
          {avatarUrl
            ? <Image source={{ uri: avatarUrl }} style={StyleSheet.absoluteFill} resizeMode="cover" />
            : <Text style={styles.avatarInitial}>{profileInitial(name)}</Text>}
        </View>
        <View style={styles.idText}>
          <View style={styles.nameLine}>
            <Text style={styles.name} numberOfLines={2} accessibilityRole="header">{name}</Text>
            {isPremium ? (
              <View accessible accessibilityRole="image" accessibilityLabel={P.premium}>
                <Icon name="spark" size={16} color={colors.accentSecondary} filled />
              </View>
            ) : null}
            {isSupporter ? <SupporterBadge size={16} colors={colors} /> : null}
          </View>
          <View style={styles.handleLine}>
            <Text style={styles.handle} numberOfLines={1}>{detail ? `${P.handle(username)} · ` : P.handle(username)}</Text>
            {detail && onDetail ? (
              <TouchableOpacity onPress={onDetail} hitSlop={{ top: 11, bottom: 11 }} accessibilityRole="button">
                <Text style={styles.handle} numberOfLines={1}>{detail}</Text>
              </TouchableOpacity>
            ) : detail ? <Text style={styles.handle} numberOfLines={1}>{detail}</Text> : null}
          </View>
        </View>
      </View>
      {visitor ? buttons : null}
      {bio || links.length > 0 ? (
        <View style={styles.about}>
          {bio ? <Text style={styles.bio}>{bio}</Text> : null}
          {links.length > 0 ? (
            <View style={styles.links} accessibilityLabel={P.links}>
              {links.map(link => (
                <TouchableOpacity key={link.key} onPress={() => { void Linking.openURL(link.href); }} hitSlop={HIT} accessibilityRole="link" accessibilityLabel={link.label}>
                  <Text style={styles.linkChip} numberOfLines={1}>{link.label}</Text>
                </TouchableOpacity>
              ))}
            </View>
          ) : null}
        </View>
      ) : null}
      {stats.length > 0 ? (
        <View style={styles.stats}>
          {stats.map(tile => {
            const label = STAT_LABELS[tile.id];
            const inner = (
              <>
                <Text style={styles.statNum} numberOfLines={1}>{tile.value}</Text>
                <Text style={styles.statLabel} numberOfLines={1}>{label}</Text>
              </>
            );
            const opens = tile.opens;
            return opens ? (
              <TouchableOpacity key={tile.id} style={styles.stat} activeOpacity={0.75} onPress={() => onOpenPeople(opens)} accessibilityRole="button" accessibilityLabel={P.openPeople(label, tile.value)}>
                {inner}
              </TouchableOpacity>
            ) : <View key={tile.id} style={styles.stat} accessible>{inner}</View>;
          })}
        </View>
      ) : null}
      {visitor ? null : buttons}
    </>
  );
}

function MediaCard({ card, shelfId, onOpen, styles }: { card: ProfileCard; shelfId: ProfileShelf['id']; onOpen: (card: ProfileCard) => void; styles: Styles }) {
  const img = posterUrl(card.posterPath, 'w342');
  const kind = KIND_NAMES[card.kind];
  const meta = shelfId === 'recent' ? P.watchedOn(profileWatchedDate(card.watchedAt)) : kind;
  return (
    <TouchableOpacity style={styles.card} activeOpacity={0.85} onPress={() => onOpen(card)} accessibilityRole="button" accessibilityLabel={P.open(card.title)}>
      <View style={styles.cover}>
        {/* A real poster carries its own title; only a bare cover prints one. */}
        {img
          ? <Image source={{ uri: img }} style={StyleSheet.absoluteFill} resizeMode="cover" />
          : <Text style={styles.coverTitle} numberOfLines={4}>{card.title}</Text>}
        {card.rank ? (
          <View style={[styles.tag, !img && styles.tagBare]}>
            <Text style={[styles.tagText, !img && styles.tagTextBare]} numberOfLines={1}>{P.rank(card.rank)}</Text>
          </View>
        ) : null}
      </View>
      <Text style={styles.cardTitle} numberOfLines={2}>{card.title}</Text>
      <Text style={styles.cardMeta} numberOfLines={1}>{meta}</Text>
    </TouchableOpacity>
  );
}

function ListCard({ list, open, onToggle, styles }: { list: ProfileListCard; open: boolean; onToggle: (id: string) => void; styles: Styles }) {
  return (
    <TouchableOpacity style={styles.listCard} activeOpacity={0.8} onPress={() => onToggle(list.id)} accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={P.openList(list.name)}>
      <View style={styles.listCovers}>
        {[0, 1, 2].map(i => {
          const img = posterUrl(list.covers[i], 'w185');
          return (
            <View key={i} style={styles.listCover}>
              {img ? <Image source={{ uri: img }} style={StyleSheet.absoluteFill} resizeMode="cover" /> : null}
            </View>
          );
        })}
      </View>
      <Text style={styles.cardTitle} numberOfLines={1}>{list.name}</Text>
      <Text style={styles.cardMeta} numberOfLines={1}>{P.listCount(list.count)}</Text>
    </TouchableOpacity>
  );
}

/** The shelves of a profile, in the order @plot/core/profileStageB.js gives them. */
export function ProfileShelves({ shelves, favoritesLabel, onOpen, onSeeAll, styles, colors }: {
  shelves: ProfileShelf[];
  favoritesLabel: string;
  onOpen: (card: ProfileCard) => void;
  onSeeAll: (section: SeeAllSection) => void;
  styles: Styles;
  colors: Palette;
}) {
  const [openList, setOpenList] = useState<string | null>(null);
  const toggleList = (id: string) => setOpenList(now => (now === id ? null : id));
  const rail = (shelfId: ProfileShelf['id'], cards: ProfileCard[]) => (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.bleed} contentContainerStyle={styles.rail}>
      {cards.map((card, i) => <MediaCard key={`${card.key}-${i}`} card={card} shelfId={shelfId} onOpen={onOpen} styles={styles} />)}
    </ScrollView>
  );
  return (
    <>
      {shelves.map(shelf => {
        const title = shelf.id === 'favourites' ? favoritesLabel : P.shelves[shelf.id];
        const seeAll = shelf.seeAll;
        const expanded = shelf.lists.find(list => list.id === openList);
        return (
          <View key={shelf.id} style={styles.shelf}>
            <View style={styles.shelfHead}>
              <Text style={styles.shelfTitle} numberOfLines={1} accessibilityRole="header">{title}</Text>
              {seeAll ? (
                <TouchableOpacity style={styles.seeAll} onPress={() => onSeeAll(seeAll)} hitSlop={{ top: 13, bottom: 13, left: 8, right: 8 }} accessibilityRole="button" accessibilityLabel={P.seeAllOf(title)}>
                  <Text style={styles.seeAllText} numberOfLines={1}>{P.seeAll}</Text>
                  <Icon name="chevronRight" size={16} color={colors.textSecondary} />
                </TouchableOpacity>
              ) : null}
            </View>
            {shelf.id === 'lists' ? (
              <>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.bleed} contentContainerStyle={styles.rail}>
                  {shelf.lists.map(list => <ListCard key={list.id} list={list} open={openList === list.id} onToggle={toggleList} styles={styles} />)}
                </ScrollView>
                {expanded ? (
                  <View style={styles.listOpen}>
                    <View style={styles.shelfHead}>
                      <Text style={styles.listOpenName} numberOfLines={1}>{expanded.name}</Text>
                      <PillButton label={P.closeList} onPress={() => setOpenList(null)} styles={styles} />
                    </View>
                    {rail(shelf.id, expanded.items)}
                  </View>
                ) : null}
              </>
            ) : rail(shelf.id, shelf.cards)}
          </View>
        );
      })}
    </>
  );
}

/** Followers or Following, as a sheet. The same two lists the current profile opens. */
export function FollowListSheet({ kind, targetId, viewerId, onClose }: { kind: PeopleKind; targetId: string; viewerId?: string | null; onClose: () => void }) {
  const [users, setUsers] = useState<SocialUser[] | null>(null);
  useEffect(() => {
    let cancelled = false;
    const rpc = kind === 'followers' ? 'list_followers' : 'list_following';
    supabase.rpc(rpc, { p_target: targetId }).then(({ data }) => { if (!cancelled) setUsers((data ?? []) as SocialUser[]); });
    return () => { cancelled = true; };
  }, [kind, targetId]);
  return (
    <BottomSheet visible onClose={onClose} title={kind === 'followers' ? P.followersTitle : P.followingTitle} maxHeight="75%">
      {users === null
        ? <Loader fill={false} />
        : <UserList users={users} viewerId={viewerId} onNavigate={onClose} empty={kind === 'followers' ? P.noFollowersYet : P.notFollowingAnyoneYet} />}
    </BottomSheet>
  );
}

/** The scrolling page both profiles sit in. */
export function ProfilePage({ children, styles }: { children: ReactNode; styles: Styles }) {
  const insets = useSafeAreaInsets();
  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[styles.page, { paddingTop: insets.top + spacing.sm, paddingBottom: insets.bottom + TAB_BAR_CLEARANCE + spacing.xl }]}
      showsVerticalScrollIndicator={false}
    >
      {children}
    </ScrollView>
  );
}

/** `data` is what usePublicProfile returned for the viewer's own handle. */
export default function ProfileStageB({ data, follows }: { data: PublicProfileState; follows: FollowsState }) {
  const router = useRouter();
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { userId, profile: viewerProfile } = useAppData();
  const profile = data.profile;
  const page = useProfilePage({ profile, data });
  const [people, setPeople] = useState<PeopleKind | null>(null);
  const [editing, setEditing] = useState(false);

  // Share: the sheet opens on Top 5 movies, or on the first card while Top 5 is
  // switched off. Owner only (ADR 0001). Nothing loads until it is open.
  const [sharing, setSharing] = useState(false);
  const shareCards = useShareCards({ userId, profile: viewerProfile, enabled: sharing, leadWith: 'top5' });

  // The watching type the Insights page last worked out, for the Insights row.
  // Read each time the page comes back into view, as the Library card does.
  const [typeName, setTypeName] = useState<string | null>(null);
  useFocusEffect(useCallback(() => {
    if (!INSIGHTS_ENABLED || !userId) return;
    let active = true;
    readStorage(insightsTypeKey(userId)).then(stored => { if (active) setTypeName(stored || null); });
    return () => { active = false; };
  }, [userId]));

  const stats = profileStats({ watchCount: data.watchCount, followers: follows.followers, following: follows.following, own: true });
  const joinedYear = profileJoinedYear(viewerProfile?.created_at);

  return (
    <>
      <ProfilePage styles={styles}>
        <ProfileTop
          name={page.name}
          username={page.username}
          avatarUrl={page.avatarUrl}
          isPremium={page.isPremium}
          isSupporter={page.isSupporter}
          detail={joinedYear ? P.joined(joinedYear) : null}
          bio={page.bio}
          links={page.links}
          stats={stats}
          onOpenPeople={setPeople}
          // Your profile has no tab; it opens from your picture on the Library page, and
          // goes back there (in a tab bar, router.back() would land on Home).
          onBack={() => router.navigate('/(app)/my-lists' as Href)}
          corner={(
            <TopIconButton label={P.settings} onPress={() => router.push('/(app)/settings' as Href)}>
              <Icon name="settings" size={20} color={colors.textPrimary} />
            </TopIconButton>
          )}
          actions={(
            <>
              <PillButton label={P.editProfile} onPress={() => setEditing(true)} styles={styles} />
              {/* Share sends people to public profile pages, which are off for now. */}
              {PUBLIC_PROFILES_ENABLED ? <PillButton label={P.share} onPress={() => setSharing(true)} icon={<Icon name="upload" size={14} color={colors.textPrimary} />} styles={styles} /> : null}
            </>
          )}
          styles={styles}
          colors={colors}
        />
        {INSIGHTS_ENABLED ? (
          <TouchableOpacity style={styles.insightsRow} activeOpacity={0.8} onPress={() => router.push('/(app)/insights' as Href)}
            accessibilityRole="button" accessibilityLabel={`${P.insights.open}. ${typeName ?? P.insights.typeUnknown}`}>
            <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={colors.textPrimary} strokeWidth={2} strokeLinecap="round">
              <Path d="M6 20v-6 M12 20V8 M18 20V4" />
            </Svg>
            <Text style={styles.insightsTitle} numberOfLines={1}>{P.insights.title}</Text>
            <Text style={styles.insightsType} numberOfLines={1}>{typeName ?? P.insights.typeUnknown}</Text>
            <Icon name="chevronRight" size={16} color={colors.textPrimary} />
          </TouchableOpacity>
        ) : null}
        <ProfileShelves shelves={page.shelves} favoritesLabel={page.favoritesLabel} onOpen={page.onOpen} onSeeAll={page.onSeeAll} styles={styles} colors={colors} />
        {page.shelves.length === 0 ? <Text style={styles.empty} accessibilityLiveRegion="polite">{P.empty}</Text> : null}
      </ProfilePage>

      {people && profile ? <FollowListSheet kind={people} targetId={profile.id} viewerId={userId} onClose={() => setPeople(null)} /> : null}
      {editing && profile && userId ? (
        <EditProfileModal
          userId={userId}
          current={profile}
          onClose={() => setEditing(false)}
          onSaved={(patch: { username?: string }) => {
            setEditing(false);
            // A new handle moves the page, so go to it; the old one no longer resolves.
            if (PUBLIC_PROFILES_ENABLED && patch.username && patch.username !== profile.username) router.replace(`/(app)/u/${patch.username}` as Href);
          }}
        />
      ) : null}
      {sharing ? (
        <ShareCardStageB
          cards={shareCards.cards as ShareCardModel[]}
          loading={shareCards.loading}
          preset={CARD_IDS.TOP5_MOVIES}
          profile={viewerProfile}
          source="profile"
          onClose={() => setSharing(false)}
        />
      ) : null}
    </>
  );
}

const topStyles = StyleSheet.create({
  iconButton: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
});

export const makeStyles = (colors: Palette) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  page: { paddingHorizontal: spacing.lg, gap: spacing.lg },
  // A sideways row runs to the screen's edges; its first item lines up with the page.
  bleed: { flexGrow: 0, marginHorizontal: -spacing.lg },

  // ── Top row: back, and Settings or the report menu ──
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44, marginLeft: -11 },

  // ── Who it is ──
  id: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
  avatar: { width: 72, height: 72, borderRadius: 36, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceRaised },
  avatarInitial: { fontFamily: fontFamily.displaySemi, fontSize: 24, lineHeight: 28, letterSpacing: -0.36, color: colors.textSecondary },
  idText: { flex: 1, minWidth: 0, gap: spacing.xs },
  nameLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  name: { flexShrink: 1, fontFamily: fontFamily.displaySemi, fontSize: 24, lineHeight: 28, letterSpacing: -0.36, color: colors.textPrimary },
  handleLine: { flexDirection: 'row', alignItems: 'center' },
  handle: { flexShrink: 1, fontFamily: fontFamily.sans, fontSize: fontSize.md, lineHeight: 22, color: colors.textMuted },
  about: { gap: spacing.sm },
  bio: { fontFamily: fontFamily.sans, fontSize: fontSize.md, lineHeight: 22, color: colors.textSecondary },
  links: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  linkChip: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.sm, lineHeight: 18, color: colors.textSecondary, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radii.pill, paddingHorizontal: 10, paddingVertical: 5 },

  // ── Tiles ──
  stats: { flexDirection: 'row', gap: spacing.sm },
  stat: { flex: 1, minWidth: 0, maxWidth: 160, alignItems: 'center', gap: 2, paddingVertical: spacing.md, paddingHorizontal: spacing.sm, borderRadius: radii.md, backgroundColor: colors.surface },
  statNum: { fontFamily: fontFamily.displaySemi, fontSize: 18, lineHeight: 24, letterSpacing: -0.18, color: colors.textPrimary },
  statLabel: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.sm, lineHeight: 18, color: colors.textMuted },

  // ── Buttons beside the name ──
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm },
  pill: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 32, paddingVertical: 6, paddingHorizontal: 13, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radii.pill, backgroundColor: colors.surfaceRaised },
  pillPrimary: { borderColor: colors.accentFill, backgroundColor: colors.accentFill },
  pillOff: { opacity: 0.5 },
  pillText: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.sm, lineHeight: 18, color: colors.textPrimary },
  pillTextPrimary: { color: colors.onAccentFill },

  // ── Shelves ──
  shelf: { gap: spacing.md },
  shelfHead: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: spacing.md },
  shelfTitle: { flexShrink: 1, fontFamily: fontFamily.displaySemi, fontSize: 24, lineHeight: 28, letterSpacing: -0.36, color: colors.textPrimary },
  seeAll: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  seeAllText: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.sm, lineHeight: 18, color: colors.textSecondary },
  rail: { flexDirection: 'row', gap: spacing.md, paddingHorizontal: spacing.lg },
  card: { width: CARD_W },
  cover: { width: CARD_W, height: 180, borderRadius: radii.md, overflow: 'hidden', backgroundColor: colors.surfaceSunken },
  coverTitle: { position: 'absolute', left: spacing.md, right: spacing.md, bottom: spacing.md, fontFamily: fontFamily.displaySemi, fontSize: 16, lineHeight: 22, color: colors.textPrimary },
  tag: { position: 'absolute', top: spacing.sm, left: spacing.sm, paddingVertical: 2, paddingHorizontal: 6, borderRadius: radii.badge, backgroundColor: ON_ART },
  tagBare: { top: spacing.md, left: spacing.md, paddingVertical: 0, paddingHorizontal: 0, backgroundColor: 'transparent' },
  tagText: { fontFamily: fontFamily.sansBold, fontSize: 11, lineHeight: 14, letterSpacing: 0.88, textTransform: 'uppercase', color: colors.imageTextSecondary },
  tagTextBare: { color: colors.textSecondary },
  cardTitle: { marginTop: spacing.sm, fontFamily: fontFamily.sansBold, fontSize: fontSize.md, lineHeight: 22, color: colors.textPrimary },
  cardMeta: { marginTop: 2, fontFamily: fontFamily.sansMedium, fontSize: fontSize.sm, lineHeight: 18, color: colors.textMuted },

  // ── Lists ──
  listCard: { width: LIST_W },
  listCovers: { flexDirection: 'row', gap: 2, height: 110, borderRadius: radii.md, overflow: 'hidden' },
  listCover: { flex: 1, backgroundColor: colors.surfaceSunken },
  listOpen: { gap: spacing.md },
  listOpenName: { flexShrink: 1, fontFamily: fontFamily.displaySemi, fontSize: 18, lineHeight: 24, letterSpacing: -0.18, color: colors.textPrimary },

  // ── States ──
  empty: { fontFamily: fontFamily.sans, fontSize: fontSize.md, lineHeight: 22, color: colors.textSecondary },
  insightsRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, paddingHorizontal: 16, paddingVertical: 12, borderWidth: 1, borderColor: colors.border, borderRadius: radii.md, backgroundColor: colors.surfaceRaised },
  insightsTitle: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.md, color: colors.textPrimary },
  insightsType: { flex: 1, textAlign: 'right', fontFamily: fontFamily.sans, fontSize: fontSize.sm, color: colors.textSecondary },
  loading: { paddingVertical: 48 },
  note: { gap: spacing.xs, paddingVertical: spacing.lg, paddingHorizontal: spacing.xl, borderRadius: radii.md, backgroundColor: colors.surface },
  noteTitle: { fontFamily: fontFamily.displaySemi, fontSize: 18, lineHeight: 24, letterSpacing: -0.18, color: colors.textPrimary },
  noteBody: { fontFamily: fontFamily.sans, fontSize: fontSize.md, lineHeight: 22, color: colors.textSecondary },
  missing: { alignItems: 'center', gap: spacing.sm, paddingVertical: 64 },
  missingTitle: { fontFamily: fontFamily.display, fontSize: 30, lineHeight: 34, letterSpacing: -0.75, color: colors.textPrimary, textAlign: 'center' },
  missingBody: { maxWidth: 320, fontFamily: fontFamily.sans, fontSize: fontSize.md, lineHeight: 22, color: colors.textSecondary, textAlign: 'center' },
});
