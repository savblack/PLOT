/**
 * Settings (Figma "Mobile / Settings"; Stage B). The iPhone counterpart of
 * web's components/stageB/SettingsStageB.jsx and SettingsStageBView.jsx, shown
 * by app/(app)/settings.tsx in place of the current Settings while
 * STAGE_B_ENABLED is on. Which cards and rows there are, and which screen a
 * section opens, is @plot/core/settingsStageB.js; the wording is
 * copy/settingsStageB.js. Both are shared with web.
 *
 * Since 28 Dec 2026 (Savannah: too many layers, no tabs) Settings on iPhone is
 * ONE list: every group the old section tabs held is on the first screen, with
 * its switches right there. Three things are one tap in: your profile (photo,
 * name, email, privacy, reset and delete), Import your history, and the legal
 * pages. Nothing is two taps in except the rest of the import controls.
 *
 * Restyled, not rewired. The list and its rows are the current Settings
 * screen itself (handed in as `Live`), asked for one `view` at a time, so
 * every save is the live one, untouched. This file decides which view shows,
 * draws the way back, and owns what the current screen never had: the Premium
 * rows (paywall, What you track, People you follow), DeleteAccountStageB and
 * Import your history (ImportsStageB). Nothing here reads or writes the
 * database, Stripe or a function itself.
 */
import { useEffect, useMemo, useState, type ComponentType } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFreePlan } from '@plot/core/useFreePlan.js';
import { planDate } from '@plot/core/freeType.js';
import { isPremiumProfile } from '@plot/core/premium.js';
import { useBillingStatus } from '@plot/core/useBillingStatus.js';
import { usePeopleFollows } from '@plot/core/usePeopleFollows.js';
import { PERSON_ALERTS_ENABLED } from '@plot/core/features.js';
import {
  billingNote, settingsStageBDataGroups, settingsStageBForWidth, settingsStageBMoreSection, settingsStageBSection,
  type SettingsStageBGroup, type SettingsStageBRow,
} from '@plot/core/settingsStageB.js';
import { SETTINGS_STAGE_B } from '@plot/core/copy/settingsStageB.js';
import { PEOPLE } from '@plot/core/copy/people.js';
import { PLANS_PAGE } from '@plot/core/copy/plansPage.js';
import { SETTINGS_VIEW } from '@plot/core/copy/settingsView.js';
import { FREE_PLAN } from '@plot/core/copy/freePlan.js';
import { TAB_BAR_CLEARANCE } from '../../lib/tabBar';
import { useAccessibilityTextSize } from '../../lib/a11y';
import { usePremiumCheckout } from '../../lib/usePremiumCheckout';
import { Palette, fontFamily, fontSize, radii, spacing } from '../../lib/tokens';
import { useTheme } from '../../contexts/ThemeContext';
import { useAppData } from '../../contexts/AppDataContext';
import { Avatar } from '../Avatar';
import { TextLink } from '../Button';
import { FreePlanChangeSheet } from '../FreePlanChoice';
import { IconChevronLeft, IconChevronRight } from '../icons';
import Toggle from '../Toggle';
import UpgradeSheet from '../UpgradeSheet';
import DeleteAccountStageB from './DeleteAccountStageB';
import ImportsStageB from './ImportsStageB';
import { PaywallStageBSheet } from './PaywallStageB';

const C = SETTINGS_STAGE_B;
const HIT = { top: 8, bottom: 8, left: 8, right: 8 };

/**
 * What the current Settings screen draws when Stage B hosts it: `front` is the
 * whole of Settings as one list, and the other three are one tap in.
 */
export type SettingsView = 'front' | 'profile' | 'legal' | 'connections';
export type LiveSettingsProps = {
  view?: SettingsView;
  /** A row that leads to another screen: one of the views, or Import your history. */
  onOpen?: (to: SettingsView | 'imports') => void;
  onDelete?: () => void;
  /** Go Premium and "Compare every feature", from a sheet on the current screen. */
  onPremium?: () => void;
  /** The Premium group on the front list: the plan, what you track, people you follow. */
  premiumRows?: { id: string; label: string; value?: string; note?: string; disabled?: boolean; onPress: () => void }[];
};

type At = SettingsView | 'imports';
type FreeType = 'screen' | 'books' | 'games';
type Params = { feedback?: string; premium?: string; section?: string; source?: string };
type Styles = ReturnType<typeof makeStyles>;

/**
 * Where a link into Settings lands. These are the current screen's own
 * parameters, so links written before Stage B still open the right place.
 * Null when the address names nothing.
 */
function atFromParams({ source, section }: Params): At | null {
  // Home's "Try again" on a failed import: the current import list opens that source.
  if (source) return 'connections';
  switch (section ? settingsStageBSection(section) : null) {
    case 'connections': return 'imports';
    // Asked for by name (an old link): the profile screen. No section is the list.
    case 'account': return section === 'account' ? 'profile' : null;
    case 'privacy': return 'profile';
    default: return null;
  }
}

function Row({ row, last, styles, colors, onRow, onToggle }: {
  row: SettingsStageBRow; last: boolean; styles: Styles; colors: Palette; onRow: (rowId: string) => void; onToggle: (rowId: string) => void;
}) {
  const edge = last ? null : styles.rowEdge;
  // At the accessibility text sizes a value sits under its label, in full, as
  // iOS lists do, instead of both being cut to a few letters on one line.
  const large = useAccessibilityTextSize();
  if (row.kind === 'switch') {
    return (
      <View style={[styles.row, edge]}>
        <Text style={[styles.rowLabel, styles.rowLabelWraps]}>{row.label}</Text>
        <Toggle value={!!row.checked} onValueChange={() => onToggle(row.id)} disabled={!!row.disabled} accessibilityLabel={row.label} />
      </View>
    );
  }
  if (row.kind === 'text') {
    return (
      <View style={[styles.row, edge]}>
        <View style={styles.rowMain}>
          <Text style={styles.rowLabel}>{row.label}</Text>
          {large && row.value ? <Text style={styles.rowValue}>{row.value}</Text> : null}
          {row.note ? <Text style={styles.rowNote}>{row.note}</Text> : null}
        </View>
        {large ? null : <Text style={styles.rowValue} numberOfLines={1}>{row.value}</Text>}
      </View>
    );
  }
  const danger = row.kind === 'danger';
  return (
    <TouchableOpacity
      style={[styles.row, edge, row.disabled && styles.rowOff]}
      onPress={() => onRow(row.id)}
      disabled={!!row.disabled}
      activeOpacity={0.7}
      accessibilityRole="button"
      accessibilityLabel={[row.label, row.value, row.note].filter(Boolean).join(', ')}
    >
      {large ? (
        <View style={styles.rowMain}>
          <Text style={[styles.rowLabel, danger && styles.rowLabelDanger]}>{row.label}</Text>
          {row.value ? <Text style={styles.rowValue}>{row.value}</Text> : null}
          {row.note ? <Text style={styles.rowNote}>{row.note}</Text> : null}
        </View>
      ) : row.note ? (
        <View style={styles.rowMain}>
          <Text style={styles.rowLabel} numberOfLines={1}>{row.label}</Text>
          <Text style={styles.rowNote}>{row.note}</Text>
        </View>
      ) : <Text style={[styles.rowLabel, danger && styles.rowLabelDanger]} numberOfLines={1}>{row.label}</Text>}
      {large ? null : row.value ? <Text style={[styles.rowValue, styles.rowValueFills]} numberOfLines={1}>{row.value}</Text> : <View style={styles.rowSpace} />}
      <IconChevronRight size={18} color={colors.textPrimary} strokeWidth={2} />
    </TouchableOpacity>
  );
}

function Group({ group, styles, colors, onRow, onToggle }: {
  group: SettingsStageBGroup; styles: Styles; colors: Palette; onRow: (rowId: string) => void; onToggle: (rowId: string) => void;
}) {
  return (
    <View style={styles.group}>
      <Text style={[styles.groupTitle, group.danger && styles.groupTitleDanger]} accessibilityRole="header">{group.title}</Text>
      <View style={styles.card}>
        {group.rows.map((row, index) => (
          <Row key={row.id} row={row} last={index === group.rows.length - 1} styles={styles} colors={colors} onRow={onRow} onToggle={onToggle} />
        ))}
      </View>
    </View>
  );
}

/**
 * @param Live  the current Settings screen (LiveSettingsScreen in
 *   app/(app)/settings.tsx), handed in so this file does not import the route.
 */
export default function SettingsStageB({ Live }: { Live: ComponentType<LiveSettingsProps> }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const insets = useSafeAreaInsets();
  const oneLine = useAccessibilityTextSize() ? undefined : 1;
  const router = useRouter();
  const { userId, profile, premiumExtras } = useAppData();
  const params = useLocalSearchParams<Params>();
  const { premium: premiumParam, section: sectionParam, source } = params;

  const [at, setAt] = useState<At>(() => atFromParams({ section: sectionParam, source }) ?? 'front');

  // A link into Settings that arrives while it is already open.
  useEffect(() => {
    const next = atFromParams({ section: sectionParam, source });
    if (!next) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the screen follows the address, as the current Settings does
    setAt(next);
    if (next === 'imports') router.setParams({ section: undefined });
  }, [sectionParam, source, router]);

  const isPremium = isPremiumProfile(profile);

  // What you track: read and changed the way FreePlanSettings does.
  const { access, plan, choose } = useFreePlan({ userId, isPremium: profile ? profile.is_premium === true : null, source: 'settings' });
  const kept = access.freeType as FreeType | null;
  const changeFrom = plan ? planDate(plan.canChangeAt) : null;
  const [changingTrack, setChangingTrack] = useState(false);

  // See what you get, Go Premium and "Compare every feature".
  const [paywall, setPaywall] = useState(false);
  useEffect(() => {
    if (premiumParam !== '1' || isPremium) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the address asks for the offer
    setPaywall(true);
    router.setParams({ premium: undefined });
  }, [premiumParam, isPremium, router]);

  // Manage subscription: the live row's condition and its handler (ManageSubscription).
  const billing = useBillingStatus(userId ?? undefined);
  const checkout = usePremiumCheckout(true);
  const canManage = checkout.allowed && !!billing?.canManage;

  const [deleting, setDeleting] = useState(false);

  // People you follow: a member, or anyone who still has follows (a lapsed
  // subscription can unfollow), opens the list; everyone else sees the offer.
  const people = usePeopleFollows(PERSON_ALERTS_ENABLED ? userId : null);
  const [followOffer, setFollowOffer] = useState(false);

  // The Premium group on the list. Wording and conditions are the ones the
  // cards had (core settingsStageB.js); only where they are drawn has moved.
  const note = billingNote(billing);
  const premiumRows: NonNullable<LiveSettingsProps['premiumRows']> = [
    {
      id: 'seePremium',
      label: isPremium ? SETTINGS_VIEW.premium.youHavePremium : C.rows.seePremium,
      onPress: () => setPaywall(true),
    },
    ...(canManage ? [{
      id: 'manage', label: checkout.busy ? C.opening : C.rows.manage, note: checkout.error || note || undefined, disabled: checkout.busy,
      onPress: () => { void checkout.openPortal(); },
    }] : []),
    ...(kept && plan ? [{
      id: 'track', label: C.rows.track, value: FREE_PLAN.names[kept],
      note: !plan.canChange && changeFrom ? FREE_PLAN.settings.changeFrom(changeFrom) : undefined,
      disabled: !plan.canChange,
      onPress: () => setChangingTrack(true),
    }] : []),
    ...(PERSON_ALERTS_ENABLED && userId && !people.loading ? [{
      id: 'following', label: PEOPLE.settings.label,
      // Following is a Premium extra: members and the 14 days (core premiumExtrasOn).
      value: premiumExtras === true || people.follows.length > 0 ? PEOPLE.settings.count(people.follows.length) : PLANS_PAGE.premium.name,
      onPress: () => {
        if (premiumExtras === true || people.follows.length > 0) router.push('/(app)/people-you-follow' as Href);
        else setFollowOffer(true);
      },
    }] : []),
  ];

  // Import your history ends in two rows: Export (on the list now) and the
  // rest of the import controls (connected accounts, each import's history).
  const dataGroups = settingsStageBForWidth(settingsStageBDataGroups(), 'phone');
  const onRow = (rowId: string) => {
    if (rowId === 'exportData') setAt('front');
    else if (settingsStageBMoreSection(rowId) === 'connections') setAt('connections');
  };
  const onToggle = () => {};

  // One step back: a screen inside Settings returns to the list (the rest of
  // the import controls return to Import your history), and the list returns
  // to where you came from.
  const back = () => {
    if (at === 'connections') setAt('imports');
    else if (at !== 'front') setAt('front');
    else if (router.canGoBack()) router.back();
    else router.replace('/(app)' as Href);
  };

  const sheets = (
    <>
      {changingTrack && kept ? (
        <FreePlanChangeSheet current={kept} onChange={(type) => choose(type, { change: true })} onClose={() => setChangingTrack(false)} />
      ) : null}
      <PaywallStageBSheet visible={paywall} onClose={() => setPaywall(false)} />
      {deleting ? <DeleteAccountStageB onClose={() => setDeleting(false)} /> : null}
      <UpgradeSheet visible={followOffer} reason="alerts" onClose={() => setFollowOffer(false)} onCompare={() => { setFollowOffer(false); setPaywall(true); }} />
    </>
  );

  if (at === 'imports') {
    return (
      <View style={styles.screen}>
        <View style={[styles.head, { paddingTop: insets.top + spacing.sm }]}>
          <TouchableOpacity style={styles.back} onPress={back} hitSlop={HIT} accessibilityRole="button" accessibilityLabel={C.back}>
            <IconChevronLeft size={24} color={colors.textPrimary} />
          </TouchableOpacity>
          <Text style={styles.heading} numberOfLines={oneLine} accessibilityRole="header">{C.imports.title}</Text>
        </View>
        <ImportsStageB
          userId={userId}
          footer={dataGroups.map(group => <Group key={group.id} group={group} styles={styles} colors={colors} onRow={onRow} onToggle={onToggle} />)}
        />
        {sheets}
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      {/* Keyed by the view, so each screen opens at its top. */}
      <Live
        key={at}
        view={at}
        onOpen={setAt}
        onDelete={() => setDeleting(true)}
        onPremium={() => setPaywall(true)}
        premiumRows={premiumRows}
      />
      {/* In the empty left slot of the current screen's header (ScreenHeaderBar with no search). */}
      <TouchableOpacity
        style={[styles.liveBack, { top: insets.top + spacing.sm }]}
        onPress={back}
        hitSlop={HIT}
        accessibilityRole="button"
        accessibilityLabel={C.back}
      >
        <IconChevronLeft size={24} color={colors.textPrimary} />
      </TouchableOpacity>
      {sheets}
    </View>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  page: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, gap: spacing.xl },

  // ── Back and the title ──
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 44, paddingHorizontal: spacing.lg, paddingBottom: spacing.sm },
  back: { width: 44, height: 44, marginLeft: -4, alignItems: 'center', justifyContent: 'center' },
  heading: { flex: 1, minWidth: 0, fontFamily: fontFamily.display, fontSize: 22, lineHeight: 28, letterSpacing: -0.44, color: colors.textPrimary },
  // Over the current screen's header, which is 36pt tall from 24pt in.
  liveBack: { position: 'absolute', left: spacing.xl, zIndex: 101, width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },

  // ── The account, in one card ──
  summary: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: 14, paddingHorizontal: spacing.lg, borderRadius: radii.lg, backgroundColor: colors.surface },
  summaryText: { flex: 1, minWidth: 0, gap: 2 },
  summaryName: { fontFamily: fontFamily.sansBold, fontSize: fontSize.md, lineHeight: 22, color: colors.textPrimary },
  summaryLine: { fontFamily: fontFamily.sans, fontSize: fontSize.sm, lineHeight: 18, color: colors.textSecondary },

  // ── Cards ──
  group: { gap: spacing.md },
  groupTitle: { fontFamily: fontFamily.sansBold, fontSize: 16, lineHeight: 22, color: colors.textPrimary },
  groupTitleDanger: { color: colors.danger },
  card: { borderRadius: radii.lg, backgroundColor: colors.surface, paddingHorizontal: spacing.lg },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 50, paddingVertical: spacing.md },
  rowEdge: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  rowOff: { opacity: 0.45 },
  rowMain: { flex: 1, minWidth: 0, gap: 2 },
  rowLabel: { flexShrink: 0, fontFamily: fontFamily.sans, fontSize: fontSize.md, lineHeight: 22, color: colors.textPrimary },
  rowLabelWraps: { flex: 1, flexShrink: 1 },
  rowLabelDanger: { color: colors.danger },
  rowNote: { fontFamily: fontFamily.sans, fontSize: fontSize.sm, lineHeight: 18, color: colors.textSecondary },
  rowValue: { flexShrink: 1, fontFamily: fontFamily.sans, fontSize: fontSize.md, lineHeight: 22, color: colors.textSecondary },
  rowValueFills: { flex: 1, textAlign: 'right' },
  rowSpace: { flex: 1 },

  error: { padding: spacing.md, borderRadius: radii.md, backgroundColor: colors.surfaceSunken, fontFamily: fontFamily.sans, fontSize: fontSize.sm, lineHeight: 20, color: colors.textPrimary },
  signOut: { alignSelf: 'center', minHeight: 44 },
});
