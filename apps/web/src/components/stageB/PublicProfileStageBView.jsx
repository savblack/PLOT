// Someone else's profile (Figma "Web / Public profile" and "Mobile / Public
// profile"; Stage B). Render only: PublicProfileStageB.jsx owns the data, so
// Storybook can draw every state. Shown at /u/:username to anyone who is not
// the owner while STAGE_B_ENABLED is on.
//
// The top and the shelves are ProfileStageBView.jsx's. This file adds what a
// visitor gets: Follow and Share profile, the private-account note, and the
// page for a handle that is not public.
//
// iPhone: not built yet. Its screen should take the same rules from @plot/core/profileStageB.js.
import { PROFILE_STAGE_B } from '@plot/core/copy/profileStageB.js';
import Icon from '../Icon.jsx';
import { ProfileLoading, ProfileShelves, ProfileTop } from './ProfileStageBView.jsx';
import './PublicProfileStageB.css';

const P = PROFILE_STAGE_B;

function Actions({ viewerState, followBusy, onFollow, onUnfollow, onJoin, onSignIn, onShare, shareCopied }) {
  const share = (
    <button type="button" className="pf-btn pf-btn--md" onClick={onShare}>
      <Icon name="upload" size={16} /><span aria-live="polite">{shareCopied ? P.copied : P.shareProfile}</span>
    </button>
  );
  if (viewerState === 'signedOut') {
    return (
      <>
        <button type="button" className="pf-btn pf-btn--md pf-btn--primary" onClick={onJoin}>{P.joinToFollow}</button>
        <button type="button" className="pf-btn pf-btn--md" onClick={onSignIn}>{P.signIn}</button>
        {share}
      </>
    );
  }
  return (
    <>
      {(viewerState === 'follow' || viewerState === 'request') && (
        <button type="button" className="pf-btn pf-btn--md pf-btn--primary" onClick={onFollow} disabled={followBusy}>
          <Icon name="plus" size={16} /><span>{viewerState === 'request' ? P.requestToFollow : P.follow}</span>
        </button>
      )}
      {(viewerState === 'following' || viewerState === 'requested') && (
        <button type="button" className="pf-btn pf-btn--md" onClick={onUnfollow} disabled={followBusy} aria-pressed="true">
          {viewerState === 'requested' ? P.requested : P.following}
        </button>
      )}
      {share}
    </>
  );
}

/**
 * @param {{
 *   loading: boolean,
 *   notFound?: boolean,           the handle did not resolve: no such person, or not public to this viewer
 *   username: string,
 *   name?: string,
 *   avatarUrl?: string | null,
 *   isPremium?: boolean,
 *   isSupporter?: boolean,
 *   followers?: number,
 *   bio?: string | null,
 *   links?: { key: string, label: string, href: string }[],
 *   stats?: import('@plot/core/profileStageB.js').ProfileStat[],
 *   shelves?: import('@plot/core/profileStageB.js').ProfileShelf[],
 *   favoritesLabel?: string,
 *   viewerState: Exclude<import('@plot/core/profileStageB.js').ProfileViewerState, 'own'>,
 *   followBusy?: boolean,
 *   onFollow?: () => void,
 *   onUnfollow?: () => void,
 *   onJoin?: () => void,
 *   onSignIn?: () => void,
 *   onCreateAccount?: () => void,
 *   onShare?: () => void,
 *   shareCopied?: boolean,
 *   menu?: import('react').ReactNode,   report and block, drawn by the page that owns them
 *   locked?: boolean,                   a private account this viewer does not follow
 *   onBack: () => void,
 *   onOpenPeople?: (kind: 'followers' | 'following') => void,
 *   onOpen?: (card: any) => void,
 *   isSaved?: (card: any) => boolean,
 *   onToggleSave?: ((card: any) => void) | null,
 *   onSeeAll?: (section: 'favourites' | 'lists' | 'history') => void,
 *   art?: (path: string | null | undefined, size: string) => string | null,
 * }} props
 */
export default function PublicProfileStageBView({
  loading, notFound = false, username, name = '', avatarUrl, isPremium, isSupporter, followers = 0, bio, links, stats = [], shelves = [],
  favoritesLabel = '', viewerState, followBusy = false, onFollow, onUnfollow, onJoin, onSignIn, onCreateAccount, onShare, shareCopied = false,
  menu = null, locked = false, onBack, onOpenPeople = () => {}, onOpen = () => {}, isSaved, onToggleSave, onSeeAll = () => {}, art,
}) {
  if (loading) return <div className="pf-page pub-page"><ProfileLoading /></div>;
  if (notFound) {
    return (
      <div className="pf-page pub-page">
        <div className="pub-missing">
          <h1 className="pub-missing-title">{P.notPublicTitle}</h1>
          <p className="pub-missing-body">{P.notPublicBody(username)}</p>
          {viewerState === 'signedOut' && (
            <div className="pub-missing-actions">
              <button type="button" className="pf-btn pf-btn--md pf-btn--primary" onClick={onCreateAccount}>{P.createAccount}</button>
              <button type="button" className="pf-btn pf-btn--md" onClick={onSignIn}>{P.signIn}</button>
            </div>
          )}
        </div>
      </div>
    );
  }
  return (
    <div className="pf-page pub-page">
      <ProfileTop
        visitor
        name={name}
        username={username}
        avatarUrl={avatarUrl}
        isPremium={isPremium}
        isSupporter={isSupporter}
        detail={followers > 0 && (
          <button type="button" className="pf-handle-btn" onClick={() => onOpenPeople('followers')}>{P.followerCount(followers)}</button>
        )}
        bio={bio}
        links={links}
        stats={stats}
        onOpenPeople={onOpenPeople}
        onBack={onBack}
        actions={(
          <Actions viewerState={viewerState} followBusy={followBusy} onFollow={onFollow} onUnfollow={onUnfollow}
            onJoin={onJoin} onSignIn={onSignIn} onShare={onShare} shareCopied={shareCopied} />
        )}
        corner={menu}
        cornerOnDesktop
      />
      {locked ? (
        <div className="pub-locked" role="status">
          <p className="pub-locked-title">{P.lockedTitle}</p>
          <p className="pub-locked-body">{viewerState === 'requested' ? P.lockedPending : P.lockedFollow(name)}</p>
        </div>
      ) : (
        <>
          <ProfileShelves shelves={shelves} favoritesLabel={favoritesLabel} onOpen={onOpen} isSaved={isSaved} onToggleSave={onToggleSave} onSeeAll={onSeeAll} art={art} />
          {shelves.length === 0 && <p className="pf-empty" role="status">{P.empty}</p>}
        </>
      )}
    </div>
  );
}
