import { STAGE_B_ENABLED } from '../../lib/stageB';
import { CustomizeHomeHost } from '../../components/stageB/CustomizeHomeSheet';
import SettingsStageB, { type LiveSettingsProps, type SettingsView } from '../../components/stageB/SettingsStageB';
import { SETTINGS_STAGE_B } from '@plot/core/copy/settingsStageB.js';
import SettingsSources from '../../components/SettingsSources';
import { PUBLIC_PROFILE_PAGE } from '@plot/core/copy/publicProfilePage.js';
import { buildProfileShareUrl } from '@plot/core/sharing.js';
import { SHARING } from '@plot/core/copy/sharing.js';
import { shareLink } from '../../lib/share';
import { PLANS_PAGE } from '@plot/core/copy/plansPage.js';
import { APP_SHELL } from '@plot/core/copy/appShell.js';
import { FREE_CUSTOM_LIST_CAP, isPremiumProfile } from '@plot/core/premium.js';
import { SETTINGS_SECTIONS, searchSettingsSections, settingsSelectionSummary } from '@plot/core/settings.js';
import { THEME_FAMILIES, THEME_MODES, isPremiumFamily, type ThemeFamily } from '@plot/core/themes.js';
import { useState, useEffect, useMemo, useCallback } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity, Image,
  Modal, StyleSheet, Platform, Linking, Alert,
} from 'react-native';
import { AUTH_PAGE } from '@plot/core/copy/authPage.js';
import { TextInput } from '../../components/TextInput';
import GlassHeader, { useGlassOnScroll } from '../../components/GlassHeader';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path, Polyline, Circle, Rect, Line } from 'react-native-svg';
import { ICON_PATHS } from '@plot/core/icons.js';
import { IconChevronRight, IconClose, IconCheck } from '../../components/icons';
import PageSheet from '../../components/PageSheet';
import Button, { TextLink } from '../../components/Button';
import SearchField from '../../components/SearchField';
import Chip, { ChipRow } from '../../components/Chip';
import Waiting from '../../components/Waiting';
import Toggle from '../../components/Toggle';
import { useDialog } from '../../components/Dialog';
import { useFocusEffect, useLocalSearchParams, usePathname, useRouter, type Href } from 'expo-router';
import { submitFeedback } from '@plot/core/feedback.js';
import { supabase } from '../../lib/supabase';
import { signOutOfPlot } from '../../lib/signOut';
import { tmdb, setTmdbRegion } from '../../lib/tmdb';
import { IANA_TIMEZONES } from '@plot/core/timezones.js';
import { REGIONS, DEFAULT_REGION, regionName } from '@plot/core/regions.js';
import { localDateStr, setUserTimezone } from '@plot/core/date.js';
import { useAppData } from '../../contexts/AppDataContext';
import { useFollowRequests } from '../../hooks/useFollowRequests';
import ScreenHeaderBar from '../../components/ScreenHeaderBar';
import ConfirmPhraseModal from '../../components/ConfirmPhraseModal';
import { track, EVENTS } from '../../lib/analytics';
import { deleteAccountAndSignOut } from '@plot/core/deleteAccount.js';
import { clearWatchHistory, clearSavedAndWatching } from '@plot/core/userMedia.js';
import { updateProfile } from '@plot/core/profile.js';
import { loadLifecycleEmails, setLifecycleEmails } from '@plot/core/lifecycleEmailsStore.js';
import { TAB_BAR_CLEARANCE } from '../../lib/tabBar';
import { useAccessibilityTextSize } from '../../lib/a11y';
import { Palette, fontFamily, fontSize, spacing, radii } from '../../lib/tokens';
import { edgeFunctionUrl } from '@plot/core/functions.js';
import { fetchUserDataExport } from '@plot/core/exportData.js';
import { shareDataExport, type ExportFormat } from '../../lib/shareDataExport';
import { pickAndUploadAvatar, removeAvatar } from '../../lib/avatar';
import { SETTINGS_VIEW } from '@plot/core/copy/settingsView.js';
import { IMPORT_VIEW } from '@plot/core/copy/importView.js';
import { IMPORT_ENTRY_POINTS, createImportReporter } from '@plot/core/importPipeline.js';
import { LETTERBOXD_IMPORT_ABANDON } from '@plot/core/letterboxdImportPrompt.js';
import { clearLetterboxdImport, readLetterboxdImportPrompt } from '../../lib/letterboxdImportPrompt';
import { PEOPLE } from '@plot/core/copy/people.js';
import { PREMIUM_ALERTS } from '@plot/core/copy/premiumAlerts.js';
import { usePeopleFollows } from '@plot/core/usePeopleFollows.js';
import { useMyAlerts } from '@plot/core/usePremiumAlerts.js';
import { useStreamingAlertsSwitch, useMutedFilms } from '@plot/core/useStreamingAlerts.js';
import { usePushAlerts } from '@plot/core/usePushAlerts.js';
import { PUSH_ALERTS } from '@plot/core/copy/pushAlerts.js';
import { registerPushToken } from '../../lib/pushNotifications';
import { STREAMING_ALERTS } from '@plot/core/copy/streamingAlerts.js';
import { EPISODE_ALERTS } from '@plot/core/copy/episodeAlerts.js';
import { useEpisodeAlertSettings } from '@plot/core/useEpisodeAlertSettings.js';
import {
  CUSTOM_LOOKS_ENABLED, FOLLOWS_ENABLED,
  PERSON_ALERTS_ENABLED, PUBLIC_PROFILES_ENABLED, SEASON_READY_ALERTS_ENABLED,
} from '@plot/core/features.js';
import { MODERATION } from '@plot/core/copy/moderation.js';
import { useBlocks } from '@plot/core/useBlocks.js';
import { COMMON } from '@plot/core/copy/common.js';
import { DISCOVER_VIEW } from '@plot/core/copy/discoverView.js';
import { AVATAR_MAX_MB, isScreenedTextError } from '@plot/core/profileFields.js';
import { PROFILE_PRIVACY } from '@plot/core/copy/profilePrivacy.js';
import { useWatchlistVisibility } from '@plot/core/watchlistVisibility.js';
import { SHOW_SHARED_LISTS } from '../../lib/launchFeatures';
import { buildCalendarEvents } from '@plot/core/calendar.js';
import { generateICS } from '@plot/core/ics.js';
import { shareCalendarFile } from '../../lib/shareCalendarFile';

// UUID token for the private calendar feed. Uses native crypto when the RN
// runtime provides it, else an RFC4122-shaped Math.random fallback (RN has no
// Web Crypto by default). The token is validated server-side; it just needs to
// be unique and unguessable enough for a private feed link.
function generateCalendarToken(): string {
  const g = globalThis as any;
  if (g.crypto?.randomUUID) { try { return g.crypto.randomUUID(); } catch { /* fall through */ } }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}
import { useTheme } from '../../contexts/ThemeContext';
import ImportHistoryModal from '../../components/ImportHistoryModal';
import ThemeChip from '../../components/ThemeChip';
import UpgradeSheet from '../../components/UpgradeSheet';
import { usePremiumCheckout } from '../../lib/usePremiumCheckout';
import { useFreePlan } from '@plot/core/useFreePlan.js';
import { planDate } from '@plot/core/freeType.js';
import { FREE_PLAN } from '@plot/core/copy/freePlan.js';
import { FreePlanChangeSheet } from '../../components/FreePlanChoice';
import { useBillingStatus, useCardTrialOffered } from '@plot/core/useBillingStatus.js';
import { EmptyNote } from '../../components/EmptyState';

const A = SETTINGS_VIEW.appearance;

const FEEDBACK_TYPES = [
  { id: 'bug',     label: SETTINGS_VIEW.feedback.bugReportLabel },
  { id: 'feature', label: SETTINGS_VIEW.feedback.featureRequestLabel },
  { id: 'general', label: SETTINGS_VIEW.feedback.generalFeedbackLabel },
];

function fmtTz(tz: string) {
  return tz.replace(/_/g, ' ').replace(/\//g, ' / ');
}

// ── Chevron icon ──────────────────────────────────────────────────────
function Chevron() {
  const { colors } = useTheme();
  return (
    <IconChevronRight size={14} color={colors.textMuted} strokeWidth={2.5} />
  );
}

// The action word at the end of a row (Edit, Manage, Remove). The row itself
// is the button, so the word takes no touches of its own and stays out of the
// screen reader's way; the row's label already says what a press does.
function RowAction({ label, muted = false }: { label: string; muted?: boolean }) {
  return (
    <View style={{ pointerEvents: 'none' }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <TextLink label={label} onPress={() => {}} tone={muted ? undefined : 'accent'} quiet={muted} style={{ minHeight: 0 }} />
    </View>
  );
}

// ── Settings row ──────────────────────────────────────────────────────
function SettingsRow({
  icon, label, description, value, onPress, danger = false, trailing, edit = false, accessibilityLabel,
}: {
  icon: React.ReactNode;
  label: string;
  description?: string;
  value?: string;
  onPress?: () => void;
  danger?: boolean;
  trailing?: React.ReactNode;
  /** Preference row: the saved value sits under the label, and the action is Edit. */
  edit?: boolean;
  accessibilityLabel?: string;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const valueBelow = !!edit && !!value;
  const inlineValue = !valueBelow && !!value;
  // At the accessibility text sizes a trailing value, word or control moves under
  // the label, as iOS lists do, so the label keeps the row's width instead of
  // wrapping a letter a line. A bare chevron stays at the end.
  const stacked = useAccessibilityTextSize() && (inlineValue || edit || !!trailing);
  return (
    <TouchableOpacity
      style={[styles.row, stacked && styles.rowStacked]}
      onPress={onPress}
      activeOpacity={onPress ? 0.7 : 1}
      disabled={!onPress}
      // A row with no action of its own is not one VoiceOver element, or it
      // would swallow its trailing control (a switch, the theme radios).
      accessible={!!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={accessibilityLabel ?? (edit ? SETTINGS_VIEW.page.editSetting(label) : label)}
    >
      {icon ? <View style={[styles.rowIcon, danger && styles.rowIconDanger]}>{icon}</View> : null}
      <View style={{ flex: 1 }}>
        <Text style={[styles.rowLabel, danger && styles.rowLabelDanger]}>{label}</Text>
        {description ? <Text style={styles.rowDescription}>{description}</Text> : null}
        {valueBelow ? <Text style={styles.rowValueBelow}>{value}</Text> : null}
      </View>
      <View style={[styles.rowRight, stacked && styles.rowRightStacked, stacked && !!icon && styles.rowRightUnderLabel]}>
        {inlineValue ? <Text style={[styles.rowValue, stacked && styles.rowValueStacked]} numberOfLines={stacked ? undefined : 1}>{value}</Text> : null}
        {edit ? <RowAction label={COMMON.edit} /> : (trailing ?? (onPress ? <Chevron /> : null))}
      </View>
    </TouchableOpacity>
  );
}

// ── Settings group ────────────────────────────────────────────────────
function SettingsGroup({ title, children }: { title?: string; children: React.ReactNode }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  return (
    <View style={styles.group}>
      {title ? <Text style={styles.groupTitle}>{title}</Text> : null}
      <View style={styles.groupCard}>{children}</View>
    </View>
  );
}

function PeopleFollowSettings({ userId, isPremium }: { userId: string | null; isPremium: boolean }) {
  const router = useRouter();
  const people = usePeopleFollows(userId);
  const alerts = useMyAlerts(SEASON_READY_ALERTS_ENABLED ? userId : null);
  const [busy, setBusy] = useState(false);
  if (!userId || (SEASON_READY_ALERTS_ENABLED && alerts.loading) || people.loading) return null;
  const showPeople = FOLLOWS_ENABLED && (isPremium || people.follows.length > 0);
  if (!showPeople && alerts.shows.length === 0) return null;
  const remove = async (id: number) => {
    setBusy(true);
    await alerts.removeShow(id);
    setBusy(false);
  };
  return (
    <>
      {showPeople && (
        <SettingsGroup>
          <SettingsRow
            icon={null}
            label={PEOPLE.settings.label}
            description={PEOPLE.settings.count(people.follows.length)}
            trailing={<RowAction label={PEOPLE.settings.manage} />}
            onPress={() => router.push('/(app)/your-people' as Href)}
          />
        </SettingsGroup>
      )}
      {alerts.shows.length > 0 && (
        <SettingsGroup title={PREMIUM_ALERTS.settings.shows}>
          {!isPremium && <SettingsRow icon={null} label={PREMIUM_ALERTS.settings.lapsed} />}
          {alerts.shows.map(show => (
            <SettingsRow
              key={show.tmdb_id}
              icon={null}
              label={show.title}
              trailing={<RowAction label={PREMIUM_ALERTS.settings.remove} />}
              onPress={busy ? undefined : () => { void remove(show.tmdb_id); }}
            />
          ))}
        </SettingsGroup>
      )}
    </>
  );
}

// Settings > Viewing: where to manage streaming alerts. One switch for the whole
// thing and the films someone has muted, each with a way to turn it back on.
// Mirrors apps/web/src/components/StreamingAlertsSettings.jsx. Free for
// everyone: the alerts are automatic for films on the watchlist, so there is
// nothing to opt in to, only this to opt out of. Logic and copy are shared
// (@plot/core useStreamingAlerts.js, copy/streamingAlerts.js).
function StreamingAlertsSettings({ userId }: { userId: string | null }) {
  const S = STREAMING_ALERTS.settings;
  const all = useStreamingAlertsSwitch(userId);
  if (!userId || all.loading) return null;
  return (
    <>
      <SettingsRow
        icon={null}
        label={S.switchLabel}
        description={S.switchHint}
        trailing={<Toggle value={all.on} onValueChange={(next) => { void all.setOn(next); }} disabled={all.busy} accessibilityLabel={S.switchLabel} />}
      />
      {all.error ? <SettingsRow icon={null} label={STREAMING_ALERTS.error} /> : null}
    </>
  );
}

// The films someone has muted, each with a way to turn it back on. Its own
// group, under the one Alerts group that holds the switches.
function MutedFilmsSettings({ userId }: { userId: string | null }) {
  const S = STREAMING_ALERTS.settings;
  const { films, loading, unmute } = useMutedFilms(userId);
  const [busy, setBusy] = useState(false);
  if (!userId || loading || films.length === 0) return null;
  const turnOn = async (id: number) => {
    setBusy(true);
    await unmute(id);
    setBusy(false);
  };
  return (
    <SettingsGroup title={S.muted}>
      {films.map(film => (
        <SettingsRow
          key={film.tmdb_id}
          icon={null}
          label={film.title}
          accessibilityLabel={S.unmuteLabel(film.title)}
          trailing={<RowAction label={S.unmute} />}
          onPress={busy ? undefined : () => { void turnOn(film.tmdb_id); }}
        />
      ))}
    </SettingsGroup>
  );
}

// Settings > Viewing: the two Episode alerts switches for every show. Mirrors
// apps/web/src/components/EpisodeAlertsSettings.jsx; logic and copy are shared
// (@plot/core useEpisodeAlertSettings.js, copy/episodeAlerts.js).
function EpisodeAlertsSettings({ userId }: { userId: string | null }) {
  const S = EPISODE_ALERTS.settings;
  const alerts = useEpisodeAlertSettings(userId);
  // "Episode alerts on my phone" repeats what the first switch and Push
  // notifications already say (Savannah, 29 Dec 2026), so it is not drawn for
  // the usual case, where it is on. It stays for anyone who has it off, and for
  // the rest of this visit once seen, so it can be turned back on and does not
  // vanish under a finger. The stored choice is untouched.
  const [phoneRow, setPhoneRow] = useState(false);
  if (userId && !alerts.loading && !alerts.unread && !alerts.phone && !phoneRow) setPhoneRow(true);
  if (!userId || alerts.loading) return null;
  const change = async (setting: 'in_app' | 'phone', on: boolean) => {
    const ok = await (setting === 'in_app' ? alerts.setInApp(on) : alerts.setPhone(on));
    if (ok) track(EVENTS.EPISODE_ALERT_SETTING_CHANGED, { setting, on });
    else track(EVENTS.ACTION_FAILED, { action: 'episode_alert_setting' });
  };
  // A push follows the in-app notification, so with that off there is nothing to push.
  const phoneBlocked = !alerts.inApp;
  return (
    <>
      <SettingsRow
        icon={null}
        label={S.inAppLabel}
        trailing={<Toggle value={alerts.inApp} onValueChange={(next) => { void change('in_app', next); }} disabled={alerts.busy || alerts.unread} accessibilityLabel={S.inAppLabel} />}
      />
      {phoneRow ? (
      <SettingsRow
        icon={null}
        label={S.phoneLabel}
        description={phoneBlocked ? S.phoneNeedsInApp : undefined}
        trailing={<Toggle value={alerts.phone && !phoneBlocked} onValueChange={(next) => { void change('phone', next); }} disabled={alerts.busy || alerts.unread || phoneBlocked} accessibilityLabel={S.phoneLabel} />}
      />
      ) : null}
      {alerts.error ? <SettingsRow icon={null} label={EPISODE_ALERTS.error} /> : null}
    </>
  );
}

function PushAlertsSettings({ userId }: { userId: string | null }) {
  const { confirm, notify, dialog } = useDialog();
  const push = usePushAlerts(userId);
  const [busy, setBusy] = useState(false);
  const [devices, setDevices] = useState(0);
  useEffect(() => {
    if (!userId) return;
    void supabase.from('push_tokens').select('token', { count: 'exact', head: true })
      .eq('user_id', userId).is('disabled_at', null)
      .then(({ count }) => setDevices(count ?? 0));
  }, [userId, push.enabled]);

  const enable = async () => {
    if (!(await confirm({ title: PUSH_ALERTS.permissionTitle, message: PUSH_ALERTS.permissionBody, confirmLabel: PUSH_ALERTS.permissionYes, cancelLabel: PUSH_ALERTS.permissionNo }))) return;
    setBusy(true);
    try {
      const registration = await registerPushToken(true);
      if (registration !== 'ok') {
        notify(registration === 'denied' ? PUSH_ALERTS.permissionDenied
          : registration === 'in_use' ? PUSH_ALERTS.inUse : PUSH_ALERTS.permissionUnavailable);
        return;
      }
      const result = await push.setEnabled(true);
      if (result.error) notify(PUSH_ALERTS.error);
      else setDevices(d => Math.max(d, 1));
    } catch {
      notify(PUSH_ALERTS.error);
    } finally { setBusy(false); }
  };
  const disable = async () => {
    setBusy(true);
    const result = await push.setEnabled(false);
    if (result.error) notify(PUSH_ALERTS.error);
    setBusy(false);
  };
  return (
    <>
      <SettingsGroup title={PUSH_ALERTS.settingsTitle}>
        <SettingsRow
          icon={null}
          label={PUSH_ALERTS.settingsTitle}
          description={push.enabled ? PUSH_ALERTS.settingsDevices(devices) : PUSH_ALERTS.settingsHint}
          trailing={<Toggle value={push.enabled} onValueChange={() => { void (push.enabled ? disable() : enable()); }} disabled={busy || push.busy || push.loading} accessibilityLabel={PUSH_ALERTS.settingsTitle} />}
        />
        {push.error ? <SettingsRow icon={null} label={PUSH_ALERTS.error} /> : null}
      </SettingsGroup>
      {dialog}
    </>
  );
}

// For a free account that has picked what it keeps: what that is, and Change.
// A change is allowed once every 30 days; before that the row says from when.
// Nothing for anyone else. Web's counterpart is FreePlanSetting.jsx.
function FreePlanSettings({ userId, isPremium }: { userId: string | null; isPremium: boolean | null }) {
  const { access, plan, choose } = useFreePlan({ userId, isPremium, source: 'settings' });
  const [open, setOpen] = useState(false);
  const kept = access.freeType as 'screen' | 'books' | 'games' | 'anime' | null;
  if (!kept || !plan) return null;
  const from = planDate(plan.canChangeAt);
  return (
    <SettingsGroup title={FREE_PLAN.settings.label}>
      <SettingsRow
        icon={null}
        label={FREE_PLAN.settings.keeps(FREE_PLAN.names[kept])}
        description={!plan.canChange && from ? FREE_PLAN.settings.changeFrom(from) : undefined}
        onPress={plan.canChange ? () => setOpen(true) : undefined}
        trailing={plan.canChange ? <RowAction label={FREE_PLAN.settings.change} /> : undefined}
      />
      {open && <FreePlanChangeSheet current={kept} onChange={(type) => choose(type, { change: true })} onClose={() => setOpen(false)} />}
    </SettingsGroup>
  );
}

// The Premium summary in Settings. Upgrade opens Stripe Checkout in the browser once checkout is open.
/** Cancel, payment method and invoices live in Stripe's portal, in the phone's browser. */
function ManageSubscription({ userId }: { userId: string | null }) {
  const { colors } = useTheme();
  const billing = useBillingStatus(userId ?? undefined);
  const checkout = usePremiumCheckout(true);
  if (!checkout.allowed || !billing?.canManage) return null;
  return (
    <SettingsGroup title={SETTINGS_VIEW.premium.groupTitle}>
      <Text style={{ color: colors.textSecondary }}>
        {billing.status === 'past_due' || billing.status === 'unpaid' ? SETTINGS_VIEW.premium.paymentNeedsAttention
          : billing.cancelAtPeriodEnd ? SETTINGS_VIEW.premium.cancellationScheduled
          : SETTINGS_VIEW.billing.portalHint}
      </Text>
      <SettingsRow icon={null} label={checkout.busy ? SETTINGS_VIEW.premium.opening : SETTINGS_VIEW.premium.manageSubscription}
        onPress={() => { void checkout.openPortal(); }} />
      {!!checkout.error && <Text style={{ color: colors.textSecondary }} accessibilityRole="alert">{checkout.error}</Text>}
    </SettingsGroup>
  );
}

// Open state lives in the screen, so Go Premium and the Compare links can open
// it while Billing is already showing (it used to read the flag only on mount).
function PremiumPreview({ expanded, setExpanded }: { expanded: boolean; setExpanded: (open: boolean) => void }) {
  const { colors } = useTheme();
  const checkout = usePremiumCheckout(expanded);
  // No trial sentence once the 14 days of everything are on.
  const cardTrial = useCardTrialOffered(useAppData().userId);
  return (
    <SettingsGroup title={SETTINGS_VIEW.premium.groupTitle}>
      <SettingsRow icon={null} label={PLANS_PAGE.previewAction}
        onPress={() => setExpanded(!expanded)} />
      {expanded && <View style={{ padding: spacing.md, gap: spacing.md }}>
        <Text style={{ color: colors.textPrimary }}>{PLANS_PAGE.lede}</Text>
        <Text style={{ color: colors.textPrimary, fontFamily: fontFamily.sansMedium }}>{PLANS_PAGE.free.name}</Text>
        {PLANS_PAGE.freeFeatures.filter(f => SHOW_SHARED_LISTS || f.id !== 'participation').map(feature => <Text key={feature.id} style={{ color: colors.textSecondary }}>
          {feature.label}
        </Text>)}
        <Text style={{ color: colors.textSecondary }}>{PLANS_PAGE.customLists(FREE_CUSTOM_LIST_CAP)}</Text>
        <Text style={{ color: colors.textPrimary, fontFamily: fontFamily.sansMedium }}>{PLANS_PAGE.premium.name}</Text>
        {/* The price only where the app may link out to buy (the US storefront).
            Elsewhere the app shows no price at all (App Review notes, PREMIUM);
            it was still printed here on an Australian storefront (seen on a
            simulator, 22 Dec 2026). */}
        {checkout.allowed && <Text style={{ color: colors.textPrimary }}>{PLANS_PAGE.premium.priceTerms}</Text>}
        {checkout.allowed && cardTrial && <Text style={{ color: colors.textSecondary }}>{PLANS_PAGE.premium.trialNote}</Text>}
        {/* Still inside their 14 days and never subscribed: the first charge waits for the day they end. */}
        {checkout.allowed && !cardTrial && !!checkout.freeDaysUntil && <Text style={{ color: colors.textSecondary }}>{PLANS_PAGE.premium.freeDaysNote(planDate(checkout.freeDaysUntil))}</Text>}
        {PLANS_PAGE.premiumFeatures.filter(f => f.id !== 'watchTogether' && (SHOW_SHARED_LISTS || f.id !== 'collaborativeLists')).map(feature => <View key={feature.id} style={{ gap: spacing.xs }}>
          <Text style={{ color: colors.textPrimary }}>{feature.label}</Text>
          <Text style={{ color: colors.textSecondary }}>{feature.description}</Text>
          {('pendingValidation' in feature && feature.pendingValidation) ? (
            <Text style={{ color: colors.textMuted }}>{PLANS_PAGE.pendingValidation}</Text>
          ) : null}
        </View>)}
        <Text style={{ color: colors.textSecondary }}>{PLANS_PAGE.premium.availability}</Text>
        {checkout.allowed && (
          <>
            <SettingsRow icon={null} label={checkout.label}
              onPress={() => { if (checkout.closed) checkout.joinWaitlist(); else void checkout.start('monthly'); }} />
            {!!checkout.error && <Text style={{ color: colors.textSecondary }} accessibilityRole="alert">{checkout.error}</Text>}
          </>
        )}
      </View>}
    </SettingsGroup>
  );
}

// ── Blocked accounts ──────────────────────────────────────────────────
/**
 * Guideline 1.2 asks for a visible list of blocked accounts, not just the act of
 * blocking: a block you cannot find again is a block you cannot undo.
 *
 * This renders identity for accounts every other path deliberately hides from
 * the viewer, which is why useBlocks reads through the list_blocked_users RPC
 * rather than selecting a table.
 */
function BlockedAccounts({ viewerId }: { viewerId?: string | null }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { blocked, loading, busy, unblock } = useBlocks(viewerId);

  if (loading) return null;

  return (
    <SettingsGroup title={MODERATION.blockedTitle}>
      {blocked.length === 0 ? (
        <View style={styles.row}>
          <Text style={styles.rowValue}>{MODERATION.blockedEmpty}</Text>
        </View>
      ) : (
        blocked.map((account: { id: string; username: string; display_name: string | null }) => (
          <View key={account.id} style={styles.row}>
            <Text style={styles.rowLabel} numberOfLines={1}>
              {account.display_name || account.username}
              <Text style={styles.rowValue}>{`  @${account.username}`}</Text>
            </Text>
            <TextLink tone="accent" label={MODERATION.unblockAction} onPress={() => { void unblock(account.id); }} disabled={busy} accessibilityLabel={`${MODERATION.unblockAction} ${account.username}`} />
          </View>
        ))
      )}
    </SettingsGroup>
  );
}

// ── Region picker modal ───────────────────────────────────────────────
function RegionModal({ current, onSave, onClose }: { current: string; onSave: (c: string) => void; onClose: () => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [chosen, setChosen] = useState(current);
  const [saving, setSaving] = useState(false);
  return (
    <PageSheet
      title={SETTINGS_VIEW.page.regionLabel}
      onClose={onClose}
      onSave={async () => { setSaving(true); await onSave(chosen); }}
      changed={chosen !== current}
      saving={saving}
    >
        <ScrollView contentContainerStyle={styles.regionGrid}>
          {REGIONS.map(r => (
            <TouchableOpacity
              key={r.code}
              style={[styles.regionCard, chosen === r.code && styles.regionCardActive]}
              onPress={() => setChosen(r.code)}
              activeOpacity={0.7}
              accessibilityRole="radio"
              accessibilityState={{ checked: chosen === r.code }}
            >
              <Text style={[styles.regionCardText, chosen === r.code && styles.regionCardTextActive]}>{r.name}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
    </PageSheet>
  );
}

// ── Timezone picker modal ─────────────────────────────────────────────
function TimezoneModal({ current, onSave, onClose }: { current: string; onSave: (tz: string) => void; onClose: () => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [query,  setQuery]  = useState('');
  const [chosen, setChosen] = useState(current);
  const [saving, setSaving] = useState(false);

  const deviceTz = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { return null; } })();
  const filtered = query.trim() ? IANA_TIMEZONES.filter(tz => tz.toLowerCase().includes(query.toLowerCase())) : IANA_TIMEZONES;

  return (
    <PageSheet
      title={SETTINGS_VIEW.page.timezoneLabel}
      onClose={onClose}
      onSave={async () => { setSaving(true); await onSave(chosen); }}
      canSave={!!chosen}
      changed={chosen !== current}
      saving={saving}
    >
        <View style={styles.modalSearchWrap}>
          <SearchField value={query} onChangeText={setQuery} placeholder={SETTINGS_VIEW.timezone.searchPlaceholder} />
        </View>
        <ScrollView style={{ flex: 1 }}>
          {!query && deviceTz && deviceTz !== chosen && (
            <TouchableOpacity style={[styles.tzRow, styles.tzRowDevice]} onPress={() => setChosen(deviceTz)} accessibilityRole="button">
              <Text style={styles.tzRowDeviceText}>{SETTINGS_VIEW.timezone.useDevice(fmtTz(deviceTz))}</Text>
            </TouchableOpacity>
          )}
          {filtered.map(tz => (
            <TouchableOpacity
              key={tz}
              style={[styles.tzRow, chosen === tz && styles.tzRowActive]}
              onPress={() => setChosen(tz)}
              activeOpacity={0.7}
              accessibilityRole="radio"
              accessibilityState={{ checked: chosen === tz }}
            >
              <Text style={[styles.tzRowText, chosen === tz && styles.tzRowTextActive]}>{fmtTz(tz)}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
    </PageSheet>
  );
}

// ── Provider picker modal ─────────────────────────────────────────────
function ProviderModal({
  title, region, selected, channelsOnly = false, onSave, onClose,
}: {
  title: string;
  region: string;
  selected: any[];
  channelsOnly?: boolean;
  onSave: (providers: any[]) => void;
  onClose: () => void;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [all,     setAll]     = useState<any[]>([]);
  const [chosen,  setChosen]  = useState<number[]>(selected.map(p => p.id));
  const [search,  setSearch]  = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fn = channelsOnly
      ? () => tmdb.getChannelProviders(region)
      : () => tmdb.getWatchProvidersForRegion('tv', region);
    fn().then((data: any) => {
      const results = channelsOnly ? data : (data?.results || []).sort((a: any, b: any) => a.display_priority - b.display_priority).slice(0, 30);
      setAll(results || []);
      setLoading(false);
    });
  }, [region, channelsOnly]);

  const toggle = (id: number) => {
    const next = chosen.includes(id) ? chosen.filter(i => i !== id) : [...chosen, id];
    setChosen(next);
  };
  // Nothing is kept until Save: the picks are a draft while the sheet is open.
  // A pick that is not in the loaded list (another region's service) is kept
  // as it was rather than dropped.
  const initialIds = selected.map(p => p.id);
  const dirty = chosen.length !== initialIds.length || chosen.some(id => !initialIds.includes(id));
  const save = () => {
    const loaded = all
      .filter((p: any) => chosen.includes(p.provider_id))
      .map((p: any) => ({ id: p.provider_id, name: p.provider_name, logo_path: p.logo_path }));
    const kept = selected.filter(p => chosen.includes(p.id) && !loaded.some(l => l.id === p.id));
    onSave([...kept, ...loaded]);
    onClose();
  };

  const visible = search.trim()
    ? all.filter((p: any) => p.provider_name.toLowerCase().includes(search.toLowerCase()))
    : all;

  return (
    <PageSheet title={title} onClose={onClose} onSave={save} canSave={!loading} changed={dirty}>
        <View style={styles.modalSearchWrap}>
          <SearchField value={search} onChangeText={setSearch} placeholder="Search…" />
        </View>
        {loading ? (
          <Waiting />
        ) : (
          <ScrollView contentContainerStyle={styles.providerGrid}>
            {visible.map((p: any) => {
              const isChosen = chosen.includes(p.provider_id);
              const logo = p.logo_path ? `https://image.tmdb.org/t/p/w92${p.logo_path}` : null;
              return (
                <TouchableOpacity
                  key={p.provider_id}
                  style={[styles.providerCard, isChosen && styles.providerCardActive]}
                  onPress={() => toggle(p.provider_id)}
                  activeOpacity={0.7}
                  accessibilityRole="checkbox"
                  accessibilityLabel={p.provider_name}
                  accessibilityState={{ checked: isChosen }}
                >
                  {logo
                    ? <Image source={{ uri: logo }} style={styles.providerLogo} resizeMode="contain" />
                    : <View style={styles.providerLogoFallback}><Text style={{ fontSize: 10, color: colors.textMuted }}>{p.provider_name.slice(0, 2)}</Text></View>
                  }
                  <Text style={styles.providerName} numberOfLines={2}>{p.provider_name}</Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        )}
    </PageSheet>
  );
}

// ── Name edit modal ─────────────────────────────────────────────────────
function NameModal({ current, onSave, onClose }: { current: string; onSave: (name: string) => Promise<void>; onClose: () => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [value,  setValue]  = useState(current);
  const [saving, setSaving] = useState(false);
  const [error,  setError]  = useState<string | null>(null);

  const dirty = value.trim() !== current.trim();

  const handleSave = async () => {
    const next = value.trim();
    if (!next) { setError(SETTINGS_VIEW.errors.enterAName); return; }
    if (next.length > 50) { setError('Keep it under 50 characters.'); return; }
    setSaving(true);
    setError(null);
    try {
      await onSave(next);
      onClose();
    } catch (e: any) {
      setError(isScreenedTextError(e) ? MODERATION.textNotAllowed : (e?.message || SETTINGS_VIEW.errors.couldNotUpdateName));
    } finally {
      setSaving(false);
    }
  };

  return (
    <PageSheet title="Name" onClose={onClose} onSave={handleSave} changed={dirty} saving={saving}>
        <View style={styles.modalSearchWrap}>
          <TextInput
            style={styles.modalSearchInput}
            placeholder="Your name"
            placeholderTextColor={colors.textMuted}
            value={value}
            onChangeText={(t) => { setValue(t); if (error) setError(null); }}
            maxLength={50}
            autoFocus
          />
          {error && <Text style={{ color: colors.danger, fontSize: fontSize.xs, marginTop: spacing.xs }}>{error}</Text>}
        </View>
    </PageSheet>
  );
}

// ── Feedback modal ────────────────────────────────────────────────────
// ── Genre picker modal ─────────────────────────────────────────────────
function GenreModal({ selected, onSave, onClose }: { selected: string[]; onSave: (names: string[]) => void; onClose: () => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [all,     setAll]     = useState<{ id: number; name: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [chosen,  setChosen]  = useState<number[]>([]);
  const [loadError, setLoadError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  // Snapshot the profile's genre names once, at open. The parent passes
  // `profile?.genres || []`, so for anyone with no genres saved that prop is a
  // fresh array on every render; depending on it re-ran this fetch in a loop
  // against the rate-limited proxy, because each setAll triggered a re-render
  // that minted another array. The modal owns the selection after mount anyway.
  const [initialSelected] = useState(selected);

  // An empty list means the load failed rather than "no genres" — fetchFromTMDB
  // collapses proxy errors to null, and TMDB always has genres.
  useEffect(() => {
    let cancelled = false;
    tmdb.getGenres().then((list: { id: number; name: string }[]) => {
      if (cancelled) return;
      setAll(list || []);
      setChosen((list || []).filter(g => initialSelected.includes(g.name)).map(g => g.id));
      setLoadError(!list?.length);
      setLoading(false);
    }).catch(() => {
      if (cancelled) return;
      setLoadError(true);
      setLoading(false);
    });
    return () => { cancelled = true; };
    // initialSelected is a mount-time snapshot, so it never changes identity.
  }, [attempt, initialSelected]);

  const toggle = (id: number) => {
    const next = chosen.includes(id) ? chosen.filter(i => i !== id) : [...chosen, id];
    setChosen(next);
  };
  // Nothing is kept until Save: the picks are a draft while the sheet is open.
  const chosenNames = all.filter(g => chosen.includes(g.id)).map(g => g.name);
  const knownInitial = initialSelected.filter(n => all.some(g => g.name === n));
  const dirty = chosenNames.length !== knownInitial.length || chosenNames.some(n => !knownInitial.includes(n));
  const save = () => { onSave(chosenNames); onClose(); };

  return (
    <PageSheet title={SETTINGS_VIEW.integrations.genresLabel} onClose={onClose} onSave={save} canSave={!loading && !loadError} changed={dirty}>
        {loading ? (
          <Waiting />
        ) : loadError ? (
          <View style={styles.genreErrorWrap}>
            <Text style={styles.genreErrorText}>{SETTINGS_VIEW.genres.loadError}</Text>
            <Button
              size="sm"
              label={SETTINGS_VIEW.genres.tryAgain}
              onPress={() => { setLoading(true); setLoadError(false); setAttempt(n => n + 1); }}
              style={styles.centeredButton}
            />
          </View>
        ) : (
          <ScrollView contentContainerStyle={styles.regionGrid}>
            {all.map(g => {
              const active = chosen.includes(g.id);
              return (
                <TouchableOpacity
                  key={g.id}
                  style={[styles.regionCard, active && styles.regionCardActive]}
                  onPress={() => toggle(g.id)}
                  activeOpacity={0.7}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: active }}
                >
                  <Text style={[styles.regionCardText, active && styles.regionCardTextActive]}>{g.name}</Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        )}
    </PageSheet>
  );
}

function FeedbackModal({ userId, userEmail, initialType, onClose }: { userId: string; userEmail: string; initialType: string; onClose: () => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [type,    setType]    = useState(initialType);
  const [message, setMessage] = useState('');
  const [status,  setStatus]  = useState<'idle' | 'submitting' | 'done' | 'error'>('idle');
  const pathname = usePathname();

  const handleSubmit = async () => {
    if (!message.trim()) return;
    setStatus('submitting');
    const { error } = await submitFeedback({ userId, userEmail, type, message, screen: pathname });
    setStatus(error ? 'error' : 'done');
    if (!error) track(EVENTS.FEEDBACK_SUBMITTED, { type, has_attachments: false });
  };

  return (
    <PageSheet title="Feedback" onClose={onClose}>
        {status === 'done' ? (
          <View style={styles.feedbackDone}>
            <View style={styles.feedbackDoneIcon}>
              <IconCheck size={22} color={colors.accent} strokeWidth={2.5} />
            </View>
            <Text style={styles.feedbackDoneTitle}>Thanks for your feedback!</Text>
            <Text style={styles.feedbackDoneBody}>We read every submission and use it to improve plot.</Text>
            <Button variant="primary" label="Done" onPress={onClose} style={[styles.centeredButton, { marginTop: spacing.lg }]} />
          </View>
        ) : (
          <ScrollView contentContainerStyle={{ padding: spacing.xl, gap: spacing.lg }}>
            <Text style={{ fontFamily: fontFamily.sans, fontSize: fontSize.sm, color: colors.textSecondary, lineHeight: 20 }}>
              Found a bug or have an idea? We'd love to hear it.
            </Text>
            <ChipRow>
              {FEEDBACK_TYPES.map(t => (
                <Chip key={t.id} size="sm" label={t.label} selected={type === t.id} onPress={() => setType(t.id)} accessibilityRole="radio" />
              ))}
            </ChipRow>
            <TextInput
              style={styles.feedbackInput}
              multiline
              numberOfLines={6}
              placeholder={
                type === 'bug' ? 'Describe what happened…' :
                type === 'feature' ? 'What would you like to see in Plot?' :
                'Share your thoughts…'
              }
              placeholderTextColor={colors.textMuted}
              value={message}
              onChangeText={t => setMessage(t.slice(0, 4000))}
              textAlignVertical="top"
            />
            {status === 'error' && (
              <Text style={{ color: colors.danger, fontFamily: fontFamily.sans, fontSize: fontSize.sm }}>
                {SETTINGS_VIEW.username.error}
              </Text>
            )}
            <Button
              variant="primary"
              label={status === 'submitting' ? 'Sending…' : 'Send Feedback'}
              onPress={handleSubmit}
              disabled={!message.trim() || status === 'submitting'}
            />
          </ScrollView>
        )}
    </PageSheet>
  );
}

// ── Main screen ───────────────────────────────────────────────────────
/** One list under Stage B, and the three small screens one tap in. */
const VIEW_BLOCKS: Record<SettingsView, string[]> = {
  front: ['alerts', 'watching', 'look', 'premiumRows', 'dataRow', 'calendar', 'export', 'emails', 'support'],
  profile: ['profileRows', 'privacy', 'blocked', 'reset'],
  legal: ['legal'],
  connections: ['imports'],
};
/** The section each block belongs to when the chips choose (Stage B off). */
const SECTION_OF: Record<string, string> = {
  profileRows: 'account', look: 'account', emails: 'account',
  privacy: 'privacy', blocked: 'privacy', export: 'privacy', reset: 'privacy',
  watching: 'viewing', alerts: 'viewing',
  calendar: 'connections', imports: 'connections',
  billing: 'billing', support: 'help', legal: 'help',
};
const SETTINGS_VIEW_TITLES: Record<SettingsView, string> = {
  front: SETTINGS_VIEW.page.title,
  profile: SETTINGS_VIEW.page.sections.account.title,
  legal: SETTINGS_STAGE_B.groups.legal,
  connections: SETTINGS_VIEW.page.sections.connections.title,
};

function LiveSettingsScreen({ view, onOpen, onDelete, onPremium, premiumRows }: LiveSettingsProps = {}) {
  // Stage B: the Customize Home sheet, opened by its row under Appearance.
  const [customizingHome, setCustomizingHome] = useState(false);
  const { colors, mode, family, setMode, setFamily } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const insets = useSafeAreaInsets();
  const glass = useGlassOnScroll();
  const router = useRouter();
  const { confirm, notify, choose, dialog } = useDialog();
  const { userId, user, profile, refreshProfile, watchlist, watching, premiumExtras, premiumLooks } = useAppData();
  // Premium's extras (the live calendar feed, following people): members and
  // the 14 days (core freeType.js premiumExtrasOn). The plan label and Billing
  // still read the membership itself.
  const extrasOn = premiumExtras === true;
  // Themes and the app icon: the same, plus the rule they followed before the
  // 14 days of everything begin on 1 Jan 2027 (core premiumLooksOn).
  const looksOn = premiumLooks === true;

  const [showProviders,  setShowProviders]  = useState(false);
  const [showGenres,     setShowGenres]     = useState(false);
  const [showName,       setShowName]       = useState(false);
  const [showRegion,     setShowRegion]     = useState(false);
  const [showTimezone,   setShowTimezone]   = useState(false);
  const { feedback: feedbackParam, premium: premiumParam, section: sectionParam, source: sourceParam } = useLocalSearchParams<{ feedback?: string; premium?: string; section?: string; source?: string }>();
  const [feedbackType,   setFeedbackType]   = useState<string | null>(null);
  const [premiumExpanded, setPremiumExpanded] = useState(premiumParam === '1');
  const [section, setSection] = useState(() => SETTINGS_SECTIONS.some(item => item.id === sectionParam) ? sectionParam! : 'account');
  const [query, setQuery] = useState('');
  const [themeUpgrade, setThemeUpgrade] = useState<string | null>(null);
  const [showLetterboxdImport, setShowLetterboxdImport] = useState(false);
  const [letterboxdPrompt, setLetterboxdPrompt] = useState(false);
  // Settings › Connections: a background import's leftovers to match, and
  // the source Home's "Try again" asked to open (?source=<id>).
  const [reviewJob, setReviewJob] = useState<{ id: string; user_id: string; source: string } | null>(null);
  const [openSource] = useState<string | null>(() => sourceParam || null);
  const [showDeleteAccount, setShowDeleteAccount] = useState(false);
  const [clearingHist,   setClearingHist]   = useState(false);
  const [clearingList,   setClearingList]   = useState(false);

  useEffect(() => {
    if (!feedbackParam || !FEEDBACK_TYPES.some(t => t.id === feedbackParam)) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setFeedbackType(feedbackParam);
    router.setParams({ feedback: undefined });
  }, [feedbackParam, router]);

  useEffect(() => {
    if (premiumParam !== '1') return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPremiumExpanded(true);
    setSection('billing');
    router.setParams({ premium: undefined });
  }, [premiumParam, router]);

  useEffect(() => {
    if (!sectionParam || !SETTINGS_SECTIONS.some(item => item.id === sectionParam)) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSection(sectionParam);
    setQuery('');
    router.setParams({ section: undefined, source: undefined });
  }, [sectionParam, router]);

  const providers     = profile?.streaming_providers || [];
  const genres        = profile?.genres || [];
  const region        = profile?.region || DEFAULT_REGION;
  const timezone      = profile?.timezone || '';
  const regionLabel   = regionName(region);

  const displayName = profile?.display_name || '';
  const username    = profile?.username || '';
  const isPublic    = !!profile?.is_public;
  const includeKidsContent = profile?.include_kids_content ?? true;
  // Follow requests are hidden with FOLLOWS_ENABLED, so they are not read either.
  const { count: requestCount } = useFollowRequests(FOLLOWS_ENABLED ? userId : null);
  const { visibility: watchlistVisibility, refresh: refreshWatchlistVisibility } = useWatchlistVisibility(userId, isPublic);
  // The choice is made on its own screen; re-read it on the way back.
  useFocusEffect(useCallback(() => { refreshWatchlistVisibility(); }, [refreshWatchlistVisibility]));
  const refreshLetterboxdPrompt = useCallback(() => {
    readLetterboxdImportPrompt(userId).then(prompt => setLetterboxdPrompt(!!prompt));
  }, [userId]);
  useEffect(() => { refreshLetterboxdPrompt(); }, [refreshLetterboxdPrompt]);
  useFocusEffect(useCallback(() => { refreshLetterboxdPrompt(); }, [refreshLetterboxdPrompt]));
  const dismissLetterboxdImport = useCallback(async () => {
    await clearLetterboxdImport(userId);
    setLetterboxdPrompt(false);
    createImportReporter({ entry: IMPORT_ENTRY_POINTS.IMPORT_PAGE }).abandoned(LETTERBOXD_IMPORT_ABANDON.DISMISSED);
  }, [userId]);

  const toggleVisibility = async () => {
    if (!userId) return;
    const { error } = await updateProfile({ userId, patch: { is_public: !isPublic } });
    if (error) { notify(COMMON.genericError); return; }
    track(EVENTS.PROFILE_VISIBILITY_CHANGED, { is_public: !isPublic });
    refreshProfile();
  };

  const toggleKidsContent = async () => {
    if (!userId) return;
    await updateProfile({ userId, patch: { include_kids_content: !includeKidsContent } });
    refreshProfile();
  };

  // ── Calendar ICS subscription ────────────────────────────────────
  const [localCalToken,      setLocalCalToken]      = useState<string | null>(null);
  const [generatingCalToken, setGeneratingCalToken] = useState(false);
  const [sharingIcs, setSharingIcs] = useState(false);
  const calendarToken = localCalToken ?? profile?.calendar_token ?? null;
  const calFeedUrl    = calendarToken ? edgeFunctionUrl('calendar-feed', { token: calendarToken }) : null;
  const calWebcalUrl  = calFeedUrl ? calFeedUrl.replace(/^https?:\/\//, 'webcal://') : null;

  const handleGenerateCalToken = async () => {
    if (!extrasOn || !userId || generatingCalToken) return;
    setGeneratingCalToken(true);
    const token = generateCalendarToken();
    const { error } = await updateProfile({ userId, patch: { calendar_token: token } });
    if (error) { notify('Something went wrong', 'Could not create your calendar link. Please try again.'); }
    else { track(EVENTS.CALENDAR_FEED_GENERATED, {}); setLocalCalToken(token); refreshProfile(); }
    setGeneratingCalToken(false);
  };

  const handleShareCalUrl = () => shareLink({
    url: calFeedUrl,
    text: 'Subscribe to my Plot calendar:',
    event: EVENTS.LIST_SHARED,
    eventProps: { kind: 'calendar_feed' },
  });

  const handleAddToCalendar = () => {
    if (calWebcalUrl) {
      Linking.openURL(calWebcalUrl).catch(() => {
        if (calFeedUrl) void Linking.openURL(calFeedUrl);
      });
    }
  };

  const handleRevokeCalToken = async () => {
    if (!(await confirm({
      title: SETTINGS_VIEW.confirm.revokeCalendarLinkTitle,
      message: SETTINGS_VIEW.confirm.revokeCalendarLinkMessage,
      confirmLabel: 'Revoke',
      cancelLabel: 'Cancel',
      destructive: true,
    }))) return;
    await updateProfile({ userId: userId!, patch: { calendar_token: null } });
    setLocalCalToken(null);
    refreshProfile();
  };

  const openCalendarMenu = async () => {
    const picked = await choose({
      title: 'Your calendar feed',
      message: SETTINGS_VIEW.calendarFeed.liveFeedPrivate,
      options: [
        { label: 'Add to Apple Calendar' },
        { label: 'Share / copy link' },
        { label: 'Revoke link', destructive: true },
      ],
    });
    if (picked === 0) handleAddToCalendar();
    else if (picked === 1) handleShareCalUrl();
    else if (picked === 2) void handleRevokeCalToken();
  };

  // Free accounts can see the row. The live URL stays on Premium, same gate
  // as automatic imports. Explore Premium opens the in-app preview.
  const openPremiumCalendarGate = async () => {
    const picked = await choose({
      title: SETTINGS_VIEW.calendarFeed.needsPremium,
      message: SETTINGS_VIEW.calendarFeed.needsPremiumMessage,
      options: [
        { label: SETTINGS_VIEW.premium.upgradeButton },
        ...(calendarToken ? [{ label: SETTINGS_VIEW.confirm.revoke, destructive: true }] : []),
      ],
    });
    if (picked === 0) setPremiumExpanded(true);
    else if (picked === 1) void handleRevokeCalToken();
  };

  const handleShareSnapshot = async () => {
    if (sharingIcs) return;
    if (watchlist.loading || watching.loading) {
      notify(SETTINGS_VIEW.calendarFeed.exportLabel, SETTINGS_VIEW.calendarFeed.loadingEvents);
      return;
    }
    if (watchlist.error || watching.error) {
      notify(SETTINGS_VIEW.calendarFeed.exportLabel, SETTINGS_VIEW.calendarFeed.shareFailed);
      return;
    }
    setSharingIcs(true);
    try {
      const events = await buildCalendarEvents({
        watchlist: watchlist.items ?? [],
        watching: watching.items ?? [],
        todayStr: localDateStr(),
        fetchTvDetails: (tmdbId: number) => tmdb.getTVDetails(tmdbId),
        fetchSeason: (tmdbId: number, seasonNumber: number) => tmdb.getSeason(tmdbId, seasonNumber),
      });
      if (!events.length) {
        notify(SETTINGS_VIEW.calendarFeed.exportLabel, SETTINGS_VIEW.calendarFeed.emptySnapshot);
        return;
      }
      await shareCalendarFile(generateICS(events));
    } catch {
      notify(SETTINGS_VIEW.calendarFeed.exportLabel, SETTINGS_VIEW.calendarFeed.shareFailed);
    } finally {
      setSharingIcs(false);
    }
  };

  const saveProviders = async (newProviders: any[]) => {
    await updateProfile({ userId: userId!, patch: { streaming_providers: newProviders } });
    refreshProfile();
  };


  const saveGenres = async (newGenres: string[]) => {
    await updateProfile({ userId: userId!, patch: { genres: newGenres } });
    refreshProfile();
  };

  const saveName = async (name: string) => {
    const { error } = await updateProfile({ userId: userId!, patch: { display_name: name } });
    if (error) throw error;
    refreshProfile();
  };

  const saveRegion = async (code: string) => {
    await updateProfile({ userId: userId!, patch: { region: code } });
    setTmdbRegion(code);
    refreshProfile();
    setShowRegion(false);
  };

  const saveTimezone = async (tz: string) => {
    await updateProfile({ userId: userId!, patch: { timezone: tz } });
    // Apply immediately rather than waiting on the refreshProfile round-trip,
    // so dates re-render in the new timezone as soon as the modal closes.
    setUserTimezone(tz);
    refreshProfile();
    setShowTimezone(false);
  };

  const marketingEmails = !!profile?.marketing_emails;
  // Tips and updates: the lifecycle emails (packages/core/lifecycleEmails.js).
  // Read on its own: null until read, and a failed read hides the row.
  const [lifecycleEmails, setLifecycleEmailsState] = useState<boolean | null>(null);
  const [savingLifecycleEmails, setSavingLifecycleEmails] = useState(false);
  useEffect(() => {
    let live = true;
    loadLifecycleEmails(userId ?? '').then((on) => { if (live) setLifecycleEmailsState(on); });
    return () => { live = false; };
  }, [userId]);
  const toggleLifecycleEmails = async () => {
    if (!userId || lifecycleEmails === null || savingLifecycleEmails) return;
    const next = !lifecycleEmails;
    setSavingLifecycleEmails(true);
    const { error } = await setLifecycleEmails({ userId, enabled: next, source: 'settings' });
    setSavingLifecycleEmails(false);
    if (error) { notify(SETTINGS_VIEW.errors.failedToUpdateMarketingEmails); return; }
    setLifecycleEmailsState(next);
  };
  const toggleMarketingEmails = async () => {
    if (!userId) return;
    const { error } = await updateProfile({ userId, patch: { marketing_emails: !marketingEmails } });
    if (error) { notify(SETTINGS_VIEW.errors.failedToUpdateMarketingEmails); return; }
    refreshProfile();
  };

  const pickTheme = (id: ThemeFamily) => {
    if (!setFamily(id)) setThemeUpgrade(id);
  };

  const handleSignOut = () => signOutOfPlot({ userId, confirm, notify });

  const handleClearHistory = async () => {
    if (!(await confirm({ title: SETTINGS_VIEW.confirm.clearWatchHistoryTitle, message: SETTINGS_VIEW.confirm.clearWatchHistoryMessage, confirmLabel: SETTINGS_VIEW.confirm.clearHistory, cancelLabel: 'Cancel', destructive: true }))) return;
    setClearingHist(true);
    // Shared helper: signals the change so a mounted useHistory reloads.
    // This used to be a bare delete whose error was discarded, so a failed
    // clear looked exactly like a successful one.
    const { error } = await clearWatchHistory({ userId: userId! });
    setClearingHist(false);
    if (error) notify('Could not clear', SETTINGS_VIEW.errors.failedToClearWatchHistory);
    else track(EVENTS.HISTORY_CLEARED, {});
  };

  // Shared helper, which reports a failure itself. This used to discard every
  // error and track watchlist_cleared regardless.
  const clearLists = async (watching: boolean) => {
    setClearingList(true);
    const { error } = await clearSavedAndWatching({ userId: userId!, saved: true, watching });
    setClearingList(false);
    if (error) notify('Could not clear', SETTINGS_VIEW.errors.failedToClearLists);
    else track(EVENTS.WATCHLIST_CLEARED, { saved: true, watching, customListCount: 0 });
  };

  const handleClearWatchlist = async () => {
    const picked = await choose({
      title: 'Clear watchlist?',
      message: 'This removes everything from your Saved list (want-to-watch). Items in your custom lists are not affected.',
      options: [
        { label: 'Clear Saved only' },
        { label: 'Clear Saved + Watching', destructive: true },
      ],
    });
    if (picked === 0) void clearLists(false);
    else if (picked === 1) void clearLists(true);
  };

  /* Deletion goes through the shared core helper, which sends the
     `confirmationPhrase` body the edge function requires. Mobile previously
     POSTed with no body and so always hit the function's 400, meaning account
     deletion never worked here. An Alert button cannot satisfy that contract,
     hence the typed-phrase sheet. */
  const handleDeleteAccount = () => setShowDeleteAccount(true);

  const confirmDeleteAccount = async (typedPhrase: string) => {
    const result = await deleteAccountAndSignOut({
      supabase,
      fetchImpl: fetch,
      deleteAccountUrl: edgeFunctionUrl('delete-account'),
      confirmationPhrase: typedPhrase,
      onDeleted: async () => {
        track(EVENTS.ACCOUNT_DELETED, {});
        router.replace('/');
        // The system alert survives the route change to the sign-in screen.
        Alert.alert(AUTH_PAGE.accountDeleted);
      },
    });
    if (result.ok) setShowDeleteAccount(false);
    return result;
  };

  const [avatarBusy, setAvatarBusy] = useState(false);
  const handleAvatar = async (remove: boolean) => {
    if (!userId || avatarBusy) return;
    setAvatarBusy(true);
    const result = remove ? await removeAvatar(userId) : await pickAndUploadAvatar(userId);
    setAvatarBusy(false);
    if (result.error) notify(SETTINGS_VIEW.avatar.profilePhoto, result.error);
    else if (result.changed) refreshProfile();
  };

  const [exportingData, setExportingData] = useState<ExportFormat | null>(null);
  const handleExportData = async (format: ExportFormat) => {
    if (exportingData) return;
    setExportingData(format);
    try {
      const result = await fetchUserDataExport({
        supabase,
        fetchImpl: fetch,
        exportUrl: edgeFunctionUrl('export-user-data'),
      });
      if (!result.ok) {
        notify(SETTINGS_VIEW.export.label, result.error);
        return;
      }
      // Only count it once the person actually sent it somewhere.
      if (await shareDataExport(result.payload, format)) track(EVENTS.DATA_EXPORTED, { format });
    } catch (err) {
      notify(SETTINGS_VIEW.export.label, err instanceof Error && err.message ? err.message : SETTINGS_VIEW.errors.failedToExportData);
    } finally {
      setExportingData(null);
    }
  };

  const HEADER_H = insets.top + 56;
  const premium = isPremiumProfile(profile);
  const matches = searchSettingsSections(query);
  const searching = !!query.trim();
  const active = SETTINGS_SECTIONS.find(item => item.id === section) ?? SETTINGS_SECTIONS[0];
  const largeText = useAccessibilityTextSize();
  const shows = (block: string): boolean => (view ? VIEW_BLOCKS[view].includes(block) : SECTION_OF[block] === active.id);
  const accountInitial = (displayName || username || '?').trim().charAt(0).toUpperCase();

  return (
    <View style={styles.screen}>
      <ScrollView
        style={styles.screen}
        contentContainerStyle={{ paddingTop: HEADER_H + 8, paddingBottom: insets.bottom + TAB_BAR_CLEARANCE }}
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={16}
        onScroll={glass.onScroll}
      >

        {/* On the single list the card is the way in to the profile screen. */}
        {!view || view === 'front' || view === 'profile' ? (
        <TouchableOpacity activeOpacity={0.7} disabled={view !== 'front'} onPress={() => onOpen?.('profile')} accessibilityRole={view === 'front' ? 'button' : undefined} accessibilityLabel={view === 'front' ? SETTINGS_STAGE_B.openAccount : undefined}>
        <View style={styles.accountCard}>
          <View style={styles.accountIdentity}>
            {profile?.avatar_url ? (
              <Image source={{ uri: profile.avatar_url }} style={styles.accountAvatar} />
            ) : (
              <View style={styles.accountAvatar}><Text style={styles.accountInitial}>{accountInitial}</Text></View>
            )}
            <View style={{ flex: 1 }}>
              <Text style={styles.accountName}>{displayName || SETTINGS_VIEW.page.noName}</Text>
              {username ? <Text style={styles.accountHandle}>@{username}</Text> : null}
            </View>
          </View>
          <View style={styles.accountFoot}>
            <Text style={styles.accountPlan}>{premium ? SETTINGS_VIEW.page.planPremium : SETTINGS_VIEW.page.planFree}</Text>
            {PUBLIC_PROFILES_ENABLED && username ? (
              <TextLink tone="accent" label={SETTINGS_VIEW.page.viewProfile} onPress={() => router.push(`/(app)/u/${username}` as Href)} />
            ) : null}
            {view === 'front' ? <RowAction label={COMMON.edit} /> : null}
          </View>
        </View>
        </TouchableOpacity>
        ) : null}

        {view ? null : <SearchField
          style={styles.searchWrap}
          value={query}
          onChangeText={setQuery}
          placeholder={SETTINGS_VIEW.page.search}
          accessibilityLabel={SETTINGS_VIEW.page.search}
        />}

        {searching && !view ? (
          <View style={styles.searchResults}>
            {matches.length === 0 ? <EmptyNote>{SETTINGS_VIEW.page.noResults}</EmptyNote> : matches.map(item => (
              <TouchableOpacity key={item.id} style={styles.searchHit} onPress={() => { setQuery(''); setSection(item.id); }} accessibilityRole="button">
                <Text style={styles.searchHitTitle}>{item.title}</Text>
                <Text style={styles.rowDescription}>{item.description}</Text>
              </TouchableOpacity>
            ))}
          </View>
        ) : (
        <>
        {/* Each block is shown by shows(): one list under Stage B (`view`), or the section the chips pick. */}
        {view ? null : <>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips} accessibilityLabel={SETTINGS_VIEW.page.navigation}>
          {SETTINGS_SECTIONS.map(item => (
            <Chip key={item.id} label={item.title} selected={item.id === active.id} onPress={() => setSection(item.id)} />
          ))}
        </ScrollView>
        <Text style={styles.sectionTitle} accessibilityRole="header">{active.title}</Text>
        <Text style={styles.sectionDescription}>{active.description}</Text>
        </>}

        {shows('alerts') && <>
        {/* One Alerts group for the watchlist and episode switches (Savannah, 29 Dec 2026). */}
        {userId ? (
        <SettingsGroup title={SETTINGS_STAGE_B.groups.alerts}>
          <StreamingAlertsSettings userId={userId} />
          <EpisodeAlertsSettings userId={userId} />
        </SettingsGroup>
        ) : null}
        <MutedFilmsSettings userId={userId} />
        <PushAlertsSettings userId={userId} />
        {/* People you follow opens Your people (FOLLOWS_ENABLED); the shows list is season-ready alerts. Neither is on yet. */}
        {PERSON_ALERTS_ENABLED && (FOLLOWS_ENABLED || SEASON_READY_ALERTS_ENABLED) && <PeopleFollowSettings userId={userId} isPremium={extrasOn} />}
        </>}

        {shows('watching') && <>
        <SettingsGroup title={SETTINGS_VIEW.page.whereYouWatch}>
          <SettingsRow
            icon={<Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={colors.textMuted} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><Rect x={2} y={3} width={20} height={14} rx={2}/><Path d="M8 21h8M12 17v4"/></Svg>}
            label={SETTINGS_VIEW.integrations.streamingPlatformsLabel}
            value={settingsSelectionSummary(providers)}
            edit
            onPress={() => setShowProviders(true)}
          />
          <SettingsRow
            icon={<Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={colors.textMuted} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><Circle cx={12} cy={12} r={10}/><Line x1={2} y1={12} x2={22} y2={12}/><Path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></Svg>}
            label={SETTINGS_VIEW.page.regionLabel}
            value={regionLabel}
            edit
            onPress={() => setShowRegion(true)}
          />
          <SettingsRow
            icon={<Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={colors.textMuted} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><Circle cx={12} cy={12} r={10}/><Polyline points="12,6 12,12 16,14"/></Svg>}
            label={SETTINGS_VIEW.page.timezoneLabel}
            value={timezone ? fmtTz(timezone) : COMMON.notSet}
            edit
            onPress={() => setShowTimezone(true)}
          />
        </SettingsGroup>
        <SettingsGroup title={SETTINGS_VIEW.page.whatYouWatch}>
          <SettingsRow
            icon={<Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={colors.textMuted} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><Path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><Path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></Svg>}
            label={SETTINGS_VIEW.integrations.genresLabel}
            value={genres.length ? SETTINGS_VIEW.integrations.selectedCount(genres.length) : SETTINGS_VIEW.page.noneSelected}
            edit
            onPress={() => setShowGenres(true)}
          />
          <SettingsRow
            icon={<Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={colors.textMuted} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><Circle cx={12} cy={12} r={10}/><Circle cx={8.5} cy={10} r={1}/><Circle cx={15.5} cy={10} r={1}/><Path d="M8 15s1.5 2 4 2 4-2 4-2"/></Svg>}
            label={SETTINGS_VIEW.kidsContent.label}
            description={includeKidsContent ? SETTINGS_VIEW.kidsContent.onHint : SETTINGS_VIEW.kidsContent.offHint}
            trailing={<Toggle value={includeKidsContent} onValueChange={toggleKidsContent} accessibilityLabel={SETTINGS_VIEW.kidsContent.label} />}
          />
        </SettingsGroup>
        </>}

        {shows('look') && <>
        <SettingsGroup title={SETTINGS_STAGE_B.groups.look}>
          <SettingsRow
            icon={<Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={colors.textMuted} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><Circle cx={12} cy={12} r={4}/><Path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/></Svg>}
            label={A.label}
            trailing={
              // One choice of three, so a radio group (as on web), not tabs.
              // One line at the standard sizes: left to wrap, the third word fell to a second line beside the label (seen 29 Dec 2026).
              <View style={[styles.themeTabs, !largeText && { flexWrap: 'nowrap' }]} accessibilityRole="radiogroup">
                {THEME_MODES.map(t => (
                  <TouchableOpacity
                    key={t}
                    style={[styles.themeTab, mode === t && styles.themeTabActive]}
                    onPress={() => setMode(t)}
                    activeOpacity={0.7}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: mode === t }}
                  >
                    <Text style={[styles.themeTabText, mode === t && styles.themeTabTextActive]}>{A.modes[t]}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            }
          />
          {/* Premium themes and app icons are hidden with CUSTOM_LOOKS_ENABLED.
              Light, Dark and System above and Customize Home below stay. */}
          {CUSTOM_LOOKS_ENABLED && <><View style={styles.themeFamily}>
            {/* A small chip, not "· Premium" in the label (Savannah, 29 Dec 2026). */}
            <View style={styles.labelWithChip}>
              <Text style={styles.rowLabel}>{A.themesLabel}</Text>
              {looksOn ? null : <View style={styles.premiumChip}><Text style={styles.premiumChipText}>{APP_SHELL.premium}</Text></View>}
            </View>
            <Text style={styles.rowDescription}>{looksOn ? A.themesHint : A.themesLockedHint}</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.swatches} accessibilityRole="radiogroup" accessibilityLabel={A.themesOptionsLabel}>
              {THEME_FAMILIES.map(id => {
                const name = A.families[id as keyof typeof A.families];
                const locked = isPremiumFamily(id) && !looksOn;
                const selected = family === id;
                return (
                  <TouchableOpacity
                    key={id}
                    style={styles.swatch}
                    onPress={() => pickTheme(id)}
                    accessibilityRole="radio"
                    accessibilityState={{ selected }}
                    accessibilityLabel={locked ? A.lockedTheme(name) : name}
                  >
                    <ThemeChip family={id} selected={selected} />
                    <Text style={[styles.swatchName, selected && styles.swatchNameSelected]}>{name}</Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
            {looksOn && (
              <TextLink tone="accent" label={A.preview} onPress={() => router.push('/(app)/themes' as Href)} accessibilityLabel={A.previewLabel} style={{ alignSelf: 'flex-start' }} />
            )}
          </View>
          <SettingsRow
            icon={<Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={colors.textMuted} strokeWidth={2}><Rect x={3} y={3} width={18} height={18} rx={4} /><Circle cx={9} cy={9} r={1} /><Circle cx={15} cy={9} r={1} /><Circle cx={9} cy={15} r={1} /><Circle cx={15} cy={15} r={1} /></Svg>}
            label="App icon"
            description={looksOn ? 'Choose a color and logo for your Home Screen' : 'Premium colors and logos for your Home Screen'}
            onPress={() => router.push('/(app)/app-icon' as Href)}
          /></>}
          <SettingsRow
            icon={<Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={colors.textMuted} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><Rect x={3} y={4} width={18} height={4} rx={1} /><Rect x={3} y={11} width={18} height={4} rx={1} /><Rect x={3} y={18} width={18} height={3} rx={1} /></Svg>}
            label={DISCOVER_VIEW.customize.title}
            description={DISCOVER_VIEW.customize.settingsHint}
            // Stage B's Home has its own shelves, so it opens their sheet, not the older page.
            onPress={() => (STAGE_B_ENABLED ? setCustomizingHome(true) : router.push('/(app)/home-layout' as Href))}
          />
          {STAGE_B_ENABLED ? <CustomizeHomeHost open={customizingHome} onClose={() => setCustomizingHome(false)} /> : null}
        </SettingsGroup>
        </>}

        {shows('premiumRows') && <>
        {premiumRows && premiumRows.length > 0 ? (
        <SettingsGroup title={SETTINGS_VIEW.premium.groupTitle}>
          {premiumRows.map(row => (
            <SettingsRow key={row.id} icon={null} label={row.label} description={row.note} value={row.value} onPress={row.disabled ? undefined : row.onPress} />
          ))}
        </SettingsGroup>
        ) : null}
        </>}

        {shows('billing') && <>
        {profile?.is_premium && (
          <SettingsGroup title={SETTINGS_VIEW.premium.groupTitle}>
            <SettingsRow
              icon={<Svg width={16} height={16} viewBox="0 0 24 24" fill={colors.accent} stroke="none"><Path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></Svg>}
              label={SETTINGS_VIEW.premium.youHavePremium}
              description={SETTINGS_VIEW.premium.thankYou}
            />
          </SettingsGroup>
        )}
        <FreePlanSettings userId={userId} isPremium={profile ? profile.is_premium === true : null} />
        <ManageSubscription userId={userId} />
        {!profile?.is_premium && <PremiumPreview expanded={premiumExpanded} setExpanded={setPremiumExpanded} />}
        </>}

        {shows('dataRow') && <>
        <SettingsGroup title={SETTINGS_STAGE_B.groups.data}>
          <SettingsRow icon={null} label={SETTINGS_STAGE_B.rows.importFrom} onPress={() => onOpen?.('imports')} />
        </SettingsGroup>
        </>}

        {shows('calendar') && <>
        {/* Calendar */}
        <SettingsGroup title={SETTINGS_VIEW.calendarFeed.groupTitle}>
          {extrasOn ? (
            <SettingsRow
              icon={<Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={colors.textMuted} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><Rect x={3} y={4} width={18} height={18} rx={2} ry={2}/><Line x1={16} y1={2} x2={16} y2={6}/><Line x1={8} y1={2} x2={8} y2={6}/><Line x1={3} y1={10} x2={21} y2={10}/></Svg>}
              label={SETTINGS_VIEW.calendarFeed.subscribeLabel}
              description={calendarToken ? SETTINGS_VIEW.calendarFeed.liveFeedPrivate : SETTINGS_VIEW.calendarFeed.getUrlHint}
              onPress={calendarToken ? openCalendarMenu : handleGenerateCalToken}
              trailing={calendarToken
                ? undefined
                : <RowAction label={generatingCalToken ? SETTINGS_VIEW.calendarFeed.generating : SETTINGS_VIEW.calendarFeed.generateLink} muted={generatingCalToken} />}
            />
          ) : (
            <SettingsRow
              icon={<Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={colors.textMuted} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><Rect x={3} y={4} width={18} height={18} rx={2} ry={2}/><Line x1={16} y1={2} x2={16} y2={6}/><Line x1={8} y1={2} x2={8} y2={6}/><Line x1={3} y1={10} x2={21} y2={10}/></Svg>}
              label={SETTINGS_VIEW.calendarFeed.subscribeLabel}
              description={SETTINGS_VIEW.calendarFeed.needsPremium}
              onPress={openPremiumCalendarGate}
              trailing={<RowAction label={SETTINGS_VIEW.premium.upgradeButton} />}
            />
          )}
          <SettingsRow
            icon={<Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={colors.textMuted} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><Path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><Polyline points="7 10 12 15 17 10"/><Line x1={12} y1={15} x2={12} y2={3}/></Svg>}
            label={SETTINGS_VIEW.calendarFeed.exportLabel}
            description={SETTINGS_VIEW.calendarFeed.snapshotHint}
            onPress={handleShareSnapshot}
            trailing={<RowAction label={sharingIcs ? SETTINGS_VIEW.export.preparing : SETTINGS_VIEW.calendarFeed.shareIcs} muted={sharingIcs} />}
          />
        </SettingsGroup>

        </>}

        {shows('imports') && <>
        <SettingsGroup title={SETTINGS_VIEW.integrations.importWatchHistoryLabel}>
          {letterboxdPrompt ? (
            <View>
              <SettingsRow
                icon={<Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={colors.textMuted} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><Path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><Polyline points="17 8 12 3 7 8"/><Line x1={12} y1={3} x2={12} y2={15}/></Svg>}
                label={IMPORT_VIEW.letterboxdFinishTitle}
                description={IMPORT_VIEW.letterboxdFinishSub}
                onPress={() => setShowLetterboxdImport(true)}
              />
              <TextLink
                quiet
                label={IMPORT_VIEW.letterboxdFinishDismiss}
                onPress={() => { void dismissLetterboxdImport(); }}
                style={{ alignSelf: 'flex-start', marginHorizontal: 16, marginBottom: 12 }}
              />
            </View>
          ) : null}
        </SettingsGroup>
        {/* Your sources: accounts connected and files uploaded, each with its
            own status and history. One-off imports are free for everyone; the
            automatic toggle is the one Premium thing. */}
        <SettingsSources
          userId={userId}
          isPremium={!!profile?.is_premium}
          onPremium={() => { if (onPremium) onPremium(); else { setSection('billing'); setPremiumExpanded(true); } }}
          onFinish={setReviewJob}
          initialOpen={openSource}
        />
        </>}

        {shows('export') && <>
        <SettingsGroup title={SETTINGS_VIEW.export.label}>
          <SettingsRow
            icon={<Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={colors.textMuted} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><Path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><Polyline points="7 10 12 15 17 10"/><Line x1={12} y1={15} x2={12} y2={3}/></Svg>}
            label={exportingData === 'json' ? SETTINGS_VIEW.export.preparing : SETTINGS_VIEW.export.downloadJson}
            description={SETTINGS_VIEW.export.hint}
            onPress={exportingData ? undefined : () => handleExportData('json')}
          />
          <SettingsRow
            icon={<Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={colors.textMuted} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><Path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><Polyline points="7 10 12 15 17 10"/><Line x1={12} y1={15} x2={12} y2={3}/></Svg>}
            label={exportingData === 'csv' ? SETTINGS_VIEW.export.preparing : SETTINGS_VIEW.export.downloadCsv}
            onPress={exportingData ? undefined : () => handleExportData('csv')}
          />
        </SettingsGroup>
        </>}

        {shows('emails') && <>
        <SettingsGroup title={SETTINGS_VIEW.page.emailPreferences}>
          {lifecycleEmails !== null && (
            <SettingsRow
              icon={<Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={colors.textMuted} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><Path d="M9 18h6"/><Path d="M10 22h4"/><Path d="M12 2a7 7 0 0 0-4 12.7c.6.5 1 1.3 1 2.3h6c0-1 .4-1.8 1-2.3A7 7 0 0 0 12 2Z"/></Svg>}
              label={SETTINGS_VIEW.lifecycleEmails.label}
              description={lifecycleEmails ? SETTINGS_VIEW.lifecycleEmails.onHint : SETTINGS_VIEW.lifecycleEmails.offHint}
              trailing={<Toggle value={lifecycleEmails} disabled={savingLifecycleEmails} onValueChange={toggleLifecycleEmails} accessibilityLabel={SETTINGS_VIEW.lifecycleEmails.label} />}
            />
          )}
          <SettingsRow
            icon={<Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={colors.textMuted} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><Rect x={2} y={4} width={20} height={16} rx={2}/><Path d="m2 7 10 6 10-6"/></Svg>}
            label={SETTINGS_VIEW.marketingEmails.label}
            description={marketingEmails ? SETTINGS_VIEW.marketingEmails.onHint : SETTINGS_VIEW.marketingEmails.offHint}
            trailing={<Toggle value={marketingEmails} onValueChange={toggleMarketingEmails} accessibilityLabel={SETTINGS_VIEW.marketingEmails.label} />}
          />
        </SettingsGroup>
        </>}

        {shows('support') && <>
        <SettingsGroup title={SETTINGS_VIEW.support.groupTitle}>
          <SettingsRow
            icon={<Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={colors.textMuted} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><Path d="M12 9v4"/><Path d="M12 17h.01"/><Path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L14.71 3.86a2 2 0 0 0-3.42 0z"/></Svg>}
            label={SETTINGS_VIEW.feedback.reportABug}
            onPress={() => setFeedbackType('bug')}
          />
          <SettingsRow
            icon={<Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={colors.textMuted} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><Path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></Svg>}
            label={SETTINGS_VIEW.feedback.leaveFeedback}
            onPress={() => setFeedbackType('feature')}
          />
          {/* The single list: the legal pages and credits sit one screen in. */}
          {view === 'front' ? <SettingsRow icon={null} label={SETTINGS_STAGE_B.groups.legal} onPress={() => onOpen?.('legal')} /> : null}
        </SettingsGroup>
        </>}

        {shows('legal') && <>
        {/* On its own screen the header already says what this is. */}
        <SettingsGroup title={view === 'legal' ? undefined : SETTINGS_STAGE_B.groups.legal}>
          <SettingsRow
            icon={<Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={colors.textMuted} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><Path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><Polyline points="14,2 14,8 20,8"/></Svg>}
            label={COMMON.termsOfService}
            onPress={() => Linking.openURL('https://theplot.tv/terms.html')}
          />
          <SettingsRow
            icon={<Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={colors.textMuted} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><Path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></Svg>}
            label={COMMON.privacyPolicy}
            onPress={() => Linking.openURL('https://theplot.tv/privacy.html')}
          />
          {/* Guideline 1.2 holds Plot to its own community standards, so they
              have to be reachable from inside the app, not only from the site.
              The row opens the website's page. */}
          <SettingsRow
            icon={<Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={colors.textMuted} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><Path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><Circle cx={9} cy={7} r={4}/><Path d="M23 21v-2a4 4 0 0 0-3-3.87"/></Svg>}
            label={COMMON.communityStandards}
            onPress={() => Linking.openURL('https://theplot.tv/community.html')}
          />
        </SettingsGroup>

        <SettingsGroup title={SETTINGS_VIEW.credits.groupTitle}>
          <View style={styles.credits}>
            <Text style={styles.creditsIntro}>{SETTINGS_VIEW.credits.intro}</Text>
            {[
              { name: SETTINGS_VIEW.credits.tmdbName,   notice: SETTINGS_VIEW.credits.tmdbNotice },
              { name: SETTINGS_VIEW.credits.justwatchName, notice: SETTINGS_VIEW.credits.justwatchNotice },
              { name: SETTINGS_VIEW.credits.tvmazeName, notice: SETTINGS_VIEW.credits.tvmazeNotice },
              { name: SETTINGS_VIEW.credits.omdbName,   notice: SETTINGS_VIEW.credits.omdbNotice },
              { name: SETTINGS_VIEW.credits.igdbName,   notice: SETTINGS_VIEW.credits.igdbNotice },
              { name: SETTINGS_VIEW.credits.anilistName, notice: SETTINGS_VIEW.credits.anilistNotice },
              { name: SETTINGS_VIEW.credits.openLibraryName, notice: SETTINGS_VIEW.credits.openLibraryNotice },
              { name: SETTINGS_VIEW.credits.hardcoverName, notice: SETTINGS_VIEW.credits.hardcoverNotice },
            ].filter((c) => c.notice).map((c) => (
              <View key={c.name} style={styles.credit}>
                <Text style={styles.creditName}>{c.name}</Text>
                <Text style={styles.creditNotice}>{c.notice}</Text>
              </View>
            ))}
          </View>
        </SettingsGroup>
        </>}

        {shows('profileRows') && <>
        <SettingsGroup title={SETTINGS_VIEW.page.sections.account.title}>
          <SettingsRow
            icon={<Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={colors.textMuted} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><Path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><Circle cx={12} cy={13} r={4}/></Svg>}
            label={SETTINGS_VIEW.avatar.profilePhoto}
            description={avatarBusy ? COMMON.saving : profile?.avatar_url ? SETTINGS_VIEW.avatar.shownOnProfile : SETTINGS_VIEW.avatar.sizeHint(AVATAR_MAX_MB)}
            onPress={avatarBusy ? undefined : () => handleAvatar(false)}
            trailing={<RowAction label={profile?.avatar_url ? SETTINGS_VIEW.avatar.change : SETTINGS_VIEW.avatar.addPhoto} muted={avatarBusy} />}
          />
          {profile?.avatar_url ? (
            <SettingsRow
              icon={<Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={colors.danger} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><Path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><Circle cx={12} cy={13} r={4}/></Svg>}
              label={COMMON.remove}
              onPress={avatarBusy ? undefined : () => handleAvatar(true)}
              danger
            />
          ) : null}
          <SettingsRow
            icon={<Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={colors.textMuted} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><Path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><Circle cx={12} cy={7} r={4}/></Svg>}
            label={displayName || SETTINGS_VIEW.addYourName}
            edit
            onPress={() => setShowName(true)}
          />
          <SettingsRow
            icon={<Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={colors.textMuted} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><Path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><Circle cx={12} cy={7} r={4}/></Svg>}
            label={user?.email ?? SETTINGS_VIEW.page.noName}
          />
        </SettingsGroup>
        </>}

        {shows('privacy') && <>
        <SettingsGroup title={SETTINGS_VIEW.page.privacyLabel}>
          {/* The profile page is hidden with PUBLIC_PROFILES_ENABLED, so the two
              rows that open or share it go. The two visibility rows under them
              stay: they are privacy controls over data that is still stored. */}
          {PUBLIC_PROFILES_ENABLED && username && <SettingsRow
            icon={<Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={colors.textMuted} strokeWidth={2}><Path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M19 8v6M16 11h6"/><Circle cx={9} cy={7} r={4}/></Svg>}
            label={PUBLIC_PROFILE_PAGE.shareProfile}
            onPress={() => { void shareLink({
              url: buildProfileShareUrl({ username }),
              title: SETTINGS_VIEW.shareTitleWithUsername(username),
              text: SHARING.profileText(displayName || username),
              event: EVENTS.PROFILE_SHARED,
            }); }}
          />}

          {PUBLIC_PROFILES_ENABLED && <SettingsRow
            icon={<Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={colors.textMuted} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><Path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><Circle cx={12} cy={7} r={4}/></Svg>}
            label="My profile"
            value={username ? `@${username}` : undefined}
            onPress={username ? () => router.push(`/(app)/u/${username}` as Href) : undefined}
          />}
          <SettingsRow
            icon={<Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={colors.textMuted} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><Circle cx={12} cy={12} r={10}/><Line x1={2} y1={12} x2={22} y2={12}/><Path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></Svg>}
            label={isPublic ? PROFILE_PRIVACY.publicLabel : PROFILE_PRIVACY.privateLabel}
            trailing={<Toggle value={isPublic} onValueChange={toggleVisibility} accessibilityLabel={SETTINGS_VIEW.page.privacyLabel} />}
          />
          <SettingsRow
            icon={<Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={colors.textMuted} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><Path d={ICON_PATHS.bookmark}/></Svg>}
            label={PROFILE_PRIVACY.watchlist.heading}
            value={PROFILE_PRIVACY.watchlist.option[watchlistVisibility]}
            onPress={() => router.push('/(app)/watchlist-visibility')}
          />
          {FOLLOWS_ENABLED && <SettingsRow
            icon={<Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={colors.textMuted} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><Path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><Circle cx={9} cy={7} r={4}/><Path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></Svg>}
            label="Follow requests"
            value={requestCount > 0 ? String(requestCount) : undefined}
            onPress={() => router.push('/(app)/requests' as Href)}
          />}
        </SettingsGroup>
        </>}

        {shows('blocked') && <>
        <BlockedAccounts viewerId={userId} />
        </>}

        {shows('reset') && <>
        <SettingsGroup title={SETTINGS_VIEW.page.resetData}>
          <SettingsRow
            icon={<Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={colors.danger} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><Path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><Path d="M3 3v5h5"/><Path d="M12 7v5l4 2"/></Svg>}
            label={clearingHist ? SETTINGS_VIEW.clearing : SETTINGS_VIEW.dangerZone.clearWatchHistoryLabel}
            onPress={clearingHist ? undefined : handleClearHistory}
            danger
          />
          <SettingsRow
            icon={<Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={colors.danger} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><Path d="M9 11l3 3L22 4"/><Path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></Svg>}
            label={clearingList ? SETTINGS_VIEW.clearing : SETTINGS_VIEW.dangerZone.clearListsLabel}
            onPress={clearingList ? undefined : handleClearWatchlist}
            danger
          />
          <SettingsRow
            icon={<Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={colors.danger} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><Polyline points="3,6 5,6 21,6"/><Path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><Path d="M10 11v6M14 11v6"/><Path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></Svg>}
            label={SETTINGS_VIEW.dangerZone.deleteAccountLabel}
            onPress={onDelete ?? handleDeleteAccount}
            danger
          />
        </SettingsGroup>
        </>}

        {!view || view === 'front' ? <TextLink tone="danger" label={SETTINGS_VIEW.signOut} onPress={() => { void handleSignOut(); }} style={styles.signOut} /> : null}
        </>)}

      </ScrollView>

      <UpgradeSheet
        visible={!!themeUpgrade}
        reason="themes"
        family={themeUpgrade ?? undefined}
        onClose={() => setThemeUpgrade(null)}
        onCompare={() => { if (onPremium) onPremium(); else { setSection('billing'); setPremiumExpanded(true); } }}
      />

      {/* Fixed blurred header */}
      <GlassHeader scrollY={glass.scrollY} height={HEADER_H}>
        {/* Under Stage B this screen is hosted by SettingsStageB, which draws its
            Back button in the header's left slot. Stage B's header puts the bell
            there too, so the two sat on top of each other (seen on an iPhone,
            22 Dec 2026). The bell is left out while hosted. */}
        <ScreenHeaderBar title={view && view !== 'front' ? SETTINGS_VIEW_TITLES[view] : "Settings"} showSearch={false} showNotifications={!STAGE_B_ENABLED} />
      </GlassHeader>

      {/* Modals */}
      {showProviders && userId && (
        <ProviderModal
          title="My Platforms"
          region={region}
          selected={providers}
          onSave={saveProviders}
          onClose={() => setShowProviders(false)}
        />
      )}

      {showGenres && (
        <GenreModal selected={genres} onSave={saveGenres} onClose={() => setShowGenres(false)} />
      )}
      {showName && (
        <NameModal current={displayName} onSave={saveName} onClose={() => setShowName(false)} />
      )}
      {showRegion && (
        <RegionModal current={region} onSave={saveRegion} onClose={() => setShowRegion(false)} />
      )}
      {showTimezone && (
        <TimezoneModal current={timezone} onSave={saveTimezone} onClose={() => setShowTimezone(false)} />
      )}
      {feedbackType && userId && user && (
        <FeedbackModal userId={userId} userEmail={user.email ?? ''} initialType={feedbackType} onClose={() => setFeedbackType(null)} />
      )}
      {showLetterboxdImport && userId && (
        <ImportHistoryModal
          userId={userId}
          entry={IMPORT_ENTRY_POINTS.IMPORT_PAGE}
          initialPlatform="letterboxd"
          onClose={() => { setShowLetterboxdImport(false); refreshLetterboxdPrompt(); }}
        />
      )}
      {reviewJob && userId && (
        <ImportHistoryModal userId={userId} entry={IMPORT_ENTRY_POINTS.SETTINGS} reviewJob={reviewJob} onClose={() => setReviewJob(null)} />
      )}
      {showDeleteAccount && (
        <ConfirmPhraseModal
          title={SETTINGS_VIEW.confirm.deleteAccountTitle}
          message={SETTINGS_VIEW.confirm.deleteAccountMessage}
          phrase={SETTINGS_VIEW.confirm.deleteAccountPhrase}
          confirmLabel={SETTINGS_VIEW.confirm.deleteAccount}
          onConfirm={confirmDeleteAccount}
          onClose={() => setShowDeleteAccount(false)}
        />
      )}
      {dialog}

    </View>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },


  group: { marginTop: spacing.lg },
  groupTitle: {
    fontFamily: fontFamily.sansBold, fontSize: 11, letterSpacing: 0.6, textTransform: 'uppercase',
    color: colors.textMuted, paddingHorizontal: spacing.xl, marginBottom: spacing.sm,
  },
  groupCard: {
    marginHorizontal: spacing.xl,
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  accountCard: {
    marginHorizontal: spacing.xl,
    marginTop: spacing.md,
    padding: spacing.lg,
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  accountIdentity: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  accountAvatar: {
    width: 44, height: 44, borderRadius: 22, overflow: 'hidden',
    alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceSunken,
  },
  accountInitial: { fontFamily: fontFamily.display, fontSize: fontSize.lg, color: colors.textPrimary },
  accountName: { fontFamily: fontFamily.sansBold, fontSize: fontSize.md, color: colors.textPrimary },
  accountHandle: { fontFamily: fontFamily.sans, fontSize: fontSize.sm, color: colors.textSecondary },
  accountFoot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  accountPlan: { fontFamily: fontFamily.sans, fontSize: fontSize.sm, color: colors.textSecondary },
  searchWrap: { marginHorizontal: spacing.xl, marginTop: spacing.md },
  searchResults: { marginHorizontal: spacing.xl, marginTop: spacing.md, gap: spacing.sm },
  searchEmpty: { fontFamily: fontFamily.sans, fontSize: fontSize.sm, color: colors.textSecondary },
  searchHit: {
    padding: spacing.lg, borderRadius: radii.md, backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, gap: 2,
  },
  searchHitTitle: { fontFamily: fontFamily.sansBold, fontSize: fontSize.md, color: colors.textPrimary },
  chips: { paddingHorizontal: spacing.xl, paddingVertical: spacing.md, gap: spacing.sm },
  sectionTitle: {
    fontFamily: fontFamily.display, fontSize: fontSize.xl, letterSpacing: -0.6,
    color: colors.textPrimary, paddingHorizontal: spacing.xl,
  },
  sectionDescription: {
    fontFamily: fontFamily.sans, fontSize: fontSize.sm, color: colors.textSecondary,
    paddingHorizontal: spacing.xl, marginTop: 2,
  },
  themeFamily: { paddingHorizontal: spacing.lg, paddingVertical: 14, gap: spacing.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  swatches: { gap: spacing.md, paddingVertical: spacing.xs },
  // A floor, not a width: at the largest text sizes a theme name widens its swatch
  // instead of breaking mid-word ("De / fau / lt").
  swatch: { alignItems: 'center', gap: 4, minWidth: 56 },
  swatchName: { fontFamily: fontFamily.sans, fontSize: 10, color: colors.textSecondary },
  swatchNameSelected: { color: colors.accentText, fontFamily: fontFamily.sansBold },
  signOut: { marginHorizontal: spacing.xl, marginTop: spacing.xl, marginBottom: spacing.md, minHeight: 44, justifyContent: 'center' },

  credits: { paddingHorizontal: spacing.lg, paddingTop: 12, paddingBottom: 4 },
  creditsIntro: {
    fontFamily: fontFamily.sans, fontSize: 13, color: colors.textSecondary,
    marginBottom: 12,
  },
  credit: {
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border,
  },
  creditName: {
    fontFamily: fontFamily.sansBold, fontSize: 13, color: colors.textPrimary, marginBottom: 3,
  },
  creditNotice: {
    fontFamily: fontFamily.sans, fontSize: 12, lineHeight: 17, color: colors.textMuted,
  },

  row: {
    flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: spacing.lg, paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border,
    gap: spacing.md,
  },
  rowIcon: {
    width: 28, height: 28, borderRadius: 8,
    backgroundColor: colors.surfaceSunken,
    borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border,
    alignItems: 'center', justifyContent: 'center',
    flexShrink: 0,
  },
  rowIconDanger: { borderColor: colors.dangerBorder },
  rowLabel: { fontFamily: fontFamily.sans, fontSize: fontSize.sm, color: colors.textPrimary },
  rowValueBelow: { fontFamily: fontFamily.sans, fontSize: fontSize.xs, color: colors.textSecondary, marginTop: 2 },
  rowLabelDanger: { color: colors.danger },
  rowRight: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  rowStacked: { flexWrap: 'wrap', rowGap: spacing.sm },
  rowRightStacked: { flexBasis: '100%', flexWrap: 'wrap' },
  // Lines the moved control up with the label: the icon's width plus the row's gap.
  rowRightUnderLabel: { paddingLeft: 28 + spacing.md },
  rowValueStacked: { flexShrink: 1, maxWidth: '100%' },
  rowDescription: { fontFamily: fontFamily.sans, fontSize: fontSize.xs, color: colors.textMuted, marginTop: 2 },
  labelWithChip: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  premiumChip: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, backgroundColor: colors.accentDim },
  premiumChipText: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.xs, lineHeight: 14, color: colors.textPrimary },
  rowValue: { fontFamily: fontFamily.sans, fontSize: fontSize.xs, color: colors.textMuted, maxWidth: 160 },
  // Appearance segmented rail — mirrors web .settings-theme-tabs
  themeTabs: {
    // Wraps only when the three words no longer fit on one line (the largest text sizes).
    flexDirection: 'row', flexWrap: 'wrap', flexShrink: 1, alignItems: 'center', gap: spacing.xs,
    padding: 3,
    backgroundColor: colors.surfaceSunken,
    borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border,
    borderRadius: radii.badge,
  },
  // 9pt at the sides: at 12 the third word fell to a second line beside the label (seen 29 Dec 2026).
  themeTab: { paddingVertical: 6, paddingHorizontal: 9, borderRadius: 7 },
  themeTabActive: {
    backgroundColor: colors.surface,
    shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 2, shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
  themeTabText: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.xs, color: colors.textSecondary },
  themeTabTextActive: { color: colors.textPrimary },

  modalSearchWrap: { padding: spacing.md, paddingHorizontal: spacing.xl },
  modalSearchInput: {
    flex: 1,
    paddingHorizontal: spacing.lg, paddingVertical: spacing.sm,
    fontFamily: fontFamily.sans, fontSize: fontSize.md, color: colors.textPrimary,
  },

  regionGrid: { flexDirection: 'row', flexWrap: 'wrap', padding: spacing.xl, gap: spacing.sm },
  genreErrorWrap: { alignItems: 'center', justifyContent: 'center', padding: spacing.xl, gap: spacing.md },
  genreErrorText: { fontFamily: fontFamily.sans, fontSize: fontSize.sm, color: colors.textSecondary, textAlign: 'center' },
  regionCard: {
    width: '47%', padding: spacing.md,
    borderRadius: radii.md, borderWidth: 1.5, borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  regionCardActive: { borderColor: colors.accent, backgroundColor: colors.accentDim },
  regionCardText: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.sm, color: colors.textPrimary },
  regionCardTextActive: { color: colors.accent, fontFamily: fontFamily.sansBold },

  tzRow: {
    paddingHorizontal: spacing.xl, paddingVertical: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border,
  },
  tzRowDevice: { backgroundColor: colors.accentDim },
  tzRowActive: { backgroundColor: colors.accentDim },
  tzRowText: { fontFamily: fontFamily.sans, fontSize: fontSize.sm, color: colors.textPrimary },
  tzRowTextActive: { color: colors.accent, fontFamily: fontFamily.sansBold },
  tzRowDeviceText: { fontFamily: fontFamily.sansBold, fontSize: fontSize.sm, color: colors.accent },

  providerGrid: { flexDirection: 'row', flexWrap: 'wrap', padding: spacing.xl, gap: spacing.sm },
  providerCard: {
    width: '30%', padding: spacing.sm, alignItems: 'center',
    borderRadius: radii.md, borderWidth: 1.5, borderColor: colors.border,
    backgroundColor: colors.surface, gap: spacing.xs,
  },
  providerCardActive: { borderColor: colors.accent, backgroundColor: colors.accentDim },
  providerLogo: { width: 48, height: 48, borderRadius: 8 },
  providerLogoFallback: { width: 48, height: 48, borderRadius: 8, backgroundColor: colors.surfaceSunken, alignItems: 'center', justifyContent: 'center' },
  providerName: { fontFamily: fontFamily.sans, fontSize: 10, color: colors.textSecondary, textAlign: 'center' },

  centeredButton: { alignSelf: 'center' },

  feedbackDone: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl, gap: spacing.md },
  feedbackDoneIcon: { width: 52, height: 52, borderRadius: 26, backgroundColor: colors.accentDim, alignItems: 'center', justifyContent: 'center' },
  feedbackDoneTitle: { fontFamily: fontFamily.display, fontSize: fontSize.xl, color: colors.textPrimary },
  feedbackDoneBody: { fontFamily: fontFamily.sans, fontSize: fontSize.sm, color: colors.textMuted, textAlign: 'center', lineHeight: 20 },

  feedbackInput: {
    backgroundColor: colors.surface, borderRadius: radii.md,
    padding: spacing.md, fontFamily: fontFamily.sans, fontSize: fontSize.sm,
    color: colors.textPrimary, borderWidth: 1.5, borderColor: colors.borderControl,
    minHeight: 120, lineHeight: 22,
  },
});

// Stage B's screen (components/stageB/SettingsStageB.tsx) takes this one's place while its switch is on.
// It still draws this screen for the sections it has no new layout for.
export default function SettingsScreen() {
  return STAGE_B_ENABLED ? <SettingsStageB Live={LiveSettingsScreen} /> : <LiveSettingsScreen />;
}
