/**
 * Settings (Figma "Mobile / Settings"; Stage B). The iPhone counterpart of
 * web's components/stageB/SettingsStageB.jsx and SettingsStageBView.jsx, shown
 * by app/(app)/settings.tsx in place of the current Settings while
 * STAGE_B_ENABLED is on. Which cards and rows there are, and which screen a
 * section opens, is @plot/core/settingsStageB.js; the wording is
 * copy/settingsStageB.js. Both are shared with web.
 *
 * Every card in one list, and a tap opens one screen at a time with a way
 * back: this list, Import your history (ImportsStageB), or a section of the
 * current Settings screen.
 *
 * Restyled, not rewired. Every row ends in something Settings already does,
 * called the way the current screen calls it:
 * - Email, Region, Appearance, Export and the "more" rows open the current
 *   Settings screen (handed in as `Live`) on the section that holds that
 *   control, so its saves are the live ones, untouched.
 * - What you track is the live Free plan row's hook and sheet (useFreePlan,
 *   FreePlanChangeSheet), as FreePlanSettings wires them.
 * - Manage subscription is usePremiumCheckout's openPortal, shown on the live
 *   row's condition (the storefront allows it and there is a subscription).
 * - See what you get opens the paywall, whose button is the live checkout.
 * - Delete account is DeleteAccountStageB, which makes the live delete call.
 * - Sign out is lib/signOut.ts, as on the current screen and the drawer.
 * Nothing here reads or writes the database, Stripe or a function itself.
 *
 * The current screen is drawn whole for a section (its own header, account
 * card, search and section chips): unlike web, the phone has no stylesheet to
 * hide them with, and the task allowed one small edit to that file. Its
 * header leaves the left slot empty, and the way back to this list sits there.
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
  billingNote, settingsStageBDataGroups, settingsStageBForWidth, settingsStageBGroups, settingsStageBMode, settingsStageBMoreSection,
  settingsStageBPhoneTitle, settingsStageBSection, settingsStageBSummary,
  type SettingsSectionId, type SettingsStageBGroup, type SettingsStageBRow,
} from '@plot/core/settingsStageB.js';
import { SETTINGS_STAGE_B } from '@plot/core/copy/settingsStageB.js';
import { SETTINGS_VIEW } from '@plot/core/copy/settingsView.js';
import { FREE_PLAN } from '@plot/core/copy/freePlan.js';
import { TAB_BAR_CLEARANCE } from '../../lib/tabBar';
import { useAccessibilityTextSize } from '../../lib/a11y';
import { signOutOfPlot } from '../../lib/signOut';
import { usePremiumCheckout } from '../../lib/usePremiumCheckout';
import { Palette, fontFamily, fontSize, radii, spacing } from '../../lib/tokens';
import { useTheme } from '../../contexts/ThemeContext';
import { useAppData } from '../../contexts/AppDataContext';
import { Avatar } from '../Avatar';
import { TextLink } from '../Button';
import { useDialog } from '../Dialog';
import { FreePlanChangeSheet } from '../FreePlanChoice';
import { IconChevronLeft, IconChevronRight } from '../icons';
import Toggle from '../Toggle';
import UpgradeSheet from '../UpgradeSheet';
import DeleteAccountStageB from './DeleteAccountStageB';
import ImportsStageB from './ImportsStageB';
import { PaywallStageBSheet } from './PaywallStageB';

const C = SETTINGS_STAGE_B;
const HIT = { top: 8, bottom: 8, left: 8, right: 8 };
// The full live section for the two the frames draw; the others are live already.
const FULL = new Set<SettingsSectionId>(['account', 'connections']);

type At = { section: SettingsSectionId; all: boolean };
const HOME: At = { section: 'account', all: false };
type FreeType = 'screen' | 'books' | 'games';
type Params = { feedback?: string; premium?: string; section?: string; source?: string };
type Styles = ReturnType<typeof makeStyles>;

/**
 * Where a link into Settings lands. These are the current screen's own
 * parameters, so links written before Stage B still open the right place.
 * Null when the address names nothing.
 */
function atFromParams({ feedback, premium, section, source }: Params): At | null {
  // Go Premium and "Compare every feature": the current Billing section, which opens its plans.
  if (premium === '1') return { section: 'billing', all: false };
  // Home's "Try again" on a failed import: the current Connections section opens that source.
  if (source) return { section: 'connections', all: true };
  // The drawer's Give feedback: the current screen opens its feedback form.
  if (feedback) return { section: 'help', all: false };
  if (section) return { section: settingsStageBSection(section), all: false };
  return null;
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
export default function SettingsStageB({ Live }: { Live: ComponentType }) {
  const { colors, mode: themeMode } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const insets = useSafeAreaInsets();
  // One line at the standard sizes; at the accessibility sizes the name, email
  // and page title wrap instead of being cut short.
  const oneLine = useAccessibilityTextSize() ? undefined : 1;
  const router = useRouter();
  const { confirm, notify, dialog } = useDialog();
  const { userId, user, profile, premiumExtras } = useAppData();
  const params = useLocalSearchParams<Params>();
  const { feedback, premium: premiumParam, section: sectionParam, source } = params;

  const [at, setAt] = useState<At>(() => atFromParams({ feedback, premium: premiumParam, section: sectionParam, source }) ?? HOME);
  const mode = settingsStageBMode(at);

  // A link into Settings that arrives while this list or the imports are
  // showing. The current screen reads and clears its own parameters, so while
  // it is the one on screen they are left to it.
  useEffect(() => {
    if (mode === 'live') return;
    const next = atFromParams({ feedback, premium: premiumParam, section: sectionParam, source });
    if (!next) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the screen follows the address, as the current Settings does
    setAt(next);
    if (settingsStageBMode(next) !== 'live') router.setParams({ section: undefined });
  }, [mode, feedback, premiumParam, sectionParam, source, router]);

  // The current screen opens on the section in its address (Account without one).
  const openLive = (section: SettingsSectionId) => {
    setAt({ section, all: FULL.has(section) });
    if (section !== 'account') router.setParams({ section });
  };

  const isPremium = isPremiumProfile(profile);

  // What you track: read and changed the way FreePlanSettings does.
  const { access, plan, choose } = useFreePlan({ userId, isPremium: profile ? profile.is_premium === true : null, source: 'settings' });
  const kept = access.freeType as FreeType | null;
  const changeFrom = plan ? planDate(plan.canChangeAt) : null;
  const track = kept && plan
    ? { name: FREE_PLAN.names[kept], canChange: plan.canChange, changeFrom: changeFrom ? FREE_PLAN.settings.changeFrom(changeFrom) : null }
    : null;
  const [changingTrack, setChangingTrack] = useState(false);

  // 'settings': See what you get.
  const [paywall, setPaywall] = useState<'settings' | null>(null);

  // Manage subscription: the live row's condition and its handler (ManageSubscription).
  const billing = useBillingStatus(userId ?? undefined);
  const checkout = usePremiumCheckout(true);
  const canManage = checkout.allowed && !!billing?.canManage;

  const [deleting, setDeleting] = useState(false);

  // People you follow: a member, or anyone who still has follows (a lapsed
  // subscription can unfollow), opens the list; everyone else sees the offer.
  const people = usePeopleFollows(PERSON_ALERTS_ENABLED ? userId : null);
  const [followOffer, setFollowOffer] = useState(false);

  const onRow = (rowId: string) => {
    const more = settingsStageBMoreSection(rowId);
    if (more) { openLive(more); return; }
    switch (rowId) {
      case 'email':
      case 'appearance': openLive('account'); break;
      case 'region': openLive('viewing'); break;
      case 'track': setChangingTrack(true); break;
      case 'importFrom': setAt({ section: 'connections', all: false }); break;
      case 'exportData': openLive('privacy'); break;
      // A member is shown what the membership includes; everyone else, the offer.
      case 'seePremium': if (isPremium) openLive('billing'); else setPaywall('settings'); break;
      case 'manage': void checkout.openPortal(); break;
      case 'deleteAccount': setDeleting(true); break;
      case 'following':
        // Following is a Premium extra: members and the 14 days (core premiumExtrasOn).
        if (premiumExtras === true || people.follows.length > 0) router.push('/(app)/people-you-follow' as Href);
        else setFollowOffer(true);
        break;
      default: break;
    }
  };
  // No row in these lists is a switch now; the row type still supports one.
  const onToggle = () => {};

  // From a section, back to the list. From the list, back to where you came from.
  const back = () => {
    if (mode !== 'home') setAt(HOME);
    else if (router.canGoBack()) router.back();
    else router.replace('/(app)' as Href);
  };

  if (mode === 'live') {
    return (
      <View style={styles.screen}>
        <Live />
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
      </View>
    );
  }

  const groups = settingsStageBForWidth(settingsStageBGroups({
    email: user?.email || '',
    region: profile?.region || null,
    themeMode,
    track,
    canManage,
    billingBusy: checkout.busy,
    billingNote: billingNote(billing),
    following: PERSON_ALERTS_ENABLED && userId && !people.loading ? { count: people.follows.length, premium: premiumExtras === true } : null,
  }), 'phone');
  const dataGroups = settingsStageBForWidth(settingsStageBDataGroups(), 'phone');
  const summary = settingsStageBSummary({
    name: profile?.display_name || profile?.username || '',
    email: user?.email || '',
    isPremium,
  });
  const error = checkout.error;

  const head = (
    <View style={[styles.head, { paddingTop: insets.top + spacing.sm }]}>
      <TouchableOpacity style={styles.back} onPress={back} hitSlop={HIT} accessibilityRole="button" accessibilityLabel={C.back}>
        <IconChevronLeft size={24} color={colors.textPrimary} />
      </TouchableOpacity>
      <Text style={styles.heading} numberOfLines={oneLine} accessibilityRole="header">{settingsStageBPhoneTitle(at)}</Text>
    </View>
  );

  return (
    <View style={styles.screen}>
      {head}
      {mode === 'imports' ? (
        <ImportsStageB
          userId={userId}
          footer={dataGroups.map(group => <Group key={group.id} group={group} styles={styles} colors={colors} onRow={onRow} onToggle={onToggle} />)}
        />
      ) : (
        <ScrollView
          style={styles.screen}
          contentContainerStyle={[styles.page, { paddingBottom: insets.bottom + TAB_BAR_CLEARANCE + spacing.xl }]}
          showsVerticalScrollIndicator={false}
        >
          {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}
          <TouchableOpacity style={styles.summary} onPress={() => openLive('account')} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel={C.openAccount}>
            <Avatar url={profile?.avatar_url || null} name={summary.name} size={40} colors={colors} />
            <View style={styles.summaryText}>
              <Text style={styles.summaryName} numberOfLines={oneLine}>{summary.name}</Text>
              {summary.line ? <Text style={styles.summaryLine} numberOfLines={oneLine}>{summary.line}</Text> : null}
            </View>
            <IconChevronRight size={18} color={colors.textPrimary} strokeWidth={2} />
          </TouchableOpacity>
          {groups.map(group => <Group key={group.id} group={group} styles={styles} colors={colors} onRow={onRow} onToggle={onToggle} />)}
          {/* Not in the frame. The current Settings screen ends in Sign out, so it stays reachable here. */}
          <TextLink tone="danger" label={SETTINGS_VIEW.signOut} onPress={() => { void signOutOfPlot({ userId, confirm, notify }); }} style={styles.signOut} />
        </ScrollView>
      )}

      {changingTrack && kept ? (
        <FreePlanChangeSheet current={kept} onChange={(type) => choose(type, { change: true })} onClose={() => setChangingTrack(false)} />
      ) : null}
      <PaywallStageBSheet visible={paywall === 'settings'} onClose={() => setPaywall(null)} />
      {deleting ? <DeleteAccountStageB onClose={() => setDeleting(false)} /> : null}
      <UpgradeSheet visible={followOffer} reason="alerts" onClose={() => setFollowOffer(false)} onCompare={() => { setFollowOffer(false); setPaywall('settings'); }} />
      {dialog}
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
