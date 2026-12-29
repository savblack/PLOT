/**
 * The answers to a described request ("a funny movie under two hours"), one
 * full-screen card at a time. Opened by the floating button on Home and For
 * You (DescribeButton.tsx), which hands over the sentence that was typed
 * (Savannah, 28 Dec 2026). The bar on each card takes a follow-up; its cross
 * goes back.
 *
 * Only on phones with Apple Intelligence. Only a refused turn shows the daily
 * cap. Checkout follows the storefront rule.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'expo-router';
import SmartListDialog from '../smart/SmartListDialog';
import { asNamedLists, asRules, type SmartRules } from '../../lib/smartListModel';
import { smartListFromSearch } from '@plot/core/smartLists.js';
import { canCreateCustomList } from '@plot/core/premium.js';
import { CUSTOM_LISTS } from '@plot/core/copy/customLists.js';
import { Alert, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { pickKind } from '@plot/core/onboardingPick5.js';
import { buildTitleShareUrl } from '@plot/core/sharing.js';
import { SHARING } from '@plot/core/copy/sharing.js';
import { HOME_STAGE_B } from '@plot/core/copy/homeStageB.js';
import { ONBOARDING_FLOW } from '@plot/core/copy/onboardingFlow.js';
import { FOR_YOU } from '@plot/core/copy/forYou.js';
import { SEARCH_STAGE_B } from '@plot/core/copy/searchStageB.js';
import { pickResultMeta } from '@plot/core/tonightPicker.js';
import { useDescribeSearch } from '@plot/core/useDescribeSearch.js';
import { noteRatePlotTrouble } from '@plot/core/ratePlot.js';
import { DEFAULT_REGION } from '@plot/core/regions.js';
import { fillForm, getLanguageModelStatus } from '../../modules/plot-language-model';
import { TONIGHT_PICKER } from '@plot/core/copy/tonightPicker.js';
import { useAppData } from '../../contexts/AppDataContext';
import { useMediaPanel } from '../../contexts/MediaPanelContext';
import { EVENTS } from '../../lib/analytics';
import { shareLink } from '../../lib/share';
import { usePremiumCheckout } from '../../lib/usePremiumCheckout';
import { fontFamily, fontSize, posterUrl } from '../../lib/tokens';
import Icon from '../Icon';
import { useUserArtwork } from '@plot/core/useUserArtwork.js';
import { useTheme } from '../../contexts/ThemeContext';
import FeedCard, { FeedFooterText, type FeedAction, type FeedTab } from './FeedCard';
import DescribeBar, { rememberDescribeRequest } from './DescribeBar';

const H = HOME_STAGE_B.feed;
const KINDS: Record<'movie' | 'tv' | 'anime', string> = ONBOARDING_FLOW.pick5.kinds;
const D = SEARCH_STAGE_B.describe;

export default function DescribeMatchesStageB({ query, turn }: {
  /** The sentence typed on the floating button's sheet. */
  query: string;
  /** Changes with every press of go, so the same sentence can be asked twice. */
  turn: string;
}) {
  const { colors } = useTheme();
  const art = useUserArtwork();
  const router = useRouter();
  const { userId, profile, watchlist, history, customLists, screenReadOnly, premiumExtras } = useAppData();
  const { open: openPanel } = useMediaPanel();
  const isSaved = (id: number): boolean => watchlist.isInList(id);
  const onSave = (item: { id: number; media_type: 'movie' | 'tv'; title: string; poster_path?: string | null }) => { void watchlist.addToList(item, { source: 'home_feed' }); };
  const onOpen = (id: number, mediaType: 'movie' | 'tv') => openPanel(id, mediaType, { enter: 'right' });
  // Movies and TV read-only on the free plan: no Watched and no Save, as on the
  // title page. They were still drawn here, and pressing one answered "Couldn't
  // save that. Try again in a moment." (seen on an iPhone, 22 Dec 2026).
  const allowed = (list: FeedAction[]): FeedAction[] => (screenReadOnly ? list.filter(action => action.icon !== 'check' && action.icon !== 'bookmark') : list);
  const [savingRules, setSavingRules] = useState<SmartRules | null>(null);
  const hitCap = () => {
    setSavingRules(null);
    Alert.alert(CUSTOM_LISTS.limitMessage);
  };
  // The typed request's daily limit lifts with Premium's extras, as the server's
  // search_allowance() does in the 14 days (core premiumExtrasOn).
  const premium = premiumExtras === true;
  const [index, setIndex] = useState(0);

  // The typed request and its matches.
  // null until the phone has said whether its model can be used.
  const [modelReady, setModelReady] = useState<boolean | null>(null);
  const search = useDescribeSearch({
    platform: 'ios',
    userId,
    premium,
    watchlistItems: watchlist.items,
    watchlistReady: !watchlist.loading,
    streamingProviders: profile?.streaming_providers,
    region: profile?.region || DEFAULT_REGION,
    // The phone's own language model, for a mood the rules missed.
    askModel: modelReady ? fillForm : null,
  });
  const { picker } = search;
  const limited = search.status === 'limit' || search.status === 'busy';
  // The request the Matches tab is about: the one drawn, or the one refused.
  const [asked, setAsked] = useState<string | null>(null);
  const request = search.request ?? (limited ? asked : null);
  const checkout = usePremiumCheckout(search.status === 'limit');
  // The day's free searches are used: not the moment to ask for an App Store rating.
  useEffect(() => { if (search.status === 'limit') noteRatePlotTrouble(); }, [search.status]);
  // Titles answered with "Seen it" or "Not for me" leave the matches.
  const [gone, setGone] = useState<number[]>([]);
  useEffect(() => {
    let alive = true;
    getLanguageModelStatus().then(status => { if (alive) setModelReady(status === 'available'); }).catch(() => { if (alive) setModelReady(false); });
    return () => { alive = false; };
  }, []);
  const matches = useMemo(() => picker.results.filter(item => !gone.includes(item.id)), [picker.results, gone]);
  const describe = async (text: string) => {
    const outcome = await search.submit(text);
    // Could not be read: the sheet stays up and says so.
    if (outcome === 'missed' || outcome === 'empty' || outcome === 'working') return false;
    setAsked(text.trim());
    // Offered again on the sheet, under "Recent searches".
    void rememberDescribeRequest(userId, text);
    setMissed(false);
    setGone([]);
    setIndex(0);
    return true;
  };
  // The sentence from the button, asked once the phone's model has answered for itself.
  const [missed, setMissed] = useState(false);
  const started = useRef('');
  const live = useRef(describe);
  useEffect(() => { live.current = describe; });
  useEffect(() => {
    if (modelReady === null || !query || started.current === turn) return;
    started.current = turn;
    void live.current(query).then(ok => { if (!ok) { setAsked(query); setMissed(true); } });
  }, [modelReady, query, turn]);
  const close = () => {
    setAsked(null);
    setMissed(false);
    setGone([]);
    search.clear();
    setIndex(0);
    if (router.canGoBack()) router.back(); else router.replace('/(app)');
  };
  const bar = <DescribeBar request={request ?? asked ?? query} onSubmit={describe} onClear={close} />;

  const list = matches.length;
  // An answer can drop a card from under the viewer: stay on the last card left.
  useEffect(() => {
    if (index > 0 && index >= list) setIndex(Math.max(0, list - 1)); // eslint-disable-line react-hooks/set-state-in-effect -- clamp when the list shrinks
  }, [index, list]);
  const at = Math.min(index, Math.max(0, list - 1));

  const tabs: FeedTab[] = useMemo(() => [{ id: 'matches', label: H.tabs.matches, selected: true, onPress: () => {} }], []);

  const share = (id: number, mediaType: string, name: string) => shareLink({
    url: buildTitleShareUrl({ tmdbId: id, mediaType, source: 'home_feed' }),
    title: name,
    text: SHARING.titleText(name),
    event: EVENTS.TITLE_SHARED,
    eventProps: { tmdb_id: id, media_type: mediaType, source: 'home_feed' },
  });

  let card;
  {
    const item = matches[at];
    if (!missed && !limited && picker.phase === 'results' && item) {
      const rules = screenReadOnly ? null : asRules(smartListFromSearch(picker.options, picker.hasServices));
      const saved = isSaved(item.id);
      const leave = () => setGone(ids => [...ids, item.id]);
      const actions: FeedAction[] = [
        { icon: 'bookmark', label: saved ? H.saved : H.save, spoken: saved ? H.saved : FOR_YOU.wantLabel(item.title), onPress: () => onSave(item), disabled: saved, filled: saved },
        { icon: 'check', label: HOME_STAGE_B.page.seenIt, spoken: FOR_YOU.seenLabel(item.title), onPress: () => { void history.logWatched(item).then((done: unknown) => { if (done) leave(); }); } },
        { icon: 'upload', label: H.share, spoken: FOR_YOU.shareLabel(item.title), onPress: () => { void share(item.id, item.media_type, item.title); } },
        { icon: 'close', label: HOME_STAGE_B.page.notForMe, spoken: FOR_YOU.notForMeLabel(item.title), onPress: leave },
      ];
      // The reason and where to watch are worked out for the top pick only.
      const top = item.id === picker.results[0]?.id;
      const why = top ? [picker.topReason, picker.topWhere].filter(Boolean).join(' ') : '';
      const open = () => { picker.openPick(item); onOpen(item.id, item.media_type); };
      card = (
        <FeedCard
          artUri={posterUrl(art.path(item.media_type, item.id, 'poster') || item.poster_path, 'w780')}
          tabs={tabs}
          bar={bar}
          actions={allowed(actions)}
          eyebrow={KINDS[pickKind(item)]}
          title={item.title}
          meta={pickResultMeta(item)}
          line={why || undefined}
          extra={rules ? (
            <TouchableOpacity style={styles.upgrade} accessibilityRole="button" onPress={() => setSavingRules(rules)}>
              <Text style={[styles.upgradeText, { color: colors.imageTextPrimary }]}>{SEARCH_STAGE_B.createSmartList}</Text>
            </TouchableOpacity>
          ) : undefined}
          footer={matches.length > 1 ? <FeedFooterText>{H.pickCounter(at + 1, matches.length)}</FeedFooterText> : undefined}
          onOpen={open}
          openLabel={H.open(item.title)}
          onNext={at < matches.length - 1 ? () => setIndex(at + 1) : undefined}
          onPrevious={at > 0 ? () => setIndex(at - 1) : undefined}
        />
      );
    } else {
      // No card to show: still working, today's searches are used, nothing fits, or the read failed.
      const locked = search.status === 'limit';
      const busy = search.status === 'busy';
      const waiting = !limited && (picker.phase === 'spinning' || picker.phase === 'setup');
      // Go Premium only where Apple allows a link out to buy; elsewhere the line stands alone.
      const canUpgrade = locked && checkout.allowed;
      const upgrade = () => router.push({ pathname: '/(app)/settings', params: { premium: '1' } });
      card = (
        <FeedCard
          tabs={tabs}
          bar={bar}
          actions={[]}
          eyebrow={H.tabs.matches}
          title={missed ? TONIGHT_PICKER.describe.notUnderstood : locked ? D.limitTitle : busy ? D.busy : waiting ? D.working : picker.phase === 'error' ? D.loadError : D.emptyTitle}
          line={missed ? undefined : locked ? (canUpgrade ? D.limitBody : D.limitBodyPlain) : !busy && (picker.phase === 'results' || picker.phase === 'empty') ? D.emptyBody : undefined}
          extra={canUpgrade ? (
            <TouchableOpacity style={styles.upgrade} activeOpacity={0.75} onPress={upgrade} accessibilityRole="button">
              <Text style={[styles.upgradeText, { color: colors.imageTextPrimary }]}>{D.goPremium}</Text>
              <Icon name="chevronRight" size={16} color={colors.imageTextPrimary} />
            </TouchableOpacity>
          ) : undefined}
          onOpen={canUpgrade ? upgrade : () => {}}
          openLabel={canUpgrade ? D.goPremium : H.tabs.matches}
        />
      );
    }
  }

  return (
    <View style={[styles.screen, { backgroundColor: colors.bg }]}>
      {card}
      {savingRules && (
        <SmartListDialog
          initial={{ name: '', rules: savingRules }}
          lists={asNamedLists([...customLists.lists, ...customLists.smartLists])}
          canCreate={canCreateCustomList(customLists.ownedCount, premiumExtras)}
          onConfirm={async (name, rules) => {
            const created = await customLists.createSmartList(name, rules, { undo: true });
            if (created) setSavingRules(null);
            return created;
          }}
          onClose={() => setSavingRules(null)}
          onPremium={hitCap}
          onLocked={hitCap}
          onLimit={hitCap}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  // The same shape as For You's "View details" link under a card's line.
  upgrade: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 38 },
  upgradeText: { fontFamily: fontFamily.sansBold, fontSize: fontSize.md, lineHeight: 22 },
});
