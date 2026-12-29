// New smart list: the count and the save behind SmartListStageBDialogView.jsx.
// The same rules, live count, name-from-the-rules and checks as the live
// dialog (SmartListDialog.jsx). A Free viewer can build rules and see the
// count; Create hands them to `onLocked`, which keeps them and opens the
// upgrade sheet.
import { useMemo, useState } from 'react';
import { displayPosterPath } from '@plot/core/artwork.js';
import { SMART_LIST_STAGE_B } from '@plot/core/copy/smartListStageB.js';
import { customListCreationError, isCustomListLimitError, isSmartListPremiumError } from '@plot/core/customListCreation.js';
import { findDuplicateCustomList } from '@plot/core/customLists.js';
import { DEFAULT_REGION } from '@plot/core/regions.js';
import { defaultSmartListRules, normalizeSmartListRules, smartListGenres, suggestSmartListName } from '@plot/core/smartLists.js';
import { pickerProviderIds } from '@plot/core/tonightPicker.js';
import { useSmartListPreview } from '@plot/core/useSmartListPreview.js';
import { useUserArtwork } from '@plot/core/useUserArtwork.js';
import { useApp } from '../../hooks/useApp.js';
import { useGenreCatalog } from '../../hooks/useGenres.js';
import { useHistory } from '../../hooks/useHistory.js';
import SmartListStageBDialogView from './SmartListStageBDialogView.jsx';

const S = SMART_LIST_STAGE_B;
const NONE = [];

/**
 * @param {{
 *   initialRules?: import('@plot/core/smartLists.js').SmartListRules | null,  a kept draft
 *   initialName?: string,
 *   lists: any[],  every list the viewer owns, for the duplicate-name check
 *   canCreate: boolean,  false: Create hands the rules to onLocked
 *   onConfirm: (name: string, rules: import('@plot/core/smartLists.js').SmartListRules) => Promise<any>,
 *   onClose: () => void,
 *   onPremium: () => void,  the server said this account is not Premium
 *   onLocked: (name: string, rules: import('@plot/core/smartLists.js').SmartListRules) => void,
 *   onLimit: () => void,
 * }} props
 */
export default function SmartListStageBDialog({ initialRules = null, initialName = '', lists, canCreate, onConfirm, onClose, onPremium, onLocked, onLimit }) {
  const { user, profile, watchlist } = useApp();
  const artwork = useUserArtwork();
  const history = useHistory(user?.id);
  const catalog = useGenreCatalog();
  const [rules, setRules] = useState(() => normalizeSmartListRules(initialRules) ?? defaultSmartListRules());
  const [name, setName] = useState(initialName);
  const [nameTouched, setNameTouched] = useState(!!initialName);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const hasServices = pickerProviderIds(profile?.streaming_providers).length > 0;

  // Until the viewer types a name, it follows the rules.
  const suggested = useMemo(() => suggestSmartListName(rules, { genres: smartListGenres(catalog, rules.mediaType) }), [rules, catalog]);
  const shownName = nameTouched ? name : suggested;

  const live = useSmartListPreview({
    rules,
    watchlistItems: watchlist?.items ?? NONE,
    historyEntries: history.entries ?? NONE,
    streamingProviders: profile?.streaming_providers,
    region: profile?.region || DEFAULT_REGION,
    hideKids: !profile?.include_kids_content,
  });

  const submit = async () => {
    const finalName = shownName.trim();
    if (!finalName || busy) return;
    // A services rule with no services saved would match nothing.
    const saving = hasServices ? rules : { ...rules, onlyServices: false };
    if (!canCreate) { onLocked(finalName, saving); return; }
    const duplicate = findDuplicateCustomList(lists, finalName);
    if (duplicate) { setError(S.duplicate(duplicate.name)); return; }
    setBusy(true);
    setError('');
    try {
      const saved = await onConfirm(finalName, saving);
      if (!saved) setError(S.couldNotSave);
    } catch (failure) {
      if (isSmartListPremiumError(failure)) { onPremium(); return; }
      if (isCustomListLimitError(failure)) { onLimit(); return; }
      setError(customListCreationError(failure, S.couldNotSave));
    } finally {
      setBusy(false);
    }
  };

  return (
    <SmartListStageBDialogView
      name={shownName}
      onName={(value) => { setName(value); setNameTouched(true); if (error) setError(''); }}
      rules={rules}
      onRules={setRules}
      catalog={catalog}
      hasServices={hasServices}
      count={live.count}
      counting={live.loading}
      fromTmdb={live.fromTmdb}
      posters={(live.items ?? []).map(item => ({ id: item.id, title: item.title, posterPath: displayPosterPath(artwork.apply(item)) || null }))}
      error={error}
      busy={busy}
      onSubmit={submit}
      onClose={onClose}
    />
  );
}
