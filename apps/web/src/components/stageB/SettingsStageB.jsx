// Settings: the account and the saves behind SettingsStageBView.jsx.
//
// Restyled, not rewired. Every row here ends in something Settings already
// does, called the way the live page calls it:
// - Email, Region, Appearance, Export and the "more" rows open the live
//   Settings section that holds that control (SettingsView.jsx, drawn inside
//   this page), so its saves are the live ones, untouched.
// - What you track is the live free-plan row's hook and dialog (useFreePlan,
//   TrialStageBChoiceView in place of FreePlanChoiceDialog), as FreePlanSetting.jsx wires them.
// - Manage subscription is usePremium's openPortal, the live button's handler.
// - See what you get opens the paywall, whose button is the live checkout button.
// - Delete account is DeleteAccountStageB, which makes the live delete call.
// - Import from another app is ImportsStageB, on the live import hook.
// Nothing here reads or writes the database, Stripe or a function itself.
import { Suspense, lazy, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useFreePlan } from '@plot/core/useFreePlan.js';
import { planDate } from '@plot/core/freeType.js';
import { appHintsKey, parseAppHints, themesHintShows } from '@plot/core/appHints.js';
import { isPremiumProfile } from '@plot/core/premium.js';
import {
  billingNote, settingsStageBDataGroups, settingsStageBGroups, settingsStageBMode, settingsStageBMoreSection, settingsStageBPath,
  settingsStageBSection, settingsStageBSummary,
} from '@plot/core/settingsStageB.js';
import { FREE_PLAN } from '../../copy/freePlan.js';
import { useApp } from '../../hooks/useApp.js';
import { readStorage } from '../../utils/storage.js';
import { usePremium } from '../../hooks/usePremium.js';
import { loadSettingsView } from '../../routeChunks.js';
import TrialStageBChoiceView from './TrialStageBChoiceView.jsx';
import LoadingSpinner from '../LoadingSpinner.jsx';
import DeleteAccountStageB from './DeleteAccountStageB.jsx';
import ImportsStageB from './ImportsStageB.jsx';
import PaywallStageB from './PaywallStageB.jsx';
import PaywallStageBView from './PaywallStageBView.jsx';
import SettingsStageBView from './SettingsStageBView.jsx';
import UpgradeSheet from '../UpgradeSheet.jsx';
import StreamingAlertsSettings, { MutedFilmsSettings } from '../StreamingAlertsSettings.jsx';
import EpisodeAlertsSettings from '../EpisodeAlertsSettings.jsx';
import { SETTINGS_STAGE_B } from '@plot/core/copy/settingsStageB.js';
import { usePeopleFollows } from '@plot/core/usePeopleFollows.js';
import { PERSON_ALERTS_ENABLED } from '@plot/core/features.js';

// The live Settings page. Its own menu and heading are hidden here
// (SettingsStageB.css, .st-live); the section it shows is the one in the
// address, which this page shares with it.
const SettingsView = lazy(loadSettingsView);

// The full live section for the two the frames draw; the others are live already.
const FULL = new Set(['account', 'connections']);

export default function SettingsStageB() {
  const { profile, user, themeMode, premiumExtras } = useApp();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const premium = usePremium(profile);
  const userId = user?.id ?? null;

  // Back from Stripe (?checkout=): the live Billing section reads
  // that, says thank you and re-reads the plan, so it is the one to show. It
  // then moves the address to ?section=billing itself.
  const fromStripe = searchParams.has('checkout');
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
  // "Try themes" on the appearance row while every theme is open in the 14
  // days, until Themes is opened (core appHints.js). It then leads to Themes,
  // which has the Light / Dark / System control too.
  const themesHint = themesHintShows(
    { isPremium: profile ? isPremiumProfile(profile) : null, plan },
    parseAppHints(userId ? readStorage(appHintsKey(userId)) : null),
  );

  // 'settings': See what you get.
  const [paywall, setPaywall] = useState(/** @type {'settings' | null} */ (null));

  const [deleting, setDeleting] = useState(false);
  // People you follow: how many, and the list behind the row. Following is
  // Premium, so a Free account with nobody followed gets the upgrade sheet.
  const people = usePeopleFollows(PERSON_ALERTS_ENABLED ? userId : null);
  const [followSheet, setFollowSheet] = useState(false);

  const go = (id, options) => navigate(settingsStageBPath(id, options));
  const onRow = (rowId) => {
    const more = settingsStageBMoreSection(rowId);
    if (more) { go(more, { all: FULL.has(more) }); return; }
    switch (rowId) {
      // Home holds the layout and the sheet, so the row opens it there.
      case 'customizeHome': navigate('/home?customize=1'); break;
      case 'appearance': if (themesHint) navigate('/settings/themes'); else go('account', { all: true }); break;
      case 'email': go('account', { all: true }); break;
      case 'region': go('viewing'); break;
      case 'track': setChangingTrack(true); break;
      case 'importFrom': go('connections'); break;
      case 'exportData': go('privacy'); break;
      // A member is shown what the membership includes; everyone else, the offer.
      case 'seePremium': if (premium.isPremium) go('billing'); else setPaywall('settings'); break;
      case 'manage': premium.openPortal(); break;
      case 'deleteAccount': setDeleting(true); break;
      // Following is a Premium extra: members and the 14 days (core premiumExtrasOn).
      case 'following': if (premiumExtras === true || people.follows.length > 0) navigate('/settings/people'); else setFollowSheet(true); break;
      default: break;
    }
  };

  const groups = settingsStageBGroups({
    email: user?.email || '',
    region: profile?.region || null,
    themeMode,
    track,
    canManage: premium.canManage,
    billingBusy: premium.busy,
    billingNote: billingNote(premium.billing),
    themesHint,
    following: PERSON_ALERTS_ENABLED && userId && !people.loading ? { count: people.follows.length, premium: premiumExtras === true } : null,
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
        // From a section, back to the list. From the list, back to where you came from.
        onBack={() => {
          if (mode !== 'home') go('account');
          else if (window.history.length > 1) navigate(-1);
          else navigate('/home');
        }}
        onRow={onRow}
        onToggle={() => {}}
        onSummary={() => go('account', { all: true })}
        // The alert switches sit on the first screen, as on iPhone (Savannah, 30 Dec 2026).
        alerts={mode === 'home' && userId ? (
          <>
            <section className="st-group" aria-labelledby="st-group-alerts">
              <h2 id="st-group-alerts" className="st-group-title">{SETTINGS_STAGE_B.groups.alerts}</h2>
              <div className="st-card st-card--alerts">
                <StreamingAlertsSettings userId={userId} />
                <EpisodeAlertsSettings userId={userId} />
              </div>
            </section>
            <MutedFilmsSettings userId={userId} />
          </>
        ) : null}
        imports={mode === 'imports' ? <ImportsStageB userId={userId} /> : null}
        live={mode === 'live' ? <Suspense fallback={<LoadingSpinner />}><SettingsView /></Suspense> : null}
        error={mode === 'live' ? null : premium.error}
      />
      {changingTrack && track && (
        <TrialStageBChoiceView onChoose={type => choose(type, { change: true })} change={{ current: access.freeType, onClose: () => setChangingTrack(false) }} />
      )}
      {paywall === 'settings' && <PaywallStageBView premium={premium} onClose={() => setPaywall(null)} />}
      {deleting && <DeleteAccountStageB onClose={() => setDeleting(false)} />}
      {followSheet && <UpgradeSheet reason="alerts" onClose={() => setFollowSheet(false)} />}
    </>
  );
}
