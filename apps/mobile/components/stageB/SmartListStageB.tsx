/**
 * Smart lists and "New smart list" (Figma "Mobile / Smart lists" and
 * "Mobile / New smart list"; Stage B). The iPhone counterpart of web's
 * components/stageB/SmartListStageB.jsx, SmartListStageBView.jsx and the two
 * SmartListStageBDialog files. Which rule rows there are, a card's summary and
 * every word are @plot/core/smartListStageB.js and copy/smartListStageB.js, so
 * the two apps list and say the same things; what a rule means and how one
 * changes is @plot/core/smartLists.js (read through lib/smartListModel.ts).
 *
 * Nothing is read, saved or gated in a new way. The lists are the ones the
 * current Library shows (useAppData().customLists.smartLists), each opens the
 * current smart list screen (/(app)/smart-list/:id), and creating one follows
 * the current flow in app/(app)/my-lists.tsx: the same live count
 * (useSmartListPreview), the same save (createSmartList, with Undo), the same
 * Premium gate and PREMIUM_GATE_HIT, and the same kept draft for a Free
 * viewer, who can build rules and see the count.
 *
 * One row per smart list: its name, its rules in a few words, how many
 * matches are new since the last visit, and a chevron. A Free viewer sees a
 * Premium card under the rows; it opens the upgrade sheet. It sits under
 * Library, so there is no back chevron (as the frame draws it).
 *
 * Where it departs from web, because this is a phone: the dialog is the app's
 * full-page sheet (Cancel beside the title, Create pinned at the foot), and a
 * rule's choices open in place under its row, as on web's phone layout.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Image, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { usePathname, useRouter, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { displayPosterPath } from '@plot/core/artwork.js';
import { isCustomListLimitError, isSmartListPremiumError } from '@plot/core/customListCreation.js';
import { findDuplicateCustomList } from '@plot/core/customLists.js';
import { isPremiumProfile } from '@plot/core/premium.js';
import { DEFAULT_REGION } from '@plot/core/regions.js';
import { defaultSmartListRules, isRemovableSmartListRule, serialiseSmartListDraft, smartListDraftKey, smartListGenres } from '@plot/core/smartLists.js';
import { smartListCard, smartListRuleLabel, smartListRuleRows } from '@plot/core/smartListStageB.js';
import { pickerProviderIds } from '@plot/core/tonightPicker.js';
import { useGenreCatalog } from '@plot/core/useGenres.js';
import { useSmartListPreview } from '@plot/core/useSmartListPreview.js';
import { useSmartListNewCounts } from '@plot/core/useSmartListSeen.js';
import { useUserArtwork } from '@plot/core/useUserArtwork.js';
import { SMART_LIST_STAGE_B } from '@plot/core/copy/smartListStageB.js';
import { SMART_LISTS } from '@plot/core/copy/smartLists.js';
import { track, EVENTS } from '../../lib/analytics';
import { PREMIUM_SETTINGS_PATH } from '../../lib/premium';
import {
  applyRule, asAddable, asCatalog, asDraft, asMatches, asMenu, asNamedLists, asRuleKey, asRules, asSmartRow, dropRule, suggestedName,
  type GenreCatalog, type SmartRuleKey, type SmartRules,
} from '../../lib/smartListModel';
import { readStorage, removeStorage, writeStorage } from '../../lib/storage';
import { TAB_BAR_CLEARANCE } from '../../lib/tabBar';
import { posterUrl, Palette, fontFamily, fontSize, radii, spacing } from '../../lib/tokens';
import { useTheme } from '../../contexts/ThemeContext';
import { useAppData } from '../../contexts/AppDataContext';
import Icon from '../Icon';
import { IconChevronRight } from '../icons';
import PageSheet from '../PageSheet';
import { TextInput } from '../TextInput';
import Toggle from '../Toggle';
import UpgradeSheet from '../UpgradeSheet';

const S = SMART_LIST_STAGE_B;
const NONE: never[] = [];
const HIT = { top: 7, bottom: 7, left: 6, right: 6 };

type Styles = ReturnType<typeof makeStyles>;
type Card = { id: string; name: string; summary: string; newCount: number };
type Draft = { name: string; rules: SmartRules };
type Upgrade = { reason: 'smartLists' | 'lists'; kept: boolean };
type RuleRow = { rule: SmartRuleKey; label: string; value: string };

export default function SmartListStageB() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const pathname = usePathname();
  const pathRef = useRef(pathname);
  useEffect(() => { pathRef.current = pathname; }, [pathname]);
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { userId, profile, customLists, screenReadOnly } = useAppData();
  const catalogRaw = useGenreCatalog();
  const catalog = useMemo(() => asCatalog(catalogRaw), [catalogRaw]);
  const premium = isPremiumProfile(profile);

  const smartRows = useMemo(
    () => ((customLists.smartLists || NONE) as unknown[]).flatMap(row => { const smart = asSmartRow(row); return smart ? [smart] : []; }),
    [customLists.smartLists],
  );
  const smartIds = useMemo(() => smartRows.map(row => row.id), [smartRows]);
  const newCounts = useSmartListNewCounts(smartIds, { enabled: premium && smartIds.length > 0 }) as Record<string, number>;
  const cards: Card[] = useMemo(
    () => smartRows.flatMap(row => { const card = smartListCard(row, { catalog, newCount: newCounts[row.id] }); return card ? [card] : []; }),
    [smartRows, catalog, newCounts],
  );
  const loading = !!customLists.loading;

  const [creating, setCreating] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  // Which upgrade sheet is open: smart lists, or the Free list cap.
  const [upgrade, setUpgrade] = useState<Upgrade | null>(null);
  // The sheet keeps its last reason while it slides away.
  const [lastUpgrade, setLastUpgrade] = useState<Upgrade>({ reason: 'smartLists', kept: false });
  const showUpgrade = (next: Upgrade) => { setCreating(false); setLastUpgrade(next); setUpgrade(next); };

  // Smart lists are Premium. The database refuses rules from anyone else.
  const openGate = ({ kept = false } = {}) => {
    track(EVENTS.PREMIUM_GATE_HIT, { feature: 'smart_lists' });
    showUpgrade({ reason: 'smartLists', kept });
  };
  const draftKey = smartListDraftKey(userId);
  const requestCreate = async () => {
    setUpgrade(null);
    setDraft(asDraft(await readStorage(draftKey)));
    setCreating(true);
  };
  // A Free viewer's rules wait in storage, so the dialog opens with them after upgrading.
  const keepDraft = async (name: string, rules: SmartRules) => {
    await writeStorage(draftKey, serialiseSmartListDraft({ name, rules }));
    openGate({ kept: true });
  };
  // Undoing the new list also leaves its screen, if that is still where the viewer is.
  const create = async (name: string, rules: SmartRules) => {
    let createdId = '';
    const created = await customLists.createSmartList(name, rules, {
      undo: true,
      onUndone: () => {
        if (!createdId || !pathRef.current.endsWith(`/smart-list/${createdId}`)) return;
        if (router.canGoBack()) router.back();
        else router.replace('/(app)/my-lists' as Href);
      },
    });
    const row = created && typeof created === 'object' ? created as { id?: unknown } : null;
    const id = typeof row?.id === 'string' ? row.id : '';
    if (!id) return null;
    createdId = id;
    await removeStorage(draftKey);
    setCreating(false);
    router.push(`/(app)/smart-list/${id}` as Href);
    return created;
  };

  return (
    <>
      <ScrollView
        style={styles.screen}
        contentContainerStyle={[styles.page, { paddingTop: insets.top + spacing.sm, paddingBottom: insets.bottom + TAB_BAR_CLEARANCE + spacing.xl }]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.head}>
          <Text style={styles.heading} numberOfLines={1} accessibilityRole="header">{S.title}</Text>
          {screenReadOnly ? null : (
            <TouchableOpacity style={styles.tool} activeOpacity={0.75} onPress={() => { void requestCreate(); }} hitSlop={HIT} accessibilityRole="button">
              <Icon name="plus" size={16} color={colors.textPrimary} />
              <Text style={styles.toolText} numberOfLines={1}>{S.newSmartList}</Text>
            </TouchableOpacity>
          )}
        </View>
        <Text style={styles.intro}>{S.intro}</Text>

        {loading ? (
          <View style={styles.rows} accessible accessibilityRole="progressbar" accessibilityLabel={S.loading}>
            {Array.from({ length: 3 }, (_, i) => <View key={i} style={styles.row}><View style={styles.skeleton} /></View>)}
          </View>
        ) : cards.length === 0 ? (
          <View style={styles.empty} accessibilityLiveRegion="polite">
            <Text style={styles.emptyTitle}>{S.empty.title}</Text>
            <Text style={styles.emptyBody}>{S.empty.body}</Text>
          </View>
        ) : (
          <View style={styles.rows}>
            {cards.map(card => (
              <TouchableOpacity key={card.id} style={styles.row} activeOpacity={0.75} onPress={() => router.push(`/(app)/smart-list/${card.id}` as Href)} accessibilityRole="button" accessibilityLabel={S.openList(card.name)}>
                <View style={styles.rowText}>
                  <Text style={styles.rowTitle}>{card.name}</Text>
                  <Text style={styles.rowMeta}>{card.summary}</Text>
                </View>
                {card.newCount > 0 ? (
                  // New since the last visit: the sage, as on "now at home".
                  <View style={styles.fresh}><Text style={styles.freshText} numberOfLines={1}>{S.newCount(card.newCount)}</Text></View>
                ) : null}
                <IconChevronRight size={20} color={colors.textSecondary} />
              </TouchableOpacity>
            ))}
          </View>
        )}

        {!loading && !premium ? (
          <View style={styles.premium}>
            <View style={styles.rowText}>
              <Text style={styles.rowTitle} accessibilityRole="header">{S.premium.title}</Text>
              <Text style={styles.rowMeta}>{S.premium.body}</Text>
            </View>
            <TouchableOpacity style={styles.premiumPill} activeOpacity={0.75} onPress={() => openGate()} hitSlop={HIT} accessibilityRole="button" accessibilityLabel={S.premium.open}>
              <Text style={styles.premiumPillText} numberOfLines={1}>{S.premium.pill}</Text>
              {/* The sage spark marks Premium. */}
              <Icon name="spark" size={11} color={colors.accentSecondary} filled />
            </TouchableOpacity>
          </View>
        ) : null}
      </ScrollView>

      <UpgradeSheet
        visible={!!upgrade}
        reason={lastUpgrade.reason}
        kept={lastUpgrade.kept}
        onClose={() => setUpgrade(null)}
        onCompare={() => router.push(PREMIUM_SETTINGS_PATH as Href)}
      />
      {creating ? (
        <NewSmartListSheet
          initial={draft}
          lists={asNamedLists([...(customLists.lists || NONE), ...(customLists.smartLists || NONE)])}
          catalog={catalog}
          premium={premium}
          onConfirm={create}
          onClose={() => setCreating(false)}
          onPremium={() => showUpgrade({ reason: 'smartLists', kept: false })}
          onLocked={(name, rules) => { void keepDraft(name, rules); }}
          onLimit={() => showUpgrade({ reason: 'lists', kept: false })}
          styles={styles}
          colors={colors}
        />
      ) : null}
    </>
  );
}

/**
 * New smart list: a name, then the rules one under another ("Media:
 * Movies"). A row opens its choices in place; "Add a rule" offers the filters
 * not set yet. Under them, how many titles match right now and the first few
 * covers. The count, the name that follows the rules and the checks are the
 * current dialog's (components/smart/SmartListDialog.tsx).
 */
function NewSmartListSheet({ initial, lists, catalog, premium, onConfirm, onClose, onPremium, onLocked, onLimit, styles, colors }: {
  initial: Draft | null;
  lists: { id: string; name: string }[];
  catalog: GenreCatalog;
  premium: boolean;
  onConfirm: (name: string, rules: SmartRules) => Promise<unknown>;
  onClose: () => void;
  /** The server said this account is not Premium. */
  onPremium: () => void;
  /** A Free viewer pressed Create: keep the rules and open the upgrade sheet. */
  onLocked: (name: string, rules: SmartRules) => void;
  onLimit: () => void;
  styles: Styles;
  colors: Palette;
}) {
  const artwork = useUserArtwork();
  const { profile, watchlist, history } = useAppData();
  const [rules, setRules] = useState<SmartRules>(() => (
    asRules(initial?.rules) ?? asRules(defaultSmartListRules()) ?? {
      v: 1, source: 'discover', mediaType: 'movie', genreIds: [], era: 'any',
      minScore: null, maxRuntime: null, onlyServices: false, minMyRating: null, hideWatched: true,
    }
  ));
  const [name, setName] = useState(initial?.name ?? '');
  const [nameTouched, setNameTouched] = useState(!!initial?.name);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  // Which row's choices are showing, and a rule picked from "Add a rule" that has no value yet.
  const [open, setOpen] = useState<SmartRuleKey | null>(null);
  const [adding, setAdding] = useState<SmartRuleKey | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const hasServices = pickerProviderIds(profile?.streaming_providers).length > 0;

  // Until the viewer types a name, it follows the rules.
  const suggested = useMemo(() => suggestedName(rules, catalog), [rules, catalog]);
  const shownName = nameTouched ? name : suggested;

  const live = useSmartListPreview({
    rules,
    enabled: true,
    watchlistItems: watchlist?.items ?? NONE,
    historyEntries: history?.entries ?? NONE,
    streamingProviders: profile?.streaming_providers,
    region: profile?.region || DEFAULT_REGION,
    hideKids: !profile?.include_kids_content,
  }) as { count: number | null; items: unknown; loading: boolean; fromTmdb: boolean };
  const posters = asMatches(live.items).slice(0, 5);
  const count = typeof live.count === 'number' ? live.count : null;

  const commit = (next: SmartRules) => { setRules(next); if (error) setError(''); };
  const genres = smartListGenres(catalog, rules.mediaType);
  const set: RuleRow[] = (smartListRuleRows(rules, { genres, hasServices }) as Array<{ rule: unknown; label: string; value: string }>).flatMap(row => {
    const rule = asRuleKey(row.rule);
    return rule ? [{ rule, label: row.label, value: row.value }] : [];
  });
  const rows: RuleRow[] = adding && !set.some(row => row.rule === adding)
    ? [...set, { rule: adding, label: smartListRuleLabel(adding, rules), value: '' }]
    : set;
  const addable = asAddable(rules, hasServices).filter(option => option.rule !== adding);

  const toggle = (rule: SmartRuleKey) => {
    setAddOpen(false);
    setAdding(now => (now === rule && open !== rule ? now : null));
    setOpen(now => (now === rule ? null : rule));
  };
  const choose = (rule: SmartRuleKey, value: string | number | boolean | null, multi: boolean) => {
    // A new media keeps only the genres it offers (applyRule).
    commit(applyRule(rules, rule, value, catalog));
    if (!multi) { setOpen(null); setAdding(null); }
  };
  const remove = (rule: SmartRuleKey) => { commit(dropRule(rules, rule)); setOpen(null); setAdding(null); };
  const add = (rule: SmartRuleKey) => {
    setAddOpen(false);
    if (rule === 'onlyServices') { commit(applyRule(rules, rule, true, catalog)); return; }
    setAdding(rule);
    setOpen(rule);
  };

  const submit = async () => {
    const finalName = shownName.trim();
    if (!finalName || busy) return;
    // A services rule with no services saved would match nothing.
    const saving = asRules(hasServices ? rules : { ...rules, onlyServices: false }) ?? rules;
    if (!premium) { onLocked(finalName, saving); return; }
    const duplicate = findDuplicateCustomList(lists, finalName) as { name?: string } | null;
    if (duplicate?.name) { setError(S.duplicate(duplicate.name)); return; }
    setBusy(true);
    setError('');
    try {
      const saved = await onConfirm(finalName, saving);
      if (!saved) setError(S.couldNotSave);
    } catch (failure) {
      if (isSmartListPremiumError(failure)) { onPremium(); return; }
      if (isCustomListLimitError(failure)) { onLimit(); return; }
      setError(S.couldNotSave);
    } finally {
      setBusy(false);
    }
  };

  return (
    <PageSheet
      title={SMART_LISTS.newSmartList}
      onClose={onClose}
      onSave={() => { void submit(); }}
      saveLabel={busy ? S.creating : S.create}
      canSave={!!shownName.trim() && !busy}
      error={error || null}
    >
      <ScrollView contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <View style={styles.field}>
          <Text style={styles.label}>{S.name}</Text>
          <TextInput
            style={styles.input}
            value={shownName}
            editable={!busy}
            maxLength={80}
            onChangeText={(value) => { setName(value); setNameTouched(true); if (error) setError(''); }}
            returnKeyType="done"
            onSubmitEditing={() => { void submit(); }}
            accessibilityLabel={S.name}
          />
        </View>

        <View style={styles.field}>
          <Text style={styles.section} accessibilityRole="header">{S.showMe}</Text>
          <View style={styles.rules}>
            {rows.map((row, index) => {
              const menu = asMenu(row.rule, rules, catalog);
              const expanded = open === row.rule;
              return (
                <View key={row.rule} style={index > 0 && styles.ruleDivider}>
                  <TouchableOpacity
                    style={styles.rule}
                    activeOpacity={0.7}
                    onPress={() => toggle(row.rule)}
                    accessibilityRole="button"
                    accessibilityState={{ expanded }}
                    accessibilityLabel={row.value ? `${row.label}: ${row.value}` : row.label}
                    accessibilityHint={S.change(row.label)}
                  >
                    <Text style={styles.ruleLabel} numberOfLines={1}>{row.label}</Text>
                    <Text style={styles.ruleValue}>{row.value}</Text>
                    <View style={expanded && styles.chevronOpen}><IconChevronRight size={18} color={colors.textSecondary} /></View>
                  </TouchableOpacity>
                  {expanded ? (
                    <View style={[styles.choices, styles.choicesInRule]} accessibilityLabel={S.change(row.label)}>
                      {menu.choices.map(choice => (
                        <Choice key={String(choice.value)} label={choice.label} on={choice.selected} onPress={() => choose(row.rule, choice.value, menu.multi)} styles={styles} />
                      ))}
                      {isRemovableSmartListRule(row.rule) && row.value ? (
                        <TouchableOpacity style={[styles.choice, styles.choiceRemove]} activeOpacity={0.75} onPress={() => remove(row.rule)} hitSlop={{ top: 7, bottom: 7 }} accessibilityRole="button">
                          {/* Removing is the danger red, never the accent. */}
                          <Text style={[styles.choiceText, styles.choiceRemoveText]} numberOfLines={1}>{S.removeRule}</Text>
                        </TouchableOpacity>
                      ) : null}
                    </View>
                  ) : null}
                </View>
              );
            })}
            {rules.source !== 'history' ? (
              <View style={[styles.rule, rows.length > 0 && styles.ruleDivider]}>
                <Text style={[styles.ruleLabel, styles.switchLabel]}>{S.hideWatched}</Text>
                <Toggle
                  value={rules.hideWatched}
                  onValueChange={() => commit(asRules({ ...rules, hideWatched: !rules.hideWatched }) ?? rules)}
                  accessibilityLabel={S.hideWatched}
                />
              </View>
            ) : null}
          </View>
          {addable.length > 0 ? (
            <View style={styles.add}>
              <TouchableOpacity
                style={styles.addButton}
                activeOpacity={0.75}
                onPress={() => { setOpen(null); setAdding(null); setAddOpen(now => !now); }}
                accessibilityRole="button"
                accessibilityState={{ expanded: addOpen }}
              >
                <Icon name="plus" size={16} color={colors.textPrimary} />
                <Text style={styles.addText} numberOfLines={1}>{S.addRule}</Text>
              </TouchableOpacity>
              {addOpen ? (
                <View style={styles.choices} accessibilityLabel={S.addRule}>
                  {addable.map(option => (
                    <Choice key={option.rule} label={smartListRuleLabel(option.rule, rules)} on={false} onPress={() => add(option.rule)} styles={styles} />
                  ))}
                </View>
              ) : null}
            </View>
          ) : null}
        </View>

        <View style={styles.preview} accessibilityLiveRegion="polite">
          <View style={styles.count}>
            <Text style={styles.countNumber}>{count == null ? (live.loading ? S.counting : S.countFailed) : S.matchNow(count)}</Text>
            {count != null && live.fromTmdb ? <Text style={styles.countSource}>{S.countSource}</Text> : null}
          </View>
          {posters.length > 0 ? (
            <View style={[styles.posters, live.loading && styles.postersStale]}>
              {posters.map(item => {
                const uri = posterUrl(displayPosterPath(artwork.apply(item)), 'w185');
                return (
                  <View key={item.id} style={styles.poster} accessible accessibilityRole="image" accessibilityLabel={item.title}>
                    {/* A real poster carries its own title; only a bare cover prints one. */}
                    {uri
                      ? <Image source={{ uri }} style={StyleSheet.absoluteFill} resizeMode="cover" />
                      : <Text style={styles.posterTitle} numberOfLines={3}>{item.title}</Text>}
                  </View>
                );
              })}
            </View>
          ) : null}
          <Text style={styles.note}>{S.note}</Text>
        </View>
      </ScrollView>
    </PageSheet>
  );
}

function Choice({ label, on, onPress, styles }: { label: string; on: boolean; onPress: () => void; styles: Styles }) {
  return (
    <TouchableOpacity style={[styles.choice, on && styles.choiceOn]} activeOpacity={0.75} onPress={onPress} hitSlop={{ top: 7, bottom: 7 }} accessibilityRole="button" accessibilityState={{ selected: on }}>
      <Text style={[styles.choiceText, on && styles.choiceTextOn]} numberOfLines={1}>{label}</Text>
    </TouchableOpacity>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  page: { paddingHorizontal: spacing.lg, gap: spacing.md },

  // ── The heading, with New smart list ──
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md, minHeight: 44 },
  heading: { flex: 1, minWidth: 0, fontFamily: fontFamily.display, fontSize: 32, lineHeight: 36, letterSpacing: -0.64, color: colors.textPrimary },
  tool: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 36, paddingVertical: 6, paddingHorizontal: 14, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radii.pill, backgroundColor: colors.surfaceRaised },
  toolText: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.sm, lineHeight: 18, color: colors.textPrimary },
  intro: { marginBottom: spacing.xs, fontFamily: fontFamily.sans, fontSize: fontSize.md, lineHeight: 22, color: colors.textSecondary },

  // ── One card per list ──
  rows: { gap: spacing.md },
  row: { minHeight: 76, flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.lg, borderRadius: radii.md, backgroundColor: colors.surface },
  rowText: { flex: 1, minWidth: 0, gap: 2 },
  rowTitle: { fontFamily: fontFamily.sansBold, fontSize: fontSize.md, lineHeight: 22, color: colors.textPrimary },
  rowMeta: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.sm, lineHeight: 18, color: colors.textMuted },
  fresh: { paddingVertical: 3, paddingHorizontal: spacing.sm, borderRadius: radii.badge, backgroundColor: colors.accentSecondaryDim },
  freshText: { fontFamily: fontFamily.sansBold, fontSize: 12, lineHeight: 16, color: colors.accentSecondary },
  skeleton: { flex: 1, height: 14, borderRadius: 7, backgroundColor: colors.surfaceSunken },

  // ── Premium: the sage spark, on a quiet pill ──
  premium: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.lg, borderRadius: radii.md, backgroundColor: colors.surface },
  premiumPill: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 30, paddingVertical: 5, paddingHorizontal: 10, borderWidth: 1, borderColor: colors.border, borderRadius: radii.pill, backgroundColor: colors.surfaceRaised },
  premiumPillText: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.sm, lineHeight: 18, color: colors.textSecondary },

  empty: { alignItems: 'center', gap: 4, paddingVertical: 48 },
  emptyTitle: { fontFamily: fontFamily.sansBold, fontSize: fontSize.md, lineHeight: 22, color: colors.textPrimary, textAlign: 'center' },
  emptyBody: { fontFamily: fontFamily.sans, fontSize: fontSize.md, lineHeight: 22, color: colors.textSecondary, textAlign: 'center' },

  // ── The dialog ──
  form: { gap: 20, paddingTop: spacing.lg, paddingHorizontal: spacing.lg, paddingBottom: 20 },
  field: { gap: spacing.sm },
  label: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.sm, lineHeight: 18, color: colors.textSecondary },
  input: { minHeight: 48, paddingVertical: 10, paddingHorizontal: spacing.lg, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: 14, backgroundColor: colors.surface, fontFamily: fontFamily.sans, fontSize: fontSize.md, color: colors.textPrimary },
  section: { fontFamily: fontFamily.displaySemi, fontSize: 18, lineHeight: 24, letterSpacing: -0.18, color: colors.textPrimary },
  rules: { paddingHorizontal: spacing.lg, borderRadius: radii.md, backgroundColor: colors.surfaceRaised },
  ruleDivider: { borderTopWidth: 1, borderTopColor: colors.border },
  rule: { minHeight: 50, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.sm },
  ruleLabel: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.md, lineHeight: 22, color: colors.textPrimary },
  ruleValue: { flex: 1, minWidth: 0, fontFamily: fontFamily.sans, fontSize: fontSize.md, lineHeight: 22, color: colors.textSecondary, textAlign: 'right' },
  chevronOpen: { transform: [{ rotate: '90deg' }] },
  switchLabel: { flex: 1, minWidth: 0 },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  choicesInRule: { paddingBottom: 14 },
  choice: { minHeight: 30, justifyContent: 'center', paddingVertical: 5, paddingHorizontal: spacing.md, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radii.pill },
  choiceOn: { borderColor: colors.accent, backgroundColor: colors.accentDim },
  choiceText: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.sm, lineHeight: 18, color: colors.textSecondary },
  choiceTextOn: { color: colors.textPrimary },
  choiceRemove: { borderColor: 'transparent' },
  choiceRemoveText: { color: colors.danger },
  add: { alignItems: 'flex-start', gap: spacing.sm },
  addButton: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 36, paddingVertical: 6, paddingHorizontal: spacing.md },
  addText: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.sm, lineHeight: 18, color: colors.textPrimary },
  preview: { gap: 10, padding: spacing.lg, borderRadius: radii.md, backgroundColor: colors.surfaceRaised },
  count: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: spacing.sm, rowGap: 2 },
  countNumber: { fontFamily: fontFamily.sansBold, fontSize: fontSize.md, lineHeight: 22, color: colors.textPrimary },
  countSource: { fontFamily: fontFamily.sans, fontSize: fontSize.sm, lineHeight: 18, color: colors.textMuted },
  posters: { flexDirection: 'row', gap: spacing.sm },
  postersStale: { opacity: 0.5 },
  poster: { width: 52, height: 78, borderRadius: radii.badge, overflow: 'hidden', backgroundColor: colors.surfaceSunken },
  posterTitle: { position: 'absolute', left: 5, right: 5, bottom: 5, fontFamily: fontFamily.sansBold, fontSize: 10, lineHeight: 12, color: colors.textPrimary },
  note: { fontFamily: fontFamily.sans, fontSize: fontSize.sm, lineHeight: 18, color: colors.textMuted },
});
