/**
 * Customize Home on the iPhone's Stage B Home: which of the movable shelves
 * show, their order, and (Premium) the pinned shelves at the top. The same
 * saved layout as web's Customize Home (profiles.home_layout through
 * @plot/core/useHomeLayout.js, rules in homeLayout.js and homePins.js), so a
 * change on one app shows on the other.
 *
 * System UI, not a port of web's sheet: a page sheet with a plain grouped
 * list. A switch shows or hides a shelf; tapping a row opens the system
 * action sheet to move it (React Native has no system edit-and-reorder list).
 * Changes save as they are made, as on web, so the only button is Done.
 *
 * Free viewers can reorder and hide shelves, as on web. Pinned shelves are
 * Premium: a Free viewer sees why and See Premium where the storefront allows
 * a link to buy (usePremiumCheckout().allowed, US only); elsewhere the pinned
 * group is left out. Web's Look group (density and card style) is not here:
 * the iPhone Home does not draw those settings.
 */
import { useMemo, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import { MAX_HOME_PINS, stageBMoveIndex, stageBShelfOrder, isDefaultStageBShelves, type HomePin } from '@plot/core/homeLayout.js';
import { pinLabel, pinOptions } from '@plot/core/homePins.js';
import { CUSTOM_LOOKS_ENABLED } from '@plot/core/features.js';
import { DISCOVER_VIEW } from '@plot/core/copy/discoverView.js';
import { COMMON } from '@plot/core/copy/common.js';
import { useHomeLayout } from '@plot/core/useHomeLayout.js';
import { HOME_STAGE_B } from '@plot/core/copy/homeStageB.js';
import { useRouter, type Href } from 'expo-router';
import { useAppData } from '../../contexts/AppDataContext';
import { useLinkOutAllowed } from '../../lib/useLinkOutAllowed';
import { PREMIUM_SETTINGS_PATH } from '../../lib/premium';
import { useTheme } from '../../contexts/ThemeContext';
import { chooseAction } from '../../lib/actionSheet';
import { Palette, fontFamily, fontSize, radii, spacing } from '../../lib/tokens';
import PageSheet from '../PageSheet';
import UpgradeSheet from '../UpgradeSheet';

const C = DISCOVER_VIEW.customize;

type Layout = ReturnType<typeof useHomeLayout>;

export default function CustomizeHomeSheet({
  visible, onClose, homeLayout, shelfLabels, premium, canUpgrade, lists, onCompare,
}: {
  visible: boolean;
  onClose: () => void;
  /** The one useHomeLayout Home draws from, so the page re-flows as rows change. */
  homeLayout: Layout;
  shelfLabels: Record<string, string>;
  premium: boolean;
  /** The storefront allows a link to buy Premium (US). */
  canUpgrade: boolean;
  lists: { id: string; name?: string }[];
  /** See everything in Premium, from the upgrade sheet. */
  onCompare: () => void;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [upgrade, setUpgrade] = useState(false);
  const { layout, error } = homeLayout;
  // Person pins need Follows, which is off (features.js): none is offered or listed.
  const follows: never[] = [];
  const shelves = stageBShelfOrder(layout);
  const pins = (layout.pins as HomePin[]).filter(pin => pin.kind !== 'person');
  const full = layout.pins.length >= MAX_HOME_PINS;
  const showPins = CUSTOM_LOOKS_ENABLED && (premium || canUpgrade);

  if (!visible) return null;

  const moveShelf = async (id: string, index: number) => {
    const label = shelfLabels[id] ?? id;
    const picked = await chooseAction({
      title: label,
      options: [
        { label: C.moveUpAction, disabled: index === 0 },
        { label: C.moveDownAction, disabled: index === shelves.length - 1 },
      ],
    });
    if (picked == null) return;
    const to = stageBMoveIndex(layout, id, index + (picked === 0 ? -1 : 1));
    if (to >= 0) homeLayout.move(id, to);
  };

  const editPin = async (pin: HomePin, label: string, index: number) => {
    const picked = await chooseAction({
      title: label,
      options: [
        { label: C.moveUpAction, disabled: index === 0 },
        { label: C.moveDownAction, disabled: index === pins.length - 1 },
        { label: C.unpinAction, destructive: true },
      ],
    });
    if (picked === 0) homeLayout.nudgePin(pin, -1);
    else if (picked === 1) homeLayout.nudgePin(pin, 1);
    else if (picked === 2) homeLayout.unpin(pin);
  };

  const addPin = async () => {
    const options = pinOptions({ layout, lists, follows }).flatMap(group => group.items);
    if (options.length === 0) {
      Alert.alert(C.pinPickerTitle, C.pinNothingToPin);
      return;
    }
    const picked = await chooseAction({ title: C.pinPickerTitle, options: options.map(option => ({ label: option.label })) });
    if (picked != null) homeLayout.pin(options[picked].pin);
  };

  return (
    <PageSheet title={C.title} onClose={onClose} closeLabel={COMMON.done}>
      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        <Text style={styles.intro}>{C.bodyIphone}</Text>
        {error ? <Text style={styles.error} accessibilityRole="alert">{C.saveError}</Text> : null}

        {showPins ? (
          <View style={styles.group}>
            <Text style={styles.groupTitle} accessibilityRole="header">{C.pinsTitle}</Text>
            <View style={styles.list}>
              {premium ? (
                <>
                  {pins.map((pin, index) => {
                    const label = pinLabel(pin, { lists, follows }) ?? C.pinGone;
                    return (
                      <TouchableOpacity
                        key={`${pin.kind}:${pin.id}`}
                        style={[styles.row, index > 0 && styles.rowEdge]}
                        activeOpacity={0.6}
                        onPress={() => { void editPin(pin, label, index); }}
                        accessibilityRole="button"
                        accessibilityHint={C.pinsBodyIphone}
                      >
                        <Text style={styles.rowLabel} numberOfLines={1}>{label}</Text>
                      </TouchableOpacity>
                    );
                  })}
                  <TouchableOpacity
                    style={[styles.row, pins.length > 0 && styles.rowEdge]}
                    activeOpacity={0.6}
                    disabled={full}
                    onPress={() => { void addPin(); }}
                    accessibilityRole="button"
                    accessibilityState={{ disabled: full }}
                  >
                    <Text style={[styles.rowAction, full && styles.rowMuted]} numberOfLines={2}>{full ? C.pinLimit(MAX_HOME_PINS) : C.pinAction}</Text>
                  </TouchableOpacity>
                </>
              ) : (
                <TouchableOpacity style={styles.row} activeOpacity={0.6} onPress={() => setUpgrade(true)} accessibilityRole="button">
                  <Text style={styles.rowAction}>{C.pinsUpgrade}</Text>
                </TouchableOpacity>
              )}
            </View>
            <Text style={styles.footnote}>{premium ? (pins.length ? C.pinsBodyIphone : C.pinsBody) : C.pinsLocked}</Text>
          </View>
        ) : null}

        <View style={styles.group}>
          <Text style={styles.groupTitle} accessibilityRole="header">{C.shelvesTitle}</Text>
          <View style={styles.list}>
            {shelves.map((id, index) => {
              const label = shelfLabels[id] ?? id;
              const shown = !layout.hidden.includes(id);
              return (
                <View key={id} style={[styles.row, index > 0 && styles.rowEdge]}>
                  <TouchableOpacity
                    style={styles.rowMain}
                    activeOpacity={0.6}
                    onPress={() => { void moveShelf(id, index); }}
                    accessibilityRole="button"
                    accessibilityLabel={label}
                    accessibilityValue={shown ? undefined : { text: C.hiddenTag }}
                    accessibilityHint={C.bodyIphone}
                  >
                    <Text style={[styles.rowLabel, !shown && styles.rowMuted]} numberOfLines={1}>{label}</Text>
                  </TouchableOpacity>
                  <Switch
                    value={shown}
                    onValueChange={on => homeLayout.setVisible(id, on)}
                    trackColor={{ true: colors.accent, false: colors.borderStrong }}
                    // The shelf's name; the system switch reads its own On or Off.
                    accessibilityLabel={label}
                    accessibilityState={{ checked: shown }}
                  />
                </View>
              );
            })}
          </View>
        </View>

        <View style={styles.group}>
          <View style={styles.list}>
            <TouchableOpacity
              style={styles.row}
              activeOpacity={0.6}
              disabled={isDefaultStageBShelves(layout)}
              onPress={homeLayout.resetShelves}
              accessibilityRole="button"
              accessibilityState={{ disabled: isDefaultStageBShelves(layout) }}
            >
              <Text style={[styles.rowAction, isDefaultStageBShelves(layout) && styles.rowMuted]}>{C.reset}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </ScrollView>
      <UpgradeSheet
        visible={upgrade}
        reason="pins"
        onClose={() => setUpgrade(false)}
        onCompare={() => { setUpgrade(false); onCompare(); }}
      />
    </PageSheet>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  body: { paddingHorizontal: spacing.lg, paddingTop: spacing.md, paddingBottom: spacing.xxl },
  intro: { fontFamily: fontFamily.sans, fontSize: fontSize.sm, lineHeight: 20, color: colors.textSecondary, marginBottom: spacing.lg },
  error: { fontFamily: fontFamily.sans, fontSize: fontSize.sm, lineHeight: 20, color: colors.danger, marginBottom: spacing.md },
  // An inset grouped list: a small heading, rows on the surface, hairlines between them.
  group: { marginBottom: spacing.xl },
  groupTitle: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.xs, letterSpacing: 0.4, textTransform: 'uppercase', color: colors.textMuted, marginBottom: spacing.sm, marginLeft: spacing.md },
  list: { borderRadius: radii.md, backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 48, paddingHorizontal: spacing.md },
  rowEdge: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  rowMain: { flex: 1, minHeight: 48, justifyContent: 'center' },
  rowLabel: { fontFamily: fontFamily.sans, fontSize: fontSize.md, color: colors.textPrimary },
  rowAction: { fontFamily: fontFamily.sansBold, fontSize: fontSize.md, color: colors.textPrimary },
  rowMuted: { color: colors.textMuted },
  footnote: { fontFamily: fontFamily.sans, fontSize: fontSize.xs, lineHeight: 16, color: colors.textMuted, marginTop: spacing.sm, marginHorizontal: spacing.md },
});

/**
 * The "Customize Home" link and its sheet, for a Home page that does not draw
 * the shelves itself: the Get set up page, which used to have no way in until
 * setup was finished or closed. The returning page (HomeShelvesStageB) keeps
 * its own, sharing its useHomeLayout with the shelves it draws.
 */
export function CustomizeHomeLink() {
  const { colors } = useTheme();
  const router = useRouter();
  const { customLists, profile, userId, refreshProfile, premiumExtras } = useAppData();
  const homeLayout = useHomeLayout({ userId, saved: profile?.home_layout, onPersisted: refreshProfile });
  const [open, setOpen] = useState(false);
  // A Premium extra: members and the 14 days (core freeType.js premiumExtrasOn).
  const premium = premiumExtras === true;
  const canUpgrade = useLinkOutAllowed(!premium && !!userId);
  const lists: { id: string; name?: string }[] = customLists?.lists ?? [];
  const P = HOME_STAGE_B.page;
  const shelfLabels: Record<string, string> = { weekly: P.weekly.title, streaming: P.streaming.title, anticipated: P.anticipated.title, platforms: P.charts.title };
  if (!userId) return null;
  return (
    <>
      <TouchableOpacity
        style={linkStyles.customize}
        activeOpacity={0.7}
        onPress={() => setOpen(true)}
        hitSlop={{ top: 8, bottom: 8 }}
        accessibilityRole="button"
        accessibilityLabel={C.title}
      >
        <Text style={[linkStyles.customizeText, { color: colors.textSecondary }]}>{C.title}</Text>
      </TouchableOpacity>
      <CustomizeHomeSheet
        visible={open}
        onClose={() => setOpen(false)}
        homeLayout={homeLayout}
        shelfLabels={shelfLabels}
        premium={premium}
        canUpgrade={canUpgrade}
        lists={lists}
        onCompare={() => { setOpen(false); router.push(PREMIUM_SETTINGS_PATH as Href); }}
      />
    </>
  );
}

// The same as the returning page's link (HomeShelvesStageB.tsx).
const linkStyles = StyleSheet.create({
  customize: { alignSelf: 'center', minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.md },
  customizeText: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.sm },
});
