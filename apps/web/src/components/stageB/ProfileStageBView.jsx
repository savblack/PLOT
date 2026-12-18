// Your own profile (Figma "Web / Profile" and "Mobile / Profile"; Stage B).
// Render only: ProfileStageB.jsx owns the data, so Storybook can draw every
// state. Shown at /u/:username for the signed-in owner while STAGE_B_ENABLED
// is on.
//
// The top of the page (ProfileTop) and the shelves (ProfileShelves) are also
// what a visitor sees, so PublicProfileStageBView.jsx draws the same two
// pieces with its own buttons.
//
// iPhone: not built yet. Its screen should take the same rules from @plot/core/profileStageB.js.
import { useState } from 'react';
import { PROFILE_STAGE_B } from '@plot/core/copy/profileStageB.js';
import { profileInitial, profileWatchedDate } from '@plot/core/profileStageB.js';
import { posterUrl } from '../../utils/images.js';
import Icon from '../Icon.jsx';
import { IconChevronLeft, IconSettings } from '../navIcons.jsx';
import { SupporterBadge } from '../ProfileBadges.jsx';
import './ProfileStageB.css';

const P = PROFILE_STAGE_B;
const defaultArt = (path, size) => (path ? posterUrl(path, size) : null);

function MediaCard({ card, shelfId, saved, onOpen, onToggleSave, art }) {
  const path = art(card.posterPath, 'w342');
  const kind = P.kindNames[card.kind];
  const tag = card.rank ? P.rank(card.rank) : kind;
  const meta = shelfId === 'recent' ? P.watchedOn(profileWatchedDate(card.watchedAt)) : kind;
  return (
    <li className="pf-card">
      <div className="pf-card-art">
        <button type="button" className={`pf-cover${path ? '' : ' pf-cover--bare'}`} onClick={() => onOpen(card)} aria-label={P.open(card.title)}>
          {path ? <img src={path} alt="" loading="lazy" draggable="false" /> : <span className="pf-cover-title">{card.title}</span>}
          <span className={`pf-tag${card.rank ? ' pf-tag--rank' : ''}`}>{tag}</span>
        </button>
        {onToggleSave && (
          <button type="button" className="pf-save" onClick={() => onToggleSave(card)} aria-pressed={saved} aria-label={saved ? P.unsave(card.title) : P.save(card.title)}>
            <Icon name="bookmark" size={16} filled={saved} />
          </button>
        )}
      </div>
      <p className="pf-card-title">{card.title}</p>
      <p className="pf-card-meta">{meta}</p>
    </li>
  );
}

function ListCard({ list, open, onToggle, art }) {
  return (
    <li className="pf-listcard">
      <button type="button" onClick={() => onToggle(list.id)} aria-expanded={open} aria-label={P.openList(list.name)}>
        <span className="pf-listcard-covers">
          {[0, 1, 2].map(i => <span key={i}>{art(list.covers[i], 'w185') && <img src={art(list.covers[i], 'w185')} alt="" loading="lazy" draggable="false" />}</span>)}
        </span>
        <span className="pf-listcard-name">{list.name}</span>
        <span className="pf-listcard-count">{P.listCount(list.count)}</span>
      </button>
    </li>
  );
}

/**
 * The shelves of a profile, in the order @plot/core/profileStageB.js gives them.
 * @param {{
 *   shelves: import('@plot/core/profileStageB.js').ProfileShelf[],
 *   favoritesLabel: string,
 *   onOpen: (card: import('@plot/core/profileStageB.js').ProfileCard) => void,
 *   isSaved?: (card: any) => boolean,
 *   onToggleSave?: ((card: any) => void) | null,
 *   onSeeAll: (section: 'favourites' | 'lists' | 'history') => void,
 *   art?: (path: string | null | undefined, size: string) => string | null,
 * }} props  `onToggleSave` is null when the viewer cannot save (signed out, or a read-only account).
 */
export function ProfileShelves({ shelves, favoritesLabel, onOpen, isSaved = () => false, onToggleSave = null, onSeeAll, art = defaultArt }) {
  const [openList, setOpenList] = useState(null);
  const toggleList = (id) => setOpenList(now => (now === id ? null : id));
  return shelves.map(shelf => {
    const title = shelf.id === 'favourites' ? favoritesLabel : P.shelves[shelf.id];
    const headingId = `pf-shelf-${shelf.id}`;
    const expanded = shelf.lists.find(list => list.id === openList);
    const rail = (cards, label) => (
      <ul className="pf-rail" aria-label={label}>
        {cards.map((card, i) => (
          <MediaCard key={`${card.key}-${i}`} card={card} shelfId={shelf.id} saved={isSaved(card)} onOpen={onOpen} onToggleSave={onToggleSave} art={art} />
        ))}
      </ul>
    );
    return (
      <section key={shelf.id} className="pf-shelf" aria-labelledby={headingId}>
        <div className="pf-shelf-head">
          <h2 id={headingId} className="pf-shelf-title">{title}</h2>
          {shelf.seeAll && (
            <button type="button" className="pf-see-all" onClick={() => onSeeAll(shelf.seeAll)} aria-label={P.seeAllOf(title)}>
              <span>{P.seeAll}</span>
              <Icon name="chevronRight" size={16} />
            </button>
          )}
        </div>
        {shelf.id === 'lists' ? (
          <>
            <ul className="pf-rail pf-rail--lists">
              {shelf.lists.map(list => <ListCard key={list.id} list={list} open={openList === list.id} onToggle={toggleList} art={art} />)}
            </ul>
            {expanded && (
              <div className="pf-list-open">
                <div className="pf-shelf-head">
                  <h3 className="pf-list-open-name">{expanded.name}</h3>
                  <button type="button" className="pf-btn" onClick={() => setOpenList(null)}>{P.closeList}</button>
                </div>
                {rail(expanded.items, expanded.name)}
              </div>
            )}
          </>
        ) : rail(shelf.cards, undefined)}
      </section>
    );
  });
}

/**
 * The top of a profile: who it is, the tiles, and the buttons the page passes in.
 * @param {{
 *   name: string,
 *   username: string,
 *   avatarUrl?: string | null,
 *   isPremium?: boolean,
 *   isSupporter?: boolean,
 *   detail?: import('react').ReactNode,   what follows the handle ("Joined 2024", or the follower count)
 *   bio?: string | null,
 *   links?: { key: string, label: string, href: string }[],
 *   stats: import('@plot/core/profileStageB.js').ProfileStat[],
 *   onOpenPeople: (kind: 'followers' | 'following') => void,
 *   actions?: import('react').ReactNode,
 *   corner?: import('react').ReactNode,   the top right control on a phone (Settings, or the report menu)
 *   cornerOnDesktop?: boolean,            keep `corner` beside the buttons on a wide screen
 *   visitor?: boolean,                    someone else's profile: larger name, buttons above the tiles on a phone
 *   onBack: () => void,
 * }} props
 */
export function ProfileTop({
  name, username, avatarUrl = null, isPremium = false, isSupporter = false, detail = null, bio = null, links = [],
  stats, onOpenPeople, actions = null, corner = null, cornerOnDesktop = false, visitor = false, onBack,
}) {
  return (
    <header className={`pf-top${visitor ? ' pf-top--visitor' : ''}`}>
      <div className="pf-bar">
        <button type="button" className="pf-icon-btn" onClick={onBack} aria-label={P.back}>
          <IconChevronLeft />
        </button>
      </div>
      <div className="pf-id">
        {avatarUrl
          ? <img className="pf-avatar" src={avatarUrl} alt="" />
          : <span className="pf-avatar" aria-hidden="true">{profileInitial(name)}</span>}
        <div className="pf-id-text">
          <h1 className="pf-name">
            <span>{name}</span>
            {isPremium && <Icon name="spark" size={16} filled className="pf-spark" label={P.premium} />}
            {isSupporter && <SupporterBadge size={16} />}
          </h1>
          <p className="pf-handle">
            <span>{P.handle(username)}</span>
            {detail && <><span aria-hidden="true"> · </span>{detail}</>}
          </p>
        </div>
      </div>
      {(actions || corner) && (
        <div className="pf-actions">
          {actions}
          {corner && <span className={`pf-corner${cornerOnDesktop ? '' : ' pf-corner--phone'}`}>{corner}</span>}
        </div>
      )}
      {(bio || links.length > 0) && (
        <div className="pf-about">
          {bio && <p className="pf-bio">{bio}</p>}
          {links.length > 0 && (
            <ul className="pf-links" aria-label={P.links}>
              {links.map(link => (
                <li key={link.key}><a href={link.href} target="_blank" rel="noopener noreferrer nofollow ugc">{link.label}</a></li>
              ))}
            </ul>
          )}
        </div>
      )}
      {stats.length > 0 && (
        <ul className="pf-stats">
          {stats.map(tile => {
            const label = P.stats[tile.id];
            const inner = <><span className="pf-stat-num">{tile.value}</span><span className="pf-stat-label">{label}</span></>;
            return (
              <li key={tile.id}>
                {tile.opens
                  ? <button type="button" className="pf-stat pf-stat--btn" onClick={() => onOpenPeople(tile.opens)} aria-label={P.openPeople(label, tile.value)}>{inner}</button>
                  : <div className="pf-stat">{inner}</div>}
              </li>
            );
          })}
        </ul>
      )}
    </header>
  );
}

/** The page while the profile is on its way. */
export function ProfileLoading() {
  return (
    <div className="pf-loading" role="status" aria-label={P.loading}>
      <span className="pf-avatar" />
      <span className="pf-loading-line" />
    </div>
  );
}

/**
 * @param {{
 *   loading: boolean,
 *   name: string,
 *   username: string,
 *   avatarUrl?: string | null,
 *   isPremium?: boolean,
 *   isSupporter?: boolean,
 *   joinedYear?: string,
 *   bio?: string | null,
 *   links?: { key: string, label: string, href: string }[],
 *   stats: import('@plot/core/profileStageB.js').ProfileStat[],
 *   shelves: import('@plot/core/profileStageB.js').ProfileShelf[],
 *   favoritesLabel: string,
 *   onBack: () => void,
 *   onSettings: () => void,
 *   onEdit: () => void,
 *   onShare: () => void,
 *   editRef?: import('react').Ref<HTMLButtonElement>,
 *   shareRef?: import('react').Ref<HTMLButtonElement>,
 *   onOpenPeople: (kind: 'followers' | 'following') => void,
 *   onOpen: (card: any) => void,
 *   isSaved?: (card: any) => boolean,
 *   onToggleSave?: ((card: any) => void) | null,
 *   onSeeAll: (section: 'favourites' | 'lists' | 'history') => void,
 *   art?: (path: string | null | undefined, size: string) => string | null,
 * }} props
 */
export default function ProfileStageBView({
  loading, name, username, avatarUrl, isPremium, isSupporter, joinedYear = '', bio, links, stats, shelves, favoritesLabel,
  onBack, onSettings, onEdit, onShare, editRef, shareRef, onOpenPeople, onOpen, isSaved, onToggleSave, onSeeAll, art,
}) {
  if (loading) return <div className="pf-page"><ProfileLoading /></div>;
  return (
    <div className="pf-page">
      <ProfileTop
        name={name}
        username={username}
        avatarUrl={avatarUrl}
        isPremium={isPremium}
        isSupporter={isSupporter}
        detail={joinedYear ? P.joined(joinedYear) : null}
        bio={bio}
        links={links}
        stats={stats}
        onOpenPeople={onOpenPeople}
        onBack={onBack}
        actions={(
          <>
            <button type="button" className="pf-btn" onClick={onEdit} ref={editRef}>{P.editProfile}</button>
            <button type="button" className="pf-btn" onClick={onShare} ref={shareRef}>
              <Icon name="upload" size={14} /><span>{P.share}</span>
            </button>
          </>
        )}
        corner={(
          <button type="button" className="pf-icon-btn" onClick={onSettings} aria-label={P.settings}>
            <IconSettings />
          </button>
        )}
      />
      <ProfileShelves shelves={shelves} favoritesLabel={favoritesLabel} onOpen={onOpen} isSaved={isSaved} onToggleSave={onToggleSave} onSeeAll={onSeeAll} art={art} />
      {shelves.length === 0 && <p className="pf-empty" role="status">{P.empty}</p>}
    </div>
  );
}
