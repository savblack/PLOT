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
 * - The email switch is the live "Also email me" switch
 *   (useStreamingEmailSwitch), with StreamingAlertsSettings' rule: off always
 *   works, on needs Premium.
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
import { ALERT_EMAIL_ENABLED } from '@plot/core/features.js';
import { useFreePlan } from '@plot/core/useFreePlan.js';
import { planDate } from '@plot/core/freeType.js';
import { isPremiumProfile } from '@plot/core/premium.js';
import { useBillingStatus } from '@plot/core/useBillingStatus.js';
import { useStreamingAlertsSwitch, useStreamingEmailSwitch } from '@plot/core/useStreamingAlerts.js';
import {
  billingNote, settingsStageBDataGroups, settingsStageBForWidth, settingsStageBGroups, settingsStageBMode, settingsStageBMoreSection,
  settingsStageBPhoneTitle, settingsStageBSection, settingsStageBSummary,
  type SettingsSectionId, type SettingsStageBGroup, type SettingsStageBRow,
} from '@plot/core/settingsStageB.js';
import { SETTINGS_STAGE_B } from '@plot/core/copy/settingsStageB.js';
import { SETTINGS_VIEW } from '@plot/core/copy/settingsView.js';
import { ALERT_EMAIL } from '@plot/core/copy/alertEmail.js';
import { FREE_PLAN } from '@plot/core/copy/freePlan.js';
import { TAB_BAR_CLEARANCE } from '../../lib/tabBar';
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
          {row.note ? <Text style={styles.rowNote}>{row.note}</Text> : null}
        </View>
        <Text style={styles.rowValue} numberOfLines={1}>{row.value}</Text>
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
      {row.note ? (
        <View style={styles.rowMain}>
          <Text style={styles.rowLabel} numberOfLines={1}>{row.label}</Text>
          <Text style={styles.rowNote}>{row.note}</Text>
        </View>
      ) : <Text style={[styles.rowLabel, danger && styles.rowLabelDanger]} numberOfLines={1}>{row.label}</Text>}
      {row.value ? <Text style={[styles.rowValue, styles.rowValueFills]} numberOfLines={1}>{row.value}</Text> : <View style={styles.rowSpace} />}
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
  const router = useRouter();
  const { confirm, notify, dialog } = useDialog();
  const { userId, user, profile } = useAppData();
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

  // The email switch: nothing is read until alert emails are switched on.
  const alerts = useStreamingAlertsSwitch(ALERT_EMAIL_ENABLED ? userId : null);
  const email = useStreamingEmailSwitch(ALERT_EMAIL_ENABLED ? userId : null);
  const alertEmail = ALERT_EMAIL_ENABLED && userId && !alerts.loading && !email.loading
    // Email follows the in-app alerts: with those off there is nothing to email.
    ? { on: email.on, busy: email.busy, blocked: !alerts.on && !email.on }
    : null;
  // 'alertEmail': a Free viewer turned the email switch on (a gate).
  // 'settings': See what you get.
  const [paywall, setPaywall] = useState<'alertEmail' | 'settings' | null>(null);
  const toggleAlertEmail = async () => {
    // Turning it off always works. Turning it on needs Premium, and the
    // database is the authority if the plan turns out to have changed.
    if (!email.on && !profile?.is_premium) { setPaywall('alertEmail'); return; }
    const { error } = await email.setOn(!email.on);
    if (error === 'premium_required') setPaywall('alertEmail');
  };

  // Manage subscription: the live row's condition and its handler (ManageSubscription).
  const billing = useBillingStatus(userId ?? undefined);
  const checkout = usePremiumCheckout(true);
  const canManage = checkout.allowed && !!billing?.canManage;

  const [deleting, setDeleting] = useState(false);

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
      default: break;
    }
  };
  const onToggle = (rowId: string) => { if (rowId === 'alertEmail') void toggleAlertEmail(); };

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
    alertEmail,
    canManage,
    billingBusy: checkout.busy,
    billingNote: billingNote(billing),
  }), 'phone');
  const dataGroups = settingsStageBForWidth(settingsStageBDataGroups(), 'phone');
  const summary = settingsStageBSummary({
    name: profile?.display_name || profile?.username || '',
    email: user?.email || '',
    isPremium,
  });
  const error = checkout.error || (email.error ? ALERT_EMAIL.settings.error : null);

  const head = (
    <View style={[styles.head, { paddingTop: insets.top + spacing.sm }]}>
      <TouchableOpacity style={styles.back} onPress={back} hitSlop={HIT} accessibilityRole="button" accessibilityLabel={C.back}>
        <IconChevronLeft size={24} color={colors.textPrimary} />
      </TouchableOpacity>
      <Text style={styles.heading} numberOfLines={1} accessibilityRole="header">{settingsStageBPhoneTitle(at)}</Text>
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
              <Text style={styles.summaryName} numberOfLines={1}>{summary.name}</Text>
              {summary.line ? <Text style={styles.summaryLine} numberOfLines={1}>{summary.line}</Text> : null}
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
      {/* The live gate, through the live sheet's own entry (it draws PaywallStageB while Stage B is on). */}
      <UpgradeSheet
        visible={paywall === 'alertEmail'}
        reason="alertEmail"
        onClose={() => setPaywall(null)}
        onCompare={() => { setPaywall(null); setAt({ section: 'billing', all: false }); router.setParams({ premium: '1' }); }}
      />
      <PaywallStageBSheet visible={paywall === 'settings'} onClose={() => setPaywall(null)} />
      {deleting ? <DeleteAccountStageB onClose={() => setDeleting(false)} /> : null}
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
