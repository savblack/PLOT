/**
 * Home as a vertical feed (Figma "Proposal / Home feed", iPhone): up to three
 * Up next cards, one full screen at a time, then a swipe up lands on the Home
 * page. A second tab, "More like this", pages through the day's picks. The
 * rows, the picks and the buttons' actions are the ones Home already works
 * out (HomeStageB.tsx hands them in), so the feed and the page cannot disagree.
 * Shown only to returning accounts with something to watch next.
 */
import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { pickKind } from '@plot/core/onboardingPick5.js';
import { buildTitleShareUrl } from '@plot/core/sharing.js';
import { SHARING } from '@plot/core/copy/sharing.js';
import { HOME_STAGE_B } from '@plot/core/copy/homeStageB.js';
import { ONBOARDING_FLOW } from '@plot/core/copy/onboardingFlow.js';
import { FOR_YOU } from '@plot/core/copy/forYou.js';
import { EVENTS } from '../../lib/analytics';
import { shareLink } from '../../lib/share';
import { posterUrl } from '../../lib/tokens';
import { useTheme } from '../../contexts/ThemeContext';
import FeedCard, { FeedFooterText, type FeedAction, type FeedTab } from './FeedCard';

const H = HOME_STAGE_B.feed;
const KINDS: Record<'movie' | 'tv' | 'anime', string> = ONBOARDING_FLOW.pick5.kinds;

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
  const [tab, setTab] = useState<'next' | 'more'>('next');
  const [index, setIndex] = useState(0);
  const list = tab === 'next' ? rows.length : picks.length;
  // A tick can drop a row from under the viewer: stay on the last card left.
  useEffect(() => {
    if (index > 0 && index >= list) setIndex(Math.max(0, list - 1)); // eslint-disable-line react-hooks/set-state-in-effect -- clamp when the list shrinks
  }, [index, list]);
  const at = Math.min(index, Math.max(0, list - 1));

  const tabs: FeedTab[] = useMemo(() => [
    { id: 'next', label: H.tabs.upNext, selected: tab === 'next', onPress: () => { setTab('next'); setIndex(0); } },
    ...(picks.length > 0 ? [{ id: 'more', label: H.tabs.moreLikeThis, selected: tab === 'more', onPress: () => { setTab('more'); setIndex(0); } }] : []),
  ], [tab, picks.length]);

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
        artUri={posterUrl(row.posterPath, 'w780')}
        tabs={tabs}
        actions={actions}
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
        artUri={posterUrl(item.poster_path, 'w780')}
        tabs={tabs}
        actions={actions}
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

  return <View style={[styles.screen, { backgroundColor: colors.bg }]}>{card}</View>;
}

const styles = StyleSheet.create({ screen: { flex: 1 } });
