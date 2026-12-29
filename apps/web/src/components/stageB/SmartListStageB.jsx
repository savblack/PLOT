// Smart lists: the data behind SmartListStageBView.jsx. The lists are the
// ones the live Library shows (useApp().customLists.smartLists), each still
// opens its own page (/my-lists/:key), and creating one follows the live
// shared list limit, draft recovery and Undo.
import { useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { collectionPath, customListKey } from '@plot/core/listCollections.js';
import { canCreateCustomList } from '@plot/core/premium.js';
import { parseSmartListDraft, serialiseSmartListDraft, smartListDraftKey } from '@plot/core/smartLists.js';
import { smartListCard } from '@plot/core/smartListStageB.js';
import { useSmartListNewCounts } from '@plot/core/useSmartListSeen.js';
import { useApp } from '../../hooks/useApp.js';
import { useGenreCatalog } from '../../hooks/useGenres.js';
import { EVENTS, track } from '../../lib/analytics.js';
import { readStorage, removeStorage, writeStorage } from '../../utils/storage.js';
import UpgradeSheet from '../UpgradeSheet.jsx';
import SmartListStageBDialog from './SmartListStageBDialog.jsx';
import SmartListStageBView from './SmartListStageBView.jsx';

const NONE = [];

export default function SmartListStageB() {
  const { user, customLists, screenReadOnly, premiumExtras } = useApp();
  const navigate = useNavigate();
  const catalog = useGenreCatalog();
  const canCreate = canCreateCustomList(customLists.ownedCount, premiumExtras);
  const smartLists = customLists.smartLists ?? NONE;
  const smartIds = useMemo(() => smartLists.map(list => list.id), [smartLists]);
  const newCounts = useSmartListNewCounts(smartIds, { enabled: !!user });
  const cards = useMemo(
    () => smartLists.map(list => smartListCard(list, { catalog, newCount: newCounts[list.id] })).filter(Boolean),
    [smartLists, catalog, newCounts],
  );

  const newRef = useRef(null);
  const [creating, setCreating] = useState(false);
  const [draft, setDraft] = useState(null);
  // Which upgrade sheet is open: smart lists, or the Free list cap.
  const [upgrade, setUpgrade] = useState(/** @type {{ reason: 'smartLists' | 'lists', kept: boolean } | null} */ (null));

  // Keep the draft when the account has used its five lists.
  const openGate = ({ kept = false } = {}) => {
    track(EVENTS.PREMIUM_GATE_HIT, { feature: 'lists' });
    setCreating(false);
    setUpgrade({ reason: 'lists', kept });
  };
  const draftKey = smartListDraftKey(user?.id);
  const requestCreate = () => {
    setUpgrade(null);
    setDraft(parseSmartListDraft(readStorage(draftKey)));
    setCreating(true);
  };
  // A Free viewer's rules wait in storage, so the dialog opens with them after upgrading.
  const keepDraft = (name, rules) => {
    writeStorage(draftKey, serialiseSmartListDraft({ name, rules }));
    openGate({ kept: true });
  };
  // Undoing the new list also leaves its page, if that is still where the viewer is.
  const create = async (name, rules) => {
    let path = null;
    const created = await customLists.createSmartList(name, rules, {
      undo: true,
      onUndone: () => { if (path && window.location.pathname === path) navigate(-1); },
    });
    if (created) {
      removeStorage(draftKey);
      setCreating(false);
      path = collectionPath(customListKey(created.id));
      navigate(path);
    }
    return created;
  };

  if (!user) return null;
  return (
    <>
      <SmartListStageBView
        cards={cards}
        loading={customLists.loading}
        onNew={screenReadOnly ? null : requestCreate}
        newRef={newRef}
        onOpen={(card) => navigate(collectionPath(customListKey(card.id)))}
      />
      {upgrade && <UpgradeSheet reason={upgrade.reason} kept={upgrade.kept} onClose={() => setUpgrade(null)} returnFocusRef={newRef} />}
      {creating && (
        <SmartListStageBDialog
          lists={[...(customLists.lists ?? NONE).filter(list => list.role !== 'member'), ...smartLists]}
          initialRules={draft?.rules ?? null}
          initialName={draft?.name ?? ''}
          canCreate={canCreate}
          onConfirm={create}
          onClose={() => setCreating(false)}
          onPremium={() => openGate()}
          onLocked={keepDraft}
          onLimit={() => { setCreating(false); setUpgrade({ reason: 'lists', kept: false }); }}
        />
      )}
    </>
  );
}
