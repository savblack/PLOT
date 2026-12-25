/**
 * Home as a vertical feed (Figma "Proposal / Home feed", iPhone): up to three
 * Up next cards, one full screen at a time, then a swipe up lands on the Home
 * page. A second tab, "More like this", pages through the day's picks. The
 * rows, the picks and the buttons' actions are the ones Home already works
 * out (HomeStageB.tsx hands them in), so the feed and the page cannot disagree.
 * Shown only to returning accounts with something to watch next.
 *
 * On phones with Apple Intelligence, Home accepts follow-up requests.
 * Only a refused turn shows the cap. Checkout follows the storefront rule.
 */
import { useEffect, useMemo, useState } from 'react';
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
import { useAppData } from '../../contexts/AppDataContext';
import { EVENTS } from '../../lib/analytics';
import { shareLink } from '../../lib/share';
import { usePremiumCheckout } from '../../lib/usePremiumCheckout';
import { fontFamily, fontSize, posterUrl } from '../../lib/tokens';
import Icon from '../Icon';
import { useUserArtwork } from '@plot/core/useUserArtwork.js';
import { useTheme } from '../../contexts/ThemeContext';
import FeedCard, { FeedFooterText, type FeedAction, type FeedTab } from './FeedCard';
import DescribeBar from './DescribeBar';

const H = HOME_STAGE_B.feed;
const KINDS: Record<'movie' | 'tv' | 'anime', string> = ONBOARDING_FLOW.pick5.kinds;
const D = SEARCH_STAGE_B.describe;

export type FeedRow = {
  key: string; tmdbId: number; mediaType: 'movie' | 'tv'; title: string; posterPath?: string | null;
  eyebrow: string; meta: string;
};
export type FeedPick = {
  item: { id: number; media_type: 'movie' | 'tv'; title: string; poster_path?: string | null };
  because?: string | null;
};

export default function HomeFeedStageB<T extends FeedRow>({
  rows, picks, markBusy, markFailed, onMark, isSaved, onSave, onOpen, onPage,
}: {
  rows: T[];
  picks: FeedPick[];
  markBusy: string | null;
  markFailed: boolean;
  onMark: (row: T) => void;
  isSaved: (id: number) => boolean;
  onSave: (item: FeedPick['item']) => void;
  onOpen: (id: number, mediaType: 'movie' | 'tv') => void;
  /** A swipe up past the last Up next card. */
  onPage: () => void;
}) {
  const { colors } = useTheme();
  const art = useUserArtwork();
  const router = useRouter();
  const { userId, profile, watchlist, history, customLists, screenReadOnly, premiumExtras } = useAppData();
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
  const [tab, setTab] = useState<'next' | 'more' | 'matches'>('next');
  const [index, setIndex] = useState(0);

  // The typed request and its matches.
  const [modelReady, setModelReady] = useState(false);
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
    getLanguageModelStatus().then(status => { if (alive) setModelReady(status === 'available'); });
    return () => { alive = false; };
  }, []);
  const matches = useMemo(() => picker.results.filter(item => !gone.includes(item.id)), [picker.results, gone]);
  const describe = async (text: string) => {
    const outcome = await search.submit(text);
    // Could not be read: the sheet stays up and says so.
    if (outcome === 'missed' || outcome === 'empty' || outcome === 'working') return false;
    setAsked(text.trim());
    setGone([]);
    setTab('matches');
    setIndex(0);
    return true;
  };
  const clearRequest = () => {
    setAsked(null);
    setGone([]);
    search.clear();
    setTab('next');
    setIndex(0);
  };
  const bar = modelReady && <DescribeBar request={request} onSubmit={describe} onClear={clearRequest} />;

  const list = tab === 'next' ? rows.length : tab === 'more' ? picks.length : matches.length;
  // A tick can drop a row from under the viewer: stay on the last card left.
  useEffect(() => {
    if (index > 0 && index >= list) setIndex(Math.max(0, list - 1)); // eslint-disable-line react-hooks/set-state-in-effect -- clamp when the list shrinks
  }, [index, list]);
  const at = Math.min(index, Math.max(0, list - 1));

  const tabs: FeedTab[] = useMemo(() => [
    { id: 'next', label: H.tabs.upNext, selected: tab === 'next', onPress: () => { setTab('next'); setIndex(0); } },
    ...(picks.length > 0 ? [{ id: 'more', label: H.tabs.moreLikeThis, selected: tab === 'more', onPress: () => { setTab('more'); setIndex(0); } }] : []),
    ...(request ? [{ id: 'matches', label: H.tabs.matches, selected: tab === 'matches', onPress: () => { setTab('matches'); setIndex(0); } }] : []),
  ], [tab, picks.length, request]);

  const share = (id: number, mediaType: string, name: string) => shareLink({
    url: buildTitleShareUrl({ tmdbId: id, mediaType, source: 'home_feed' }),
    title: name,
    text: SHARING.titleText(name),
    event: EVENTS.TITLE_SHARED,
    eventProps: { tmdb_id: id, media_type: mediaType, source: 'home_feed' },
  });

  let card;
  if (tab === 'next') {
    const row = rows[at];
    if (!row) return null;
    const saved = isSaved(row.tmdbId);
    const last = at >= rows.length - 1;
    const actions: FeedAction[] = [
      { icon: 'check', label: H.watched, spoken: HOME_STAGE_B.upNext.markWatched(row.title), onPress: () => onMark(row), disabled: markBusy === row.key },
      { icon: 'bookmark', label: saved ? H.saved : H.save, spoken: saved ? H.saved : FOR_YOU.wantLabel(row.title), onPress: () => onSave({ id: row.tmdbId, media_type: row.mediaType, title: row.title, poster_path: row.posterPath }), disabled: saved, filled: saved },
      { icon: 'upload', label: H.share, spoken: FOR_YOU.shareLabel(row.title), onPress: () => { void share(row.tmdbId, row.mediaType, row.title); } },
      { icon: 'more', label: H.more, spoken: H.open(row.title), onPress: () => onOpen(row.tmdbId, row.mediaType) },
    ];
    card = (
      <FeedCard
        artUri={posterUrl(art.path(row.mediaType, row.tmdbId, 'poster') || row.posterPath, 'w780')}
        tabs={tabs}
        bar={bar}
        actions={allowed(actions)}
        eyebrow={row.eyebrow}
        title={row.title}
        meta={markFailed ? HOME_STAGE_B.upNext.markError : row.meta}
        footer={<FeedFooterText>{last ? H.counterLast(at + 1, rows.length) : H.counter(at + 1, rows.length)}</FeedFooterText>}
        onOpen={() => onOpen(row.tmdbId, row.mediaType)}
        openLabel={H.open(row.title)}
        onNext={last ? onPage : () => setIndex(at + 1)}
        onPrevious={at > 0 ? () => setIndex(at - 1) : undefined}
      />
    );
  } else if (tab === 'matches') {
    const item = matches[at];
    if (!limited && picker.phase === 'results' && item) {
      const rules = screenReadOnly ? null : asRules(smartListFromSearch(picker.options, picker.hasServices));
      const saved = isSaved(item.id);
      const leave = () => setGone(ids => [...ids, item.id]);
      const actions: FeedAction[] = [
        { icon: 'check', label: HOME_STAGE_B.page.seenIt, spoken: FOR_YOU.seenLabel(item.title), onPress: () => { void history.logWatched(item).then((done: unknown) => { if (done) leave(); }); } },
        { icon: 'bookmark', label: saved ? H.saved : H.save, spoken: saved ? H.saved : FOR_YOU.wantLabel(item.title), onPress: () => onSave(item), disabled: saved, filled: saved },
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
          title={locked ? D.limitTitle : busy ? D.busy : waiting ? D.working : picker.phase === 'error' ? D.loadError : D.emptyTitle}
          line={locked ? (canUpgrade ? D.limitBody : D.limitBodyPlain) : !busy && (picker.phase === 'results' || picker.phase === 'empty') ? D.emptyBody : undefined}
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
  } else {
    const pick = picks[at];
    if (!pick) return null;
    const { item } = pick;
    const saved = isSaved(item.id);
    const actions: FeedAction[] = [
      { icon: 'bookmark', label: saved ? H.saved : H.save, spoken: saved ? H.saved : FOR_YOU.wantLabel(item.title), onPress: () => onSave(item), disabled: saved, filled: saved },
      { icon: 'upload', label: H.share, spoken: FOR_YOU.shareLabel(item.title), onPress: () => { void share(item.id, item.media_type, item.title); } },
      { icon: 'more', label: H.more, spoken: H.open(item.title), onPress: () => onOpen(item.id, item.media_type) },
    ];
    card = (
      <FeedCard
        artUri={posterUrl(art.path(item.media_type, item.id, 'poster') || item.poster_path, 'w780')}
        tabs={tabs}
        bar={bar}
        actions={allowed(actions)}
        eyebrow={KINDS[pickKind(item)]}
        title={item.title}
        meta={pick.because ? HOME_STAGE_B.forYou.because(pick.because) : HOME_STAGE_B.forYou.popular}
        onOpen={() => onOpen(item.id, item.media_type)}
        openLabel={H.open(item.title)}
        onNext={at < picks.length - 1 ? () => setIndex(at + 1) : undefined}
        onPrevious={at > 0 ? () => setIndex(at - 1) : undefined}
      />
    );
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
