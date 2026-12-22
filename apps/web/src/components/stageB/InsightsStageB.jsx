// Insights: the data behind InsightsStageBView.jsx. The same history, TMDB
// details and events as the live page (InsightsView.jsx); the
// figures are shaped by @plot/core/insightsStageB.js, shared with the iPhone app.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { activationNudgeSources } from '@plot/core/activationNudge.js';
import { EVENTS } from '@plot/core/analyticsEvents.js';
import { getConfig } from '@plot/core/config.js';
import { INSIGHT_PERIODS, insightsOpenedProps, periodEntries } from '@plot/core/insights.js';
import { insightsSummary, insightsTypeKey } from '@plot/core/insightsStageB.js';
import { isPremiumProfile } from '@plot/core/premium.js';
import { useGenres } from '@plot/core/useGenres.js';
import { useApp } from '../../hooks/useApp.js';
import { useHistory } from '../../hooks/useHistory.js';
import { useHistoryDetails } from '../../hooks/useHistoryDetails.js';
import { track } from '../../lib/analytics.js';
import { writeStorage } from '../../utils/storage.js';
import InsightsStageBView from './InsightsStageBView.jsx';

export default function InsightsStageB() {
  const { user, profile, openPanel, openSearch } = useApp();
  const navigate = useNavigate();
  const { entries, loading } = useHistory(user?.id);
  const { genres: genreList } = useGenres();
  const premium = isPremiumProfile(profile);
  const today = useMemo(() => new Date(), []);
  const [shown, setPeriod] = useState(INSIGHT_PERIODS.YEAR);
  // Details for the period, plus the year the watching type can fall back on.
  const rows = useMemo(() => {
    const inPeriod = periodEntries(entries, shown, today);
    const inYear = periodEntries(entries, INSIGHT_PERIODS.YEAR, today);
    return [...new Set([...inPeriod, ...inYear])];
  }, [entries, shown, today]);
  const { details, loading: detailsLoading } = useHistoryDetails(rows);
  const importSources = useMemo(() => activationNudgeSources(getConfig()), []);
  const summary = useMemo(
    () => insightsSummary({ entries, period: shown, now: today, details, genreName: (id) => genreList.find(g => g.id === id)?.name ?? null }),
    [entries, shown, today, details, genreList],
  );

  // The Library's Insights card names the type from here (insightsTypeKey), as on iPhone.
  const typeName = !detailsLoading && summary.type ? summary.type.name : null;
  useEffect(() => {
    if (user?.id && typeName) writeStorage(insightsTypeKey(user.id), typeName);
  }, [user?.id, typeName]);

  // One event per visit. An empty account counts as the nudge being shown.
  const sent = useRef(false);
  useEffect(() => {
    if (sent.current || loading || !user) return;
    sent.current = true;
    if (entries.length) track(EVENTS.INSIGHTS_OPENED, insightsOpenedProps({ premium, source: 'web' }));
    else track(EVENTS.ACTIVATION_NUDGE_SHOWN, { surface: 'insights' });
  }, [loading, user, entries.length, premium]);

  if (!user) return null;
  return (
    <InsightsStageBView
      period={shown}
      onPeriod={setPeriod}
      year={today.getFullYear()}
      summary={summary}
      hasAny={entries.length > 0}
      loading={loading}
      working={detailsLoading}
      onOpen={(take) => openPanel(take.tmdbId, take.mediaType)}
      onFindTitle={() => { if (!entries.length) track(EVENTS.ACTIVATION_NUDGE_ADD_CLICKED, { surface: 'insights' }); openSearch?.(); }}
      onImport={(id) => { track(EVENTS.ACTIVATION_NUDGE_IMPORT_CLICKED, { surface: 'insights', source: id }); navigate(`/import?source=${id}`); }}
      importSources={importSources}
      onBack={() => navigate(-1)}
    />
  );
}
