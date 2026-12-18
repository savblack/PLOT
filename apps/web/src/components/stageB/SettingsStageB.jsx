// Settings: the account and the saves behind SettingsStageBView.jsx.
//
// Restyled, not rewired. Every row here ends in something Settings already
// does, called the way the live page calls it:
// - Email, Region, Appearance, Export and the "more" rows open the live
//   Settings section that holds that control (SettingsView.jsx, drawn inside
//   this page), so its saves are the live ones, untouched.
// - What you track is the live free-plan row's hook and dialog (useFreePlan,
//   TrialStageBChoiceView in place of FreePlanChoiceDialog), as FreePlanSetting.jsx wires them.
// - The email switch is the live "Also email me" switch (useStreamingEmailSwitch),
//   with the rule StreamingAlertsSettings.jsx has: off always works, on needs Premium.
// - Manage subscription is usePremium's openPortal, the live button's handler.
// - See what you get opens the paywall, whose button is the live checkout button.
// - Delete account is DeleteAccountStageB, which makes the live delete call.
// - Import from another app is ImportsStageB, on the live import hook.
// Nothing here reads or writes the database, Stripe or a function itself.
import { Suspense, lazy, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ALERT_EMAIL_ENABLED } from '@plot/core/features.js';
import { useFreePlan } from '@plot/core/useFreePlan.js';
import { planDate } from '@plot/core/freeType.js';
import { isPremiumProfile } from '@plot/core/premium.js';
import { useStreamingAlertsSwitch, useStreamingEmailSwitch } from '@plot/core/useStreamingAlerts.js';
import {
  billingNote, settingsStageBDataGroups, settingsStageBGroups, settingsStageBMode, settingsStageBMoreSection, settingsStageBPath,
  settingsStageBSection, settingsStageBSummary,
} from '@plot/core/settingsStageB.js';
import { ALERT_EMAIL } from '@plot/core/copy/alertEmail.js';
import { FREE_PLAN } from '../../copy/freePlan.js';
import { useApp } from '../../hooks/useApp.js';
import { usePremium } from '../../hooks/usePremium.js';
import { loadSettingsView } from '../../routeChunks.js';
import TrialStageBChoiceView from './TrialStageBChoiceView.jsx';
import LoadingSpinner from '../LoadingSpinner.jsx';
import DeleteAccountStageB from './DeleteAccountStageB.jsx';
import ImportsStageB from './ImportsStageB.jsx';
import PaywallStageB from './PaywallStageB.jsx';
import PaywallStageBView from './PaywallStageBView.jsx';
import SettingsStageBView from './SettingsStageBView.jsx';

// The live Settings page. Its own menu and heading are hidden here
// (SettingsStageB.css, .st-live); the section it shows is the one in the
// address, which this page shares with it.
const SettingsView = lazy(loadSettingsView);

// The full live section for the two the frames draw; the others are live already.
const FULL = new Set(['account', 'connections']);

export default function SettingsStageB() {
  const { profile, user, themeMode } = useApp();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const premium = usePremium(profile);
  const userId = user?.id ?? null;

  // Back from Stripe (?checkout= or ?tip=): the live Billing section reads
  // that, says thank you and re-reads the plan, so it is the one to show. It
  // then moves the address to ?section=billing itself.
  const fromStripe = searchParams.has('checkout') || searchParams.has('tip');
  const section = fromStripe ? 'billing' : settingsStageBSection(searchParams.get('section'));
  const all = !fromStripe && searchParams.get('all') === '1';
  const mode = settingsStageBMode({ section, all });

  // What you track: read and changed the way FreePlanSetting.jsx does.
  const { access, plan, choose } = useFreePlan({
    userId: profile?.id ?? null,
    isPremium: profile ? isPremiumProfile(profile) : null,
    source: 'settings',
  });
  const track = access.freeType && plan
    ? {
      name: FREE_PLAN.names[access.freeType],
      canChange: plan.canChange,
      changeFrom: planDate(plan.canChangeAt) ? FREE_PLAN.settings.changeFrom(planDate(plan.canChangeAt)) : null,
    }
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
  const [paywall, setPaywall] = useState(/** @type {'alertEmail' | 'settings' | null} */ (null));
  const toggleAlertEmail = async () => {
    // Turning it off always works. Turning it on needs Premium, and the
    // database is the authority if the plan turns out to have changed.
    if (!email.on && !premium.isPremium) { setPaywall('alertEmail'); return; }
    const { error } = await email.setOn(!email.on);
    if (error === 'premium_required') setPaywall('alertEmail');
  };

  const [deleting, setDeleting] = useState(false);

  const go = (id, options) => navigate(settingsStageBPath(id, options));
  const onRow = (rowId) => {
    const more = settingsStageBMoreSection(rowId);
    if (more) { go(more, { all: FULL.has(more) }); return; }
    switch (rowId) {
      case 'email':
      case 'appearance': go('account', { all: true }); break;
      case 'region': go('viewing'); break;
      case 'track': setChangingTrack(true); break;
      case 'importFrom': go('connections'); break;
      case 'exportData': go('privacy'); break;
      // A member is shown what the membership includes; everyone else, the offer.
      case 'seePremium': if (premium.isPremium) go('billing'); else setPaywall('settings'); break;
      case 'manage': premium.openPortal(); break;
      case 'deleteAccount': setDeleting(true); break;
      default: break;
    }
  };

  const groups = settingsStageBGroups({
    email: user?.email || '',
    region: profile?.region || null,
    themeMode,
    track,
    alertEmail,
    canManage: premium.canManage,
    billingBusy: premium.busy,
    billingNote: billingNote(premium.billing),
  });
  const summary = settingsStageBSummary({
    name: profile?.display_name || profile?.username || '',
    email: user?.email || '',
    isPremium: premium.isPremium,
  });

  return (
    <>
      <SettingsStageBView
        section={section}
        all={all}
        groups={groups}
        dataGroups={settingsStageBDataGroups()}
        account={{ ...summary, avatarUrl: profile?.avatar_url || null }}
        onSection={(id) => go(id)}
        // From a section, back to the list. From the list, back to where you came from.
        onBack={() => {
          if (mode !== 'home') go('account');
          else if (window.history.length > 1) navigate(-1);
          else navigate('/home');
        }}
        onRow={onRow}
        onToggle={(rowId) => { if (rowId === 'alertEmail') toggleAlertEmail(); }}
        onSummary={() => go('account', { all: true })}
        imports={mode === 'imports' ? <ImportsStageB userId={userId} /> : null}
        live={mode === 'live' ? <Suspense fallback={<LoadingSpinner />}><SettingsView /></Suspense> : null}
        error={mode === 'live' ? null : (premium.error || (email.error ? ALERT_EMAIL.settings.error : null))}
      />
      {changingTrack && track && (
        <TrialStageBChoiceView onChoose={type => choose(type, { change: true })} change={{ current: access.freeType, onClose: () => setChangingTrack(false) }} />
      )}
      {paywall === 'alertEmail' && <PaywallStageB reason="alertEmail" onClose={() => setPaywall(null)} />}
      {paywall === 'settings' && <PaywallStageBView premium={premium} onClose={() => setPaywall(null)} />}
      {deleting && <DeleteAccountStageB onClose={() => setDeleting(false)} />}
    </>
  );
}
