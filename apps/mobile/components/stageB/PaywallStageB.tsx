/**
 * The Premium paywall (Figma "Mobile / Premium / Paywall", the "UpgradeSheet"
 * component; Stage B). The iPhone counterpart of web's
 * components/stageB/PaywallStageB.jsx and PaywallStageBView.jsx, shown by
 * components/UpgradeSheet.tsx in place of the current sheet while
 * STAGE_B_ENABLED is on, so every caller of UpgradeSheet gets it.
 *
 * Restyled, not rewired. It takes the live sheet's props and does what the
 * live sheet does with them, through the same code:
 * - billing is read with usePremiumCheckout (the storefront rule, the
 *   waitlist, the trial promise);
 * - the gate is reported with reportUpgradeSheetGateHit / GateViewed;
 * - the button says checkout.label and calls checkout.start(plan), or
 *   checkout.joinWaitlist() while checkout is closed.
 * Nothing here talks to Stripe, Apple or the database itself. There is no
 * in-app purchase on the phone (lib/usePremiumCheckout.ts), so there is
 * nothing to restore.
 *
 * What the sheet may offer (plans, the trial, the sentence under the button)
 * is @plot/core/paywallStageB.js, and the wording is copy/settingsStageB.js,
 * both shared with web. Prices are the ones the live sheet prints.
 */
import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SETTINGS_STAGE_B } from '@plot/core/copy/settingsStageB.js';
import { PLANS_PAGE } from '@plot/core/copy/plansPage.js';
import { PAYWALL_PLANS, paywallOffer, paywallTerms, type PaywallPlan } from '@plot/core/paywallStageB.js';
import { reportUpgradeSheetGateHit, reportUpgradeSheetGateViewed, upgradeSheetContent, type UpgradeReason } from '@plot/core/upgradeSheet.js';
import { useTheme } from '../../contexts/ThemeContext';
import { Palette, fontFamily, fontSize, radii, spacing } from '../../lib/tokens';
import { usePremiumCheckout } from '../../lib/usePremiumCheckout';
import BottomSheet from '../BottomSheet';
import Button, { TextLink } from '../Button';
import Icon from '../Icon';

const P = SETTINGS_STAGE_B.paywall;
// How long the offer waits for the first billing read before showing anyway
// (the same wait as the live sheet).
const HOLD_MS = 700;

type SheetProps = {
  visible: boolean;
  onClose: () => void;
  /** Told when the viewer presses the purchase button, before checkout starts
   *  (the trial prompt counts that as a click, not a dismissal). */
  onAction?: (target: 'checkout' | 'plans', plan?: string) => void;
  /** False only for the proactive prompt, so it cannot register its own hold. */
  holdTrialPrompt?: boolean;
};

/**
 * The sheet on its own, with no gate behind it: Settings' "See what you get"
 * opens this. A gate (a Free viewer reaching a Premium feature) uses the
 * default export, which also reports it.
 */
export function PaywallStageBSheet({ visible, onClose, onAction, holdTrialPrompt = true }: SheetProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const checkout = usePremiumCheckout(visible);
  // Yearly first, as on the live sheet and the plans page.
  const [plan, setPlan] = useState<PaywallPlan>('yearly');
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    if (!visible || checkout.billingReady !== false) return undefined;
    const timer = setTimeout(() => setWaited(true), HOLD_MS);
    return () => clearTimeout(timer);
  }, [visible, checkout.billingReady]);

  // Nothing is for sale while checkout is closed (the waitlist), or on a
  // storefront where Apple does not allow the link out: no plans and no price
  // line then, as on the live sheet.
  const offer = paywallOffer({
    checkoutAvailable: checkout.allowed && !checkout.closed,
    trialEligible: checkout.trialEligible,
    freeDaysUntil: checkout.freeDaysUntil,
    billingReady: checkout.billingReady,
  }, waited);
  const terms = paywallTerms(offer, plan);

  // The live sheet's purchase, unchanged.
  const purchase = async () => {
    if (checkout.closed) { checkout.joinWaitlist(); return; }
    onAction?.('checkout', plan);
    if ((await checkout.start(plan)) === 'opened') onClose();
  };

  return (
    <BottomSheet visible={visible} onClose={onClose} maxHeight="92%" holdTrialPrompt={holdTrialPrompt}>
      <View style={styles.head}>
        <Icon name="spark" filled size={28} color={colors.accentSecondary} />
        <Text style={styles.title} accessibilityRole="header">{P.title}</Text>
        <Text style={styles.subtitle}>{P.subtitle}</Text>
      </View>

      <View style={styles.features} accessibilityLabel={P.featuresLabel}>
        {P.featuresIphone.map(feature => (
          <View key={feature} style={styles.feature}>
            <View style={styles.featureMark}><Icon name="spark" filled size={16} color={colors.accentSecondary} /></View>
            <Text style={styles.featureText}>{feature}</Text>
          </View>
        ))}
      </View>

      <View
        style={[styles.offer, offer.pending && styles.pending]}
        pointerEvents={offer.pending ? 'none' : 'auto'}
        accessibilityElementsHidden={offer.pending}
        importantForAccessibility={offer.pending ? 'no-hide-descendants' : 'auto'}
      >
        {offer.open && (
          <View style={styles.plans} accessibilityRole="radiogroup" accessibilityLabel={P.planLabel}>
            {PAYWALL_PLANS.map(option => {
              const on = plan === option.id;
              return (
                <TouchableOpacity
                  key={option.id}
                  style={[styles.plan, on && styles.planOn, checkout.busy && styles.planOff]}
                  onPress={() => setPlan(option.id)}
                  disabled={checkout.busy}
                  activeOpacity={0.7}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: on, disabled: checkout.busy }}
                  accessibilityLabel={`${option.name}, ${option.price}`}
                >
                  <View style={styles.planText}>
                    <Text style={styles.planName} numberOfLines={1}>{option.name}</Text>
                    <Text style={styles.planPrice} numberOfLines={1}>{option.price}</Text>
                  </View>
                  <View style={[styles.planMark, on && styles.planMarkOn]}>
                    {on && <Icon name="check" size={12} strokeWidth={2.5} color={colors.onAccentFill} />}
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        )}

        <View style={styles.actions}>
          {checkout.allowed && (
            <Button variant="primary" label={checkout.label} onPress={() => { void purchase(); }} busy={checkout.busy} />
          )}
          <TextLink label={P.notNow} onPress={onClose} disabled={checkout.busy} style={styles.later} />
        </View>

        {/* Stripe charges in the buyer's local currency, as on web and the Plans page. */}
        {!!terms && <Text style={styles.terms}>{terms} {PLANS_PAGE.premium.localCurrency}</Text>}
      </View>
      {checkout.allowed && checkout.closed && <Text style={styles.note} accessibilityRole="text">{PLANS_PAGE.checkoutClosedDetail}</Text>}
      {!!checkout.error && <Text style={styles.note} accessibilityRole="alert">{checkout.error}</Text>}
    </BottomSheet>
  );
}

/**
 * The live UpgradeSheet's props, so it can stand in for it. `family`, `kept`
 * and `onCompare` are accepted so every caller passes what it always has; the
 * new sheet has one message and no "See everything" link, so it does not show
 * them. The reason is still what gets reported.
 */
export default function PaywallStageB({ visible, reason, family, kept = false, onClose, onAction, holdTrialPrompt = true }: SheetProps & {
  reason: UpgradeReason;
  family?: string;
  kept?: boolean;
  onCompare: () => void;
}) {
  // The live sheet's rule for a reason that was cut and has no copy: nothing opens.
  const shown = !!upgradeSheetContent(reason, { family, kept });
  useEffect(() => {
    if (!visible || !shown) return;
    reportUpgradeSheetGateHit(reason);
    reportUpgradeSheetGateViewed(reason);
  }, [visible, shown, reason]);
  if (!shown) return null;
  return <PaywallStageBSheet visible={visible} onClose={onClose} onAction={onAction} holdTrialPrompt={holdTrialPrompt} />;
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  head: { gap: spacing.sm, marginTop: spacing.xs },
  title: { fontFamily: fontFamily.display, fontSize: 24, lineHeight: 30, letterSpacing: -0.48, color: colors.textPrimary },
  subtitle: { fontFamily: fontFamily.sans, fontSize: fontSize.md, lineHeight: 22, color: colors.textSecondary },

  features: { gap: spacing.md, marginTop: spacing.xs },
  feature: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  // Lines the mark up with the first line of a feature that wraps.
  featureMark: { height: 22, justifyContent: 'center' },
  featureText: { flex: 1, fontFamily: fontFamily.sans, fontSize: fontSize.md, lineHeight: 22, color: colors.textPrimary },

  // The plans, the buttons and the price line, as one block. Held back (space
  // kept) until the billing read says which version applies.
  offer: { gap: spacing.lg, marginTop: spacing.sm },
  pending: { opacity: 0 },
  plans: { flexDirection: 'row', gap: spacing.sm },
  // The chosen plan takes the accent line (selection is an approved accent use).
  plan: { flex: 1, flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm, minHeight: 68, padding: 14, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceRaised },
  planOn: { borderWidth: 2, padding: 13, borderColor: colors.accent, backgroundColor: colors.surface },
  planOff: { opacity: 0.6 },
  planText: { flex: 1, minWidth: 0, gap: 2 },
  planName: { fontFamily: fontFamily.sansBold, fontSize: fontSize.md, lineHeight: 22, color: colors.textPrimary },
  planPrice: { fontFamily: fontFamily.sans, fontSize: fontSize.sm, lineHeight: 18, color: colors.textSecondary },
  planMark: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: colors.borderStrong },
  planMarkOn: { borderWidth: 0, backgroundColor: colors.accentFill },

  actions: { flexDirection: 'row', alignItems: 'center', gap: spacing.xl },
  later: { minHeight: 44 },
  terms: { fontFamily: fontFamily.sans, fontSize: fontSize.sm, lineHeight: 19, color: colors.textSecondary },
  note: { padding: spacing.md, borderRadius: radii.md, backgroundColor: colors.surfaceSunken, fontFamily: fontFamily.sans, fontSize: fontSize.sm, lineHeight: 20, color: colors.textPrimary },
});
