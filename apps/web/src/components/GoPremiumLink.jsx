// The signed-in Go Premium link (core/goPremiumLink.js): the "Go Premium · 7
// days free" line in the avatar menu and the Settings account card. It uses
// the single Premium spark. It opens the existing Premium page, /pricing,
// where the existing Checkout lives; it never starts a checkout itself. Draws
// nothing for a Premium member, while billing is still being read, or signed
// out. (The iPhone drawer's chip variant is mobile-only.)
import { useLocation, useNavigate } from 'react-router-dom';
import { isPremiumProfile } from '@plot/core/premium.js';
import { trialEligible } from '@plot/core/billing.js';
import { goPremiumLink } from '@plot/core/goPremiumLink.js';
import { useBillingStatusResult } from '@plot/core/useBillingStatus.js';
import { EVENTS, track } from '../lib/analytics.js';
import { premiumPlansPath } from '../utils/premiumExplore.js';
import PremiumMark from './PremiumMark.jsx';
import './GoPremiumLink.css';

/** @param {{ id?: string | null, is_premium?: boolean } | null | undefined} profile */
function useGoPremiumLink(profile) {
  const userId = profile?.id ?? null;
  const { data: billing, ready } = useBillingStatusResult(userId);
  return goPremiumLink({
    signedIn: !!userId,
    isPremium: isPremiumProfile(profile) || billing?.isPremium === true,
    billingReady: ready,
    trialEligible: trialEligible(billing),
  });
}

/**
 * @param {{
 *   profile: { id?: string | null, is_premium?: boolean } | null | undefined,
 *   placement: 'settings' | 'account_menu',
 *   className?: string,
 *   role?: string,
 *   onBeforeNavigate?: () => void,
 * }} props  onBeforeNavigate closes the menu the link sits in.
 */
export default function GoPremiumLink({ profile, ...props }) {
  const link = useGoPremiumLink(profile);
  // Router hooks only once there is a link to draw, so a host rendered outside
  // a router (a Storybook menu) still works when the link is hidden.
  if (!link) return null;
  return <GoPremiumAnchor link={link} {...props} />;
}

function GoPremiumAnchor({ link, placement, className, role, onBeforeNavigate }) {
  const navigate = useNavigate();
  const location = useLocation();
  const to = premiumPlansPath(`${location.pathname}${location.search}`);
  const go = (event) => {
    event.preventDefault();
    track(EVENTS.PREMIUM_LINK_CLICKED, { placement, trial: link.trial });
    onBeforeNavigate?.();
    navigate(to);
  };
  return (
    <a href={to} role={role} className={`go-premium-link${className ? ` ${className}` : ''}`} onClick={go}>
      <span className="go-premium-link-mark" aria-hidden="true"><PremiumMark /></span>
      <span>{link.label}</span>
    </a>
  );
}
