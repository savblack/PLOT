// History: the data behind HistoryStageBView.jsx. The rows are the watch
// history the live page reads (useHistory), grouped by rules shared with the
// iPhone app in @plot/core/historyStageB.js. A row opens the title's panel,
// where it is rated and reviewed.
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { displayPosterPath } from '@plot/core/artwork.js';
import { historyMonths } from '@plot/core/historyStageB.js';
import { useUserArtwork } from '@plot/core/useUserArtwork.js';
import { useApp } from '../../hooks/useApp.js';
import { useActivationNudge } from '../../hooks/useActivationNudge.js';
import { useHistory } from '../../hooks/useHistory.js';
import { posterUrl } from '../../utils/images.js';
import ActivationNudge from '../ActivationNudge.jsx';
import HistoryStageBView from './HistoryStageBView.jsx';

export default function HistoryStageB() {
  const { user, openPanel } = useApp();
  const navigate = useNavigate();
  const { entries, loading } = useHistory(user?.id);
  const artwork = useUserArtwork();
  const nudge = useActivationNudge();
  const [kind, setKind] = useState('all');
  const months = useMemo(() => historyMonths(entries, kind), [entries, kind]);

  if (!user) return null;
  return (
    <HistoryStageBView
      kind={kind}
      onKind={setKind}
      months={months}
      hasAny={entries.length > 0}
      loading={loading}
      onOpen={(row) => openPanel(row.tmdbId, row.mediaType)}
      onBack={() => navigate(-1)}
      emptyNudge={nudge.show ? <ActivationNudge surface="history" sources={nudge.sources} /> : null}
      art={(row) => posterUrl(displayPosterPath(artwork.apply(row.entry)), 'w92') || null}
    />
  );
}
