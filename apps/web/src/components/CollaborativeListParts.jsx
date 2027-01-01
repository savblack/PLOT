// Collaborative lists on web: the shared list page's people panel and phone
// sheet, the member stack, and the cover menu. Invite/join-by-link UI is
// removed (Watch Together deleted); adding people is paused.
import { useState } from 'react';
import ResponsiveDialog from './ResponsiveDialog.jsx';
import ConfirmModal from './ConfirmModal.jsx';
import KebabMenu from './KebabMenu.jsx';
import { Tag } from './Chip.jsx';
import Avatar from './Avatar.jsx';
import { useApp } from '../hooks/useApp.js';
import { useShare } from '../hooks/useShare.js';
import { isListShareable, listVisibility } from '@plot/core/customLists.js';
import { buildListShareUrl } from '@plot/core/sharing.js';
import { personName } from '@plot/core/sharedLists.js';
import { customListRenameMessage } from '@plot/core/customListCreation.js';
import { COLLABORATIVE_LISTS as C } from '@plot/core/copy/collaborativeLists.js';
import { SHARING } from '@plot/core/copy/sharing.js';
import { COMMON } from '../copy/common.js';
import { EVENTS } from '../lib/analytics.js';
import { SHOW_SHARED_LISTS } from '../launchFeatures.js';
import './CollaborativeLists.css';

const P = C.page;

const PERSON_SIZES = { xs: 24, sm: 32, md: 44 };

function PersonAvatar({ person, size = 'md' }) {
  return <Avatar src={person?.avatar_url} name={personName(person)} size={PERSON_SIZES[size] ?? 44} stacked={size === 'sm'} />;
}

export function PeopleIcon() {
  return (
    <svg className="cl-icon" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="9" cy="8" r="3.2" /><path d="M3.5 19a5.5 5.5 0 0 1 11 0" />
      <path d="M15.5 5.2a3 3 0 0 1 0 5.6M17 13.6A5.5 5.5 0 0 1 20.5 19" />
    </svg>
  );
}

export function PlusSmallIcon() {
  return <svg className="cl-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>;
}

/**
 * Overlapping initials (or photos), the small stack the canvas puts beside
 * every shared list.
 *
 * @param {{ people: { user_id?: string, display_name?: string | null, username?: string | null, avatar_url?: string | null }[], max?: number, size?: 'xs' | 'sm' }} props
 */
export function MemberStack({ people, max = 3, size = 'xs' }) {
  return (
    <span className={`wt-stack cl-stack cl-stack--${size}`} aria-hidden="true">
      {(people || []).slice(0, max).map((p, i) => <PersonAvatar key={p.user_id || i} person={p} size={size} />)}
    </span>
  );
}

/**
 * The cover menu on a shared list in My Lists: rename, share link, delete
 * (owner) or leave (member), plus the paused note where invite used to be.
 *
 * @param {{ list: any }} props
 */
export function ListCoverMenu({ list }) {
  const { profile, customLists } = useApp();
  const { share } = useShare();
  const [open, setOpen] = useState(/** @type {null | 'rename' | 'delete' | 'leave'} */ (null));
  const isOwner = list.role !== 'member';
  const shareable = isOwner && isListShareable(listVisibility(list), profile?.is_public);
  const count = (list.items || []).length;
  const close = () => setOpen(null);
  const shared = SHOW_SHARED_LISTS && (!isOwner || list.people?.length > 0);

  const items = [
    { label: C.myLists.rename, onClick: () => setOpen('rename') },
    ...(shared ? [{ label: C.addPeoplePaused, disabled: true }] : []),
    ...(shareable ? [{
      label: C.myLists.share,
      onClick: () => share({ url: buildListShareUrl({ listId: list.id }), title: `${list.name} · Plot`, text: SHARING.listText(list.name), event: EVENTS.LIST_SHARED, eventProps: { list_id: list.id } }),
    }] : []),
    isOwner
      ? { label: C.myLists.delete, onClick: () => setOpen('delete'), danger: true }
      : { label: C.leave, onClick: () => setOpen('leave'), danger: true },
  ];

  return (
    <>
      <KebabMenu ariaLabel={C.myLists.listOptions(list.name)} items={items} buttonClassName="list-options-btn list-cover-menu-btn" />
      {open === 'rename' && <RenameListDialog list={list} onClose={close} />}
      {open === 'leave' && (
        <ConfirmModal
          title={C.leaveTitle(list.name)}
          wordmark={false}
          message={C.leaveBody}
          confirmLabel={C.leave}
          danger
          onConfirm={async () => { await customLists.leaveList(list.id); close(); }}
          onClose={close}
        />
      )}
      {open === 'delete' && (
        <ConfirmModal
          title={`Delete "${list.name}"?`}
          wordmark={false}
          message={count > 0 ? `This list has ${count} title${count === 1 ? '' : 's'}. This can't be undone.` : "This can't be undone."}
          confirmLabel={C.myLists.delete}
          danger
          onConfirm={async () => { await customLists.deleteList(list.id); close(); }}
          onClose={close}
        />
      )}
    </>
  );
}

/** @param {{ list: { id: string, name: string }, onClose: () => void }} props */
function RenameListDialog({ list, onClose }) {
  const { customLists } = useApp();
  const [name, setName] = useState(list.name);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(/** @type {string | null} */ (null));
  const save = async () => {
    if (!name.trim() || busy) return;
    setBusy(true);
    const message = await customListRenameMessage(customLists.renameList, list.id, name);
    setBusy(false);
    setError(message);
    if (!message) onClose();
  };
  return (
    <ResponsiveDialog title={C.myLists.renameTitle} onClose={onClose}>
      <form className="wt-accept" onSubmit={e => { e.preventDefault(); save(); }}>
        <label className="wt-field">
          <span className="wt-accept-label">{C.myLists.rename}</span>
          <input type="text" className="wt-search" value={name} onChange={e => setName(e.target.value)} autoFocus />
        </label>
        {error && <p className="mylists-rename-error" role="alert">{error}</p>}
        <div className="wt-dialog-actions">
          <button type="button" className="btn btn-text btn-sm" onClick={onClose}>{COMMON.cancel}</button>
          <button type="submit" className="btn btn-primary btn-sm" disabled={!name.trim() || busy}>{COMMON.save}</button>
        </div>
      </form>
    </ResponsiveDialog>
  );
}

/**
 * The people panel at the top of a shared list's left column.
 *
 * @param {{ members: import('@plot/core/sharedLists.js').ListMember[], total: number,
 *   filter: string | null, onFilter: (id: string | null) => void }} props
 */
export function ListPeoplePanel({ members, total, filter, onFilter }) {
  const names = members.map(m => (m.isYou ? P.you : personName(m)));
  return (
    <section className="hist-card cl-people" aria-label={P.onThisList}>
      <div className="cl-people-summary">
        <MemberStack people={members} max={4} />
        <span className="cl-people-names">{P.summary(names, total)}</span>
      </div>
      <div className="cl-people-rows" role="group" aria-label={P.filterBy}>
        <span className="cl-people-kicker">{P.filterBy}</span>
        {members.map((m, i) => (
          <button
            key={m.user_id}
            type="button"
            className="cal-filter-row cl-people-row"
            aria-pressed={filter === m.user_id}
            title={P.filterHint(names[i])}
            onClick={() => onFilter(filter === m.user_id ? null : m.user_id)}
          >
            <span className="cal-filter-name">{names[i]}</span>
            <span className="cl-people-count">{m.isOwner ? P.ownerCount(m.count) : m.count}</span>
          </button>
        ))}
      </div>
      <p className="cl-paused-note">{C.addPeoplePaused}</p>
    </section>
  );
}

/**
 * The phone list's people line: avatar stack and "4 people · 12 titles".
 *
 * @param {{ members: import('@plot/core/sharedLists.js').ListMember[], total: number, onOpen: () => void }} props
 */
export function ListPeopleLine({ members, total, onOpen }) {
  return (
    <div className="cl-lead">
      <button type="button" className="cl-lead-people" onClick={onOpen} aria-label={P.peopleButton(members.length)} aria-haspopup="dialog">
        <MemberStack people={members} max={4} />
        <span>{P.countSummary(members.length, total)}</span>
      </button>
    </div>
  );
}

/**
 * Tapping the people on the phone list: who is on it and how many titles
 * each person added. Adding people is paused; Watch Together button removed.
 *
 * @param {{ members: import('@plot/core/sharedLists.js').ListMember[], onClose: () => void }} props
 */
export function ListPeopleSheet({ members, onClose }) {
  return (
    <ResponsiveDialog title={P.onThisList} onClose={onClose}>
      <div className="wt-accept cl-people-sheet">
        {members.map(m => (
          <div key={m.user_id} className="wt-row">
            <PersonAvatar person={m} />
            <span className="wt-person-text">
              <span className="wt-person-name">{m.isYou ? P.you : personName(m)}</span>
              <span className="wt-note">{P.added(m.count)}</span>
            </span>
            {m.isOwner && <Tag label={P.owner} />}
          </div>
        ))}
        <p className="cl-paused-note">{C.addPeoplePaused}</p>
      </div>
    </ResponsiveDialog>
  );
}
