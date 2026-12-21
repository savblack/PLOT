/**
 * The question asked when the 14 days of everything are over: go Premium, or
 * pick the one thing to keep tracking for free. The RN counterpart of web's
 * FreePlanChoice.jsx; when to ask, what each answer means and the save itself
 * live in @plot/core (useFreePlan, freeType).
 *
 * The same sheet changes an earlier answer from Settings (FreePlanChangeSheet,
 * opened by the Free plan row in app/(app)/settings.tsx), where it has Cancel.
 *
 * The question can be put away (Not now, the backdrop, the back gesture):
 * asked once the 14 days are over, until it is answered or put away on this
 * device. Putting it away changes nothing, because with no answer movies and
 * TV stay free (shouldAskFreeType). Its other ways out are the answers and a
 * quiet link to Settings (sign out, delete account, and the Premium page the
 * first button opens), where it steps aside.
 *
 * "Go Premium" only draws where the phone may link out to purchase
 * (usePremiumCheckout().allowed: the US storefront), like every other Premium
 * link in the app. Elsewhere the question is only the pick.
 */
import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { usePathname, useRouter, useSegments, type Href } from 'expo-router';
import { FREE_TYPE_QUESTION_DISMISSED, TYPE_GROUPS, freeTypeQuestionKey, shouldAskFreeType } from '@plot/core/freeType.js';
import { VIEW_TITLES } from '@plot/core/navigation.js';
import { useFreePlan } from '@plot/core/useFreePlan.js';
import { isPremiumProfile } from '@plot/core/premium.js';
import { FREE_PLAN } from '@plot/core/copy/freePlan.js';
import { PLANS_PAGE } from '@plot/core/copy/plansPage.js';
import { useAppData } from '../contexts/AppDataContext';
import { useTheme } from '../contexts/ThemeContext';
import { PREMIUM_SETTINGS_PATH } from '../lib/premium';
import { readStorage, writeStorage } from '../lib/storage';
import { usePremiumCheckout } from '../lib/usePremiumCheckout';
import { Palette, fontFamily, fontSize, spacing } from '../lib/tokens';
import BottomSheet from './BottomSheet';
import Button, { TextLink } from './Button';
import Chip from './Chip';

type FreeType = 'screen' | 'books' | 'games' | 'anime';

export default function FreePlanChoice() {
  const { userId, profile } = useAppData();
  const pathname = usePathname();
  const segments = useSegments();
  const isPremium = profile ? isPremiumProfile(profile) : null;
  const { plan, choose } = useFreePlan({ userId, isPremium, source: 'trial_end' });
  // Put away on this device. Unknown (null) until the device has been asked, so the
  // question never flashes up for someone who already put it away.
  const key = userId ? freeTypeQuestionKey(userId) : null;
  const [stored, setStored] = useState<{ key: string; dismissed: boolean } | null>(null);
  useEffect(() => {
    if (!key) return undefined;
    let live = true;
    void readStorage(key).then((value) => { if (live) setStored({ key, dismissed: value === FREE_TYPE_QUESTION_DISMISSED }); });
    return () => { live = false; };
  }, [key]);
  const dismissed = stored && stored.key === key ? stored.dismissed : null;
  const putAway = () => {
    if (!key) return;
    void writeStorage(key, FREE_TYPE_QUESTION_DISMISSED);
    setStored({ key, dismissed: true });
  };
  // Only inside the app itself: not over sign-in or onboarding. Settings
  // stays usable.
  if (dismissed !== false || !shouldAskFreeType(plan, { isPremium: isPremium === true }) || segments[0] !== '(app)' || pathname.startsWith('/settings')) return null;
  return <ChoiceSheet onChoose={choose} onDismiss={putAway} />;
}

/**
 * Changing an earlier answer, from the Free plan row in Settings: the one
 * kept now is not offered, there is no pitch, and it can be closed.
 */
export function FreePlanChangeSheet({ current, onChange, onClose }: {
  current: FreeType;
  onChange: (type: string) => Promise<{ ok: boolean; freeType: string | null; alreadyChosen: boolean }>;
  onClose: () => void;
}) {
  return <ChoiceSheet onChoose={onChange} change={{ current, onClose }} />;
}

function ChoiceSheet({ onChoose, onDismiss, change = null }: {
  onChoose: (type: string) => Promise<{ ok: boolean; freeType: string | null; alreadyChosen: boolean }>;
  /** Puts the question away; not for a change. With no answer, movies and TV stay free. */
  onDismiss?: () => void;
  change?: { current: FreeType; onClose: () => void } | null;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const router = useRouter();
  const checkout = usePremiumCheckout(true);
  const [picked, setPicked] = useState<FreeType | null>(null);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const confirm = async () => {
    if (!picked || saving) return;
    setSaving(true);
    setProblem(null);
    const result = await onChoose(picked);
    // On success the plan is read again and the question goes away with it.
    if (result.ok) { change?.onClose(); return; }
    setProblem(!result.alreadyChosen || !result.freeType ? FREE_PLAN.choice.failed
      : change ? FREE_PLAN.settings.tooSoon
        : FREE_PLAN.choice.taken(FREE_PLAN.names[result.freeType as FreeType]));
    setSaving(false);
  };

  return (
    <BottomSheet
      visible
      // The question can be put away (Not now); the backdrop and the back
      // gesture do that too. A change from Settings has Cancel.
      onClose={saving ? () => {} : change ? change.onClose : onDismiss ?? (() => {})}
      closeLabel={change || onDismiss ? undefined : null}
      title={change ? FREE_PLAN.settings.changeTitle : FREE_PLAN.choice.title}
      footer={(
        <View style={styles.foot}>
          {/* Sign out and delete account live there, and stay reachable. */}
          {change ? <View /> : (
            <View style={styles.links}>
              <TextLink quiet label={(VIEW_TITLES as Record<string, string>).settings} onPress={() => router.push('/(app)/settings' as Href)} />
              {onDismiss ? <TextLink quiet label={FREE_PLAN.choice.skip} onPress={onDismiss} /> : null}
            </View>
          )}
          <Button
            variant="secondary"
            label={picked ? FREE_PLAN.choice.confirm(FREE_PLAN.names[picked]) : FREE_PLAN.choice.pickHeading}
            disabled={!picked}
            busy={saving}
            onPress={confirm}
          />
        </View>
      )}
    >
      <Text style={styles.body}>
        {change
          ? FREE_PLAN.settings.changeBody(FREE_PLAN.names[change.current])
          : `${checkout.allowed ? FREE_PLAN.choice.body : FREE_PLAN.choice.bodyPickOnly} ${FREE_PLAN.choice.kept}`}
      </Text>
      {!change && checkout.allowed && (
        <Button
          variant="primary"
          size="sm"
          label={PLANS_PAGE.goPremium.plain}
          onPress={() => router.push(PREMIUM_SETTINGS_PATH as Href)}
          style={styles.premium}
        />
      )}
      <View style={change ? styles.pickOnly : styles.pick}>
        <Text style={styles.heading} accessibilityRole="header">{FREE_PLAN.choice.pickHeading}</Text>
        <View style={styles.options} accessibilityRole="radiogroup" accessibilityLabel={FREE_PLAN.choice.pickHeading}>
          {(TYPE_GROUPS as readonly FreeType[]).filter((type) => type !== change?.current).map((type) => (
            <Chip
              key={type}
              accessibilityRole="radio"
              label={FREE_PLAN.names[type]}
              selected={picked === type}
              disabled={saving}
              onPress={() => { setPicked(type); setProblem(null); }}
            />
          ))}
        </View>
        <Text style={styles.note}>{change ? FREE_PLAN.settings.changeAgain : `${FREE_PLAN.choice.changeLater} ${FREE_PLAN.choice.skipNote}`}</Text>
        {!!problem && <Text style={styles.error} accessibilityRole="alert">{problem}</Text>}
      </View>
    </BottomSheet>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  body: { fontFamily: fontFamily.sans, fontSize: fontSize.md, lineHeight: 22, color: colors.textSecondary },
  premium: { alignSelf: 'flex-start' },
  pick: { paddingTop: spacing.lg, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, gap: spacing.sm },
  pickOnly: { gap: spacing.sm },
  heading: { fontFamily: fontFamily.sansBold, fontSize: fontSize.xs, color: colors.textSecondary },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  note: { fontFamily: fontFamily.sans, fontSize: fontSize.xs, lineHeight: 17, color: colors.textSecondary },
  error: { fontFamily: fontFamily.sans, fontSize: fontSize.xs, color: colors.danger },
  links: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  foot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
});
