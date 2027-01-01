// The title page for a movie, a show or an anime (Figma "Web / Title / Movie",
// "TV" and "Anime" and their phone frames; Stage B). Render only:
// TitleStageB.jsx owns the data and the saves, so Storybook can draw every
// state. Mounted where MediaPanel is.
//
// A backdrop hero (back, share, more; kind, title, facts), then the status
// buttons, genre tags and overview, then Details for a movie or the current
// season's episodes for a show. Where to watch and More like this sit in a
// right column on desktop; on a phone Where to watch follows the status
// buttons, as the phone frames draw it.
import { useState } from 'react';
import { TITLE_STAGE_B } from '@plot/core/copy/titleStageB.js';
import { REVIEW_MAX, STAR_COUNT, ratingFromPointer, starFillPercent } from '@plot/core/ratings.js';
import { alsoAsFolds, alsoAsShown } from '@plot/core/mediaItemPage.js';
import Icon from '../Icon.jsx';
import KebabMenu from '../KebabMenu.jsx';
import ReadOnlyLine from '../ReadOnlyLine.jsx';
import ResponsiveDialog from '../ResponsiveDialog.jsx';
import StarIcon from '../StarIcon.jsx';
import WritingBox from '../WritingBox.jsx';
import { MEDIA } from '@plot/core/copy/media.js';
import './TitleStageB.css';
import { CastFollowCard, FollowPill } from '../PeopleFollow.jsx';

const T = TITLE_STAGE_B;
const KIND_ICON = { movie: 'film', tv: 'tv', anime: 'bolt' };
// Similar titles shown before "See all". Desktop draws the first four (two rows).
const SIMILAR_COUNT = 8;

/** The directors in the Details table: each name opens the person, and a
 * compact Follow beside it (Premium; useFollowPerson opens the sheet for Free). */
function DetailPeople({ people, actions }) {
  return (
    <span className="tb-people">
      {people.map(person => (
        <span key={person.id} className="tb-person">
          {actions.onOpen
            ? <button type="button" className="tb-person-name" onClick={() => actions.onOpen(person)}>{person.name}</button>
            : <span>{person.name}</span>}
          {actions.canFollow && (
            <FollowPill following={actions.isFollowing(person.id)} busy={actions.busyId === person.id} name={person.name} onClick={() => actions.onToggle(person)} />
          )}
        </span>
      ))}
    </span>
  );
}

function Hero({ title, share, menu, favorite = null, onBack }) {
  return (
    <header className="tb-hero">
      {title?.backdrop && <img className="tb-hero-art" src={title.backdrop} alt="" />}
      <div className="tb-hero-scrim" aria-hidden="true" />
      <div className="tb-hero-top">
        <button type="button" className="tb-round tb-round--back" onClick={onBack} aria-label={T.back}>
          <Icon name="chevronRight" size={20} />
        </button>
        <div className="tb-hero-actions">
          {/* The heart beside Share (Savannah, 29 Dec 2026), the same place as on iPhone.
              It takes the accent once the title is a favorite. */}
          {favorite && (
            <button type="button" className={`tb-round${favorite.on ? ' tb-round--on' : ''}`} onClick={favorite.onToggle} aria-label={favorite.label} aria-pressed={favorite.on}>
              <Icon name="heart" size={20} filled={favorite.on} />
            </button>
          )}
          {share && (
            <button type="button" className="tb-round" onClick={share.onShare} aria-label={share.copied ? T.copied : T.share}>
              <Icon name={share.copied ? 'check' : 'upload'} size={20} />
            </button>
          )}
          {menu?.length > 0 && (
            <KebabMenu ariaLabel={T.more} items={menu} buttonClassName="tb-round" trigger={<Icon name="more" size={20} strokeWidth={2.4} />} />
          )}
        </div>
      </div>
      {title && (
        <div className="tb-hero-text">
          <span className="tb-kind"><Icon name={KIND_ICON[title.kind]} size={12} />{T.kinds[title.kind]}</span>
          <h1 className="tb-title">{title.name}</h1>
          {title.facts && <p className="tb-facts">{title.facts}</p>}
        </div>
      )}
    </header>
  );
}

/** Five half-star targets. `value` is the stored 1-10 rating. */
function Stars({ value, disabled, onPick }) {
  const [hover, setHover] = useState(0);
  const shown = hover || value;
  return (
    <div className="tb-stars" role="group" aria-label={T.yourRating} onPointerLeave={() => setHover(0)}>
      {Array.from({ length: STAR_COUNT }, (_, i) => i + 1).map(n => (
        <button
          key={n}
          type="button"
          className="tb-star"
          disabled={disabled}
          aria-label={T.ratingStars(n)}
          onPointerMove={(e) => { if (e.pointerType !== 'touch') setHover(ratingFromPointer(e, n)); }}
          onClick={(e) => onPick(ratingFromPointer(e, n))}
        >
          <StarIcon fillPercent={starFillPercent(shown, n)} />
        </button>
      ))}
    </div>
  );
}

function Status({ status }) {
  const { value, isMovie, readOnly, busy } = status;
  const saved = value === 'want';
  return (
    <section className={`tb-status tb-status--${value}`}>
      {(value === 'none' || value === 'want') && (!readOnly || saved) && (
        <div className="tb-status-pair">
          <button type="button" className="btn btn-primary" onClick={status.onToggleWant} disabled={busy} aria-pressed={saved}>
            <Icon name="bookmark" size={16} filled={saved} />
            <span>{T.want}</span>
          </button>
          {!readOnly && (
            <button type="button" className="btn btn-secondary" onClick={isMovie ? status.onMarkWatched : status.onStart} disabled={busy}>
              {isMovie ? T.iveWatched : T.imWatching}
            </button>
          )}
        </div>
      )}

      {value === 'watching' && (
        <>
          <div className="tb-status-row">
            <span className="tb-chip tb-chip--watching"><Icon name="play" size={12} filled />{T.watching}</span>
            {!readOnly && <button type="button" className="btn btn-text btn-sm" onClick={status.onDidntFinish} disabled={busy}>{T.didntFinish}</button>}
          </div>
          {!readOnly && (
            <button type="button" className="btn btn-primary" onClick={status.onMarkWatched} disabled={busy}>
              <Icon name="check" size={16} strokeWidth={2.4} />
              <span>{T.markWatched}</span>
            </button>
          )}
        </>
      )}

      {(value === 'watched' || value === 'dnf') && (
        <div className="tb-status-row">
          {value === 'watched'
            ? <span className="tb-chip tb-chip--watched"><Icon name="check" size={12} strokeWidth={2.4} />{T.watched}</span>
            : <span className="tb-chip tb-chip--dnf">{T.didntFinish}</span>}
          <Stars value={status.rating} disabled={busy || readOnly} onPick={status.onRate} />
        </div>
      )}

      {readOnly && <ReadOnlyLine className="tb-readonly" text={T.readOnly} />}
      {status.error && <p className="tb-error" role="alert">{status.error}</p>}
    </section>
  );
}

/**
 * The review and the private note: two matching boxes, side by side from
 * 640px and stacked on a phone. Both always show, and an empty one says why
 * (titleWritingBoxes in @plot/core/titleStageB.js).
 */
function Writing({ status }) {
  const { review, note } = status.writing;
  const reviewEmpty = { needsWatched: T.reviewNeedsWatched, prompt: T.reviewEmpty, none: T.reviewNone };
  const noteEmpty = { prompt: T.noteEmpty, none: T.noteNone, loading: T.noteLoading, error: T.noteLoadError };
  return (
    <div className="tb-writing">
      <WritingBox
        title={T.reviewBoxTitle}
        audience={status.publicProfile ? T.reviewAudiencePublic : T.reviewAudiencePrivate}
        text={review.text}
        empty={reviewEmpty[review.empty] ?? ''}
        action={review.canEdit ? (review.text ? T.editReview : T.writeReview) : ''}
        onAction={status.onReview}
        disabled={status.busy}
        actionClassName="btn btn-secondary btn-sm"
      />
      <WritingBox
        title={T.noteTitle}
        audience={T.notePrivacy}
        text={note.text}
        empty={noteEmpty[note.empty] ?? ''}
        action={note.canEdit ? (note.text ? T.editNote : T.addNote) : ''}
        onAction={status.onNote}
        isPrivate
        actionClassName="btn btn-secondary btn-sm"
      />
    </div>
  );
}

/**
 * The trailer: the title's artwork with a play button, then YouTube's
 * privacy-enhanced player in its place (the web app's CSP allows only
 * youtube-nocookie.com). Nothing loads from YouTube until it is pressed.
 * The frame is 16:9 and fills its column, up to 720px wide.
 */
function Trailer({ trailer }) {
  const [playing, setPlaying] = useState('');
  const on = playing === trailer.key;
  return (
    <section className="tb-section tb-trailer-section" aria-labelledby="tb-trailer-title">
      <h2 id="tb-trailer-title" className="tb-h2">{T.trailer}</h2>
      <div className="tb-trailer">
        {on ? (
          <iframe
            className="tb-trailer-frame"
            src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(trailer.key)}?autoplay=1&playsinline=1&rel=0`}
            title={T.trailer}
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            referrerPolicy="strict-origin-when-cross-origin"
            allowFullScreen
          />
        ) : (
          <button type="button" className="tb-trailer-poster" onClick={() => setPlaying(trailer.key)} aria-label={T.playTrailer}>
            {trailer.image && <img src={trailer.image} alt="" loading="lazy" />}
            <span className="tb-trailer-play" aria-hidden="true"><Icon name="play" size={24} filled /></span>
          </button>
        )}
      </div>
    </section>
  );
}

function ProviderChip({ offer, yours = false, logo, link, onSignup }) {
  const src = logo?.(offer.logoPath);
  const inner = (
    <>
      <span className="tb-provider-mark">{src ? <img src={src} alt="" loading="lazy" /> : <span aria-hidden="true">{offer.providerName.charAt(0).toUpperCase()}</span>}</span>
      <span>{offer.providerName}</span>
      {yours && <span className="tb-provider-note">{T.included}</span>}
    </>
  );
  const className = `tb-provider${yours ? ' tb-provider--yours' : ''}`;
  // Plain labels. Only a service with a sign-up link (core/signupLinks.js) opens anything.
  if (!link) return <li className={className}>{inner}</li>;
  return (
    <li>
      <button type="button" className={`${className} tb-provider--link`} onClick={() => onSignup(offer, link)} aria-label={T.signUpChip(offer.providerName)}>
        {inner}
      </button>
    </li>
  );
}

function WhereToWatch({ watch }) {
  const { yours, others, rentBuy, networks = [], inTheaters, region, logo, signupFor, onSignup } = watch;
  const group = (label, offers, tone) => offers.length > 0 && (
    <div className="tb-watch-group">
      <h3 className={`tb-overline${tone === 'yours' ? ' tb-overline--sage' : ''}`}>{label}</h3>
      <ul className="tb-providers">
        {offers.map(offer => (
          <ProviderChip key={offer.providerId} offer={offer} yours={tone === 'yours'} logo={logo} link={signupFor?.(offer) ?? null} onSignup={onSignup} />
        ))}
      </ul>
    </div>
  );
  const none = !yours.length && !others.length && !rentBuy.length;
  return (
    <section className="tb-watch" aria-labelledby="tb-watch-title">
      <h2 id="tb-watch-title" className="tb-watch-title">{T.whereToWatch}</h2>
      {group(T.onYourServices, yours, 'yours')}
      {group(yours.length ? T.otherServices : T.streaming, others)}
      {group(T.rentOrBuy, rentBuy)}
      {none && inTheaters && <span className="tb-chip tb-chip--watched">{T.inTheaters}</span>}
      {none && !inTheaters && group(T.airsOn, networks)}
      {none && !inTheaters && !networks.length && <p className="tb-watch-none">{T.noOffers(region)}</p>}
      {none && !inTheaters && !networks.length && watch.arrivalAsk}
      {!none && <p className="tb-watch-source">{T.watchSource}</p>}
    </section>
  );
}

function Episodes({ episodes }) {
  const { season, seasons, rows, loading, error, canTick, busy } = episodes;
  return (
    <section className="tb-section" aria-labelledby="tb-episodes-title">
      <div className="tb-section-head">
        <h2 id="tb-episodes-title" className="tb-h2">
          <span className="tb-phone">{T.episodes}</span>
          <span className="tb-desk">{T.seasonLabel(season)}</span>
        </h2>
        <button type="button" className="tb-see-all" onClick={episodes.onAll}>
          <span>{T.allEpisodes}</span>
          <Icon name="chevronRight" size={16} />
        </button>
      </div>
      {seasons.length > 1 && (
        <div className="tb-seasons tb-phone" role="radiogroup" aria-label={T.chooseSeason}>
          {seasons.map(n => (
            <button key={n} type="button" role="radio" aria-checked={n === season} className={`tb-season${n === season ? ' is-on' : ''}`} onClick={() => episodes.onSeason(n)}>
              {T.seasonLabel(n)}
            </button>
          ))}
        </div>
      )}
      {episodes.tickError && <p className="tb-error" role="alert">{episodes.tickError}</p>}
      {loading ? (
        <ul className="tb-eps" role="status" aria-label={T.loading}>
          {[0, 1, 2].map(i => <li key={i} className="tb-ep tb-ep--skeleton" />)}
        </ul>
      ) : rows.length === 0 ? (
        <p className="tb-note">{error ? T.episodesError : T.noEpisodes}</p>
      ) : (
        <ul className="tb-eps">
          {rows.map(row => {
            const watched = row.state === 'watched';
            return (
              <li key={row.number} className={`tb-ep tb-ep--${row.state}`}>
                <span className="tb-ep-num">{T.episodeNumber(row.number)}</span>
                <span className="tb-ep-body">
                  <span className="tb-ep-name">{row.name || T.episodeName(row.number)}</span>
                  <span className="tb-ep-meta">{T.episodeMeta(row.date, row.runtime)}</span>
                </span>
                {row.state === 'next' && <span className="tb-up-next">{T.upNext}</span>}
                {canTick ? (
                  <button
                    type="button"
                    className={`tb-tick${watched ? ' is-on' : ''}`}
                    onClick={() => episodes.onTick(row)}
                    disabled={busy != null}
                    aria-pressed={watched}
                    aria-label={watched ? T.unmarkEpisode(row.number) : T.markEpisode(row.number)}
                  >
                    <span className="tb-tick-ring">{watched && <Icon name="check" size={14} strokeWidth={2.4} />}</span>
                  </button>
                ) : watched && (
                  <span className="tb-tick is-on tb-tick--static"><span className="tb-tick-ring"><Icon name="check" size={14} strokeWidth={2.4} label={T.watched} /></span></span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/* The same story in another format (a book, an audiobook, a game). Shown only when there is one. */
function AlsoAs({ alsoAs }) {
  // A much-filmed book has a dozen links: the first few, then "See all" (alsoAsShown in core).
  const [all, setAll] = useState(false);
  return (
    <section className="tb-section tb-also" aria-labelledby="tb-also-title">
      <div className="tb-section-head">
        <h2 id="tb-also-title" className="tb-h2">{T.alsoAs}</h2>
        {alsoAsFolds(alsoAs.links) && (
          <button type="button" className="tb-see-all" onClick={() => setAll(v => !v)} aria-expanded={all}>
            <span>{all ? T.showLess : T.seeAll}</span>
            <Icon name="chevronRight" size={16} />
          </button>
        )}
      </div>
      <ul className="tb-also-list">
        {alsoAsShown(alsoAs.links, all).map(link => (
          <li key={link.key}>
            <button type="button" className="tb-also-link" onClick={() => alsoAs.onOpen(link)}>
              <span className="tb-also-title">{link.title}</span>
              <span className="tb-also-meta">{link.label}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Similar({ similar }) {
  const [all, setAll] = useState(false);
  const shown = all ? similar.items : similar.items.slice(0, SIMILAR_COUNT);
  return (
    <section className="tb-section tb-similar" aria-labelledby="tb-similar-title">
      <div className="tb-section-head">
        <h2 id="tb-similar-title" className="tb-h2">{T.moreLikeThis}</h2>
        {/* Desktop shows four before "See all", a phone's rail shows eight. */}
        {similar.items.length > 4 && (
          <button type="button" className={`tb-see-all${similar.items.length > SIMILAR_COUNT ? '' : ' tb-desk'}`} onClick={() => setAll(v => !v)} aria-expanded={all}>
            <span>{all ? T.showLess : T.seeAll}</span>
            <Icon name="chevronRight" size={16} />
          </button>
        )}
      </div>
      <ul className={`tb-cards${all ? ' tb-cards--all' : ''}`}>
        {shown.map(item => {
          const saved = similar.isSaved(item);
          return (
            <li key={`${item.media_type}-${item.id}`} className="tb-card">
              <div className="tb-card-art">
                <button type="button" className={`tb-cover${item.poster ? '' : ' tb-cover--bare'}`} onClick={() => similar.onOpen(item)} aria-label={MEDIA.withShown(T.open(item.title), T.kinds[item.kind])}>
                  {item.poster ? <img src={item.poster} alt="" loading="lazy" /> : <span className="tb-cover-title">{item.title}</span>}
                </button>
                {(similar.canSave || saved) && (
                  <button type="button" className={`tb-card-save${saved ? ' is-on' : ''}`} onClick={() => similar.onToggleSave(item)} aria-pressed={saved} aria-label={saved ? T.unsaveTitle(item.title) : T.saveTitle(item.title)}>
                    <Icon name="bookmark" size={16} filled={saved} />
                  </button>
                )}
              </div>
              <p className="tb-card-title">{item.title}</p>
              <p className="tb-card-meta">{T.cardMeta(item.year, T.kinds[item.kind])}</p>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/**
 * "Add to list", from the more menu: the viewer's lists, each a switch.
 * @param {{ lists: Array<{ id: string, name: string, on: boolean }>, busyId?: string | null, error?: string, onToggle: (list: { id: string, on: boolean }) => void, onClose: () => void }} props
 */
export function TitleListsDialog({ lists, busyId = null, error = '', onToggle, onClose }) {
  return (
    <ResponsiveDialog title={T.addToList} onClose={onClose} closeLabel={T.done}>
      <div className="tb-dialog-body">
      {error && <p className="tb-error" role="alert">{error}</p>}
      {lists.length === 0 ? (
        <p className="tb-note">{T.listsEmpty}</p>
      ) : (
        <ul className="tb-lists">
          {lists.map(list => (
            <li key={list.id}>
              <button type="button" className="tb-list" role="checkbox" aria-checked={list.on} disabled={busyId === list.id} onClick={() => onToggle(list)}>
                <span className="tb-list-name">{list.name}</span>
                <span className={`tb-tick-ring${list.on ? ' is-on' : ''}`}>{list.on && <Icon name="check" size={14} strokeWidth={2.4} />}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      </div>
    </ResponsiveDialog>
  );
}

/**
 * "Write a review": one field, saved with the existing watched entry.
 * @param {{ review: string, saving?: boolean, error?: string, onSave: (text: string) => void, onClose: () => void }} props
 */
export function TitleReviewDialog({ review, saving = false, error = '', onSave, onClose }) {
  const [text, setText] = useState(review);
  return (
    <ResponsiveDialog
      title={T.reviewTitle}
      onClose={onClose}
      footer={(
        <>
          <button type="button" className="btn btn-text btn-sm" onClick={onClose} disabled={saving}>{T.cancel}</button>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => onSave(text)} disabled={saving || text === review}>{T.save}</button>
        </>
      )}
    >
      <div className="tb-dialog-body">
      <textarea className="tb-review" value={text} maxLength={REVIEW_MAX} placeholder={T.reviewPlaceholder} aria-label={T.reviewTitle} disabled={saving} onChange={(e) => setText(e.target.value)} />
      <p className="tb-review-count">{REVIEW_MAX - text.length}</p>
      {error && <p className="tb-error" role="alert">{error}</p>}
      </div>
    </ResponsiveDialog>
  );
}

/**
 * @param {{
 *   state: 'loading' | 'error' | 'ready',
 *   closing?: boolean,
 *   onBack: () => void,
 *   onRetry?: () => void,
 *   title?: { name: string, kind: import('@plot/core/titleStageB.js').TitleKind, facts: string, backdrop: string | null, genres: string[], overview: string },
 *   share?: { onShare: () => void, copied: boolean } | null,
 *   menu?: Array<{ label: string, onClick: () => void, danger?: boolean }>,
 *   favorite?: { on: boolean, label: string, onToggle: () => void } | null,
 *   status?: {
 *     value: import('@plot/core/titleStageB.js').TitleStatus, isMovie: boolean, readOnly: boolean, busy: boolean, error: string,
 *     rating: number, publicProfile?: boolean,
 *     writing?: { review: import('@plot/core/titleStageB.js').TitleWritingBox, note: import('@plot/core/titleStageB.js').TitleWritingBox } | null,
 *     onToggleWant: () => void, onStart: () => void, onMarkWatched: () => void, onDidntFinish: () => void,
 *     onRate: (picked: number) => void, onReview: () => void, onNote?: () => void,
 *   },
 *   trailer?: { key: string, image: string | null } | null,
 *   details?: import('@plot/core/titleStageB.js').TitleDetailRow[],
 *   cast?: import('@plot/core/titleStageB.js').TitleCastMember[],
 *   people?: { canFollow: boolean, isFollowing: (id: number) => boolean, busyId: number | null, onToggle: (person: any) => void, onOpen: ((person: any) => void) | null } | null,
 *   watch?: {
 *     yours: import('@plot/core/titleStageB.js').TitleOffer[], others: import('@plot/core/titleStageB.js').TitleOffer[], rentBuy: import('@plot/core/titleStageB.js').TitleOffer[],
 *     networks?: import('@plot/core/titleStageB.js').TitleOffer[], inTheaters: boolean, region: string | null,
 *     logo?: (path: string | null) => string | null,
 *     signupFor?: (offer: any) => any, onSignup?: (offer: any, link: any) => void,
 *     arrivalAsk?: import('react').ReactNode,
 *   },
 *   episodes?: null | {
 *     season: number, seasons: number[], onSeason: (season: number) => void,
 *     rows: import('@plot/core/titleStageB.js').TitleEpisodeRow[], loading: boolean, error: boolean,
 *     canTick: boolean, busy: number | null, tickError: string,
 *     onTick: (row: import('@plot/core/titleStageB.js').TitleEpisodeRow) => void, onAll: () => void,
 *   },
 *   similar?: {
 *     items: Array<{ id: number, media_type: string, title: string, year: string, kind: string, poster: string | null }>,
 *     isSaved: (item: any) => boolean, canSave: boolean, onOpen: (item: any) => void, onToggleSave: (item: any) => void,
 *   },
 *   alsoAs?: null | { links: Array<{ key: string, title: string, label: string }>, onOpen: (link: any) => void },
 *   alerts?: import('react').ReactNode,
 *   pageRef?: import('react').Ref<HTMLDivElement>,
 * }} props  `episodes` is null for a movie. `status.writing` is titleWritingBoxes' answer (null signed out: no boxes); `status.publicProfile` picks who the review is visible to. `alerts` is the alert cards under the episodes (TitleStageB.jsx).
 */
export default function TitleStageBView({ state, closing = false, onBack, onRetry, title, share = null, menu = [], favorite = null, status, details = [], cast = [], people = null, watch, episodes = null, similar, alsoAs = null, alerts = null, trailer = null, pageRef }) {
  const ready = state === 'ready' && title;
  return (
    <div ref={pageRef} className={`tb-page${closing ? ' is-closing' : ''}`} role="region" aria-label={ready ? title.name : T.loading} tabIndex={-1}>
      <Hero title={ready ? title : null} share={ready ? share : null} menu={ready ? menu : []} favorite={ready ? favorite : null} onBack={onBack} />

      {state === 'loading' && <div className="tb-content tb-content--wait" role="status" aria-label={T.loading}><span className="tb-wait" /><span className="tb-wait tb-wait--short" /></div>}

      {state === 'error' && (
        <div className="tb-content tb-content--wait">
          <p className="tb-note" role="alert">{T.loadError}</p>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onRetry}>{T.retry}</button>
        </div>
      )}

      {ready && (
        <div className="tb-content">
          <div className="tb-left">
            <Status status={status} />
            {status.writing && <Writing status={status} />}
            {title.genres.length > 0 && (
              <ul className="tb-tags">
                {title.genres.map(genre => <li key={genre} className="tb-tag">{genre}</li>)}
              </ul>
            )}
            {title.overview && <p className="tb-overview">{title.overview}</p>}
            {trailer?.key && <Trailer trailer={trailer} />}
            {cast.length > 0 && (
              <section className="tb-section tb-cast" aria-labelledby="tb-cast-title">
                <h2 id="tb-cast-title" className="tb-h2">{T.cast}</h2>
                <div className="tb-cast-rail">
                  {cast.map(person => (
                    <CastFollowCard
                      key={person.id}
                      person={person}
                      following={!!people?.isFollowing(person.id)}
                      busy={people?.busyId === person.id}
                      showFollow={!!people?.canFollow}
                      onOpen={people?.onOpen ? () => people.onOpen(person) : undefined}
                      onToggle={() => people?.onToggle(person)}
                    />
                  ))}
                </div>
              </section>
            )}
            {details.length > 0 && (
              <section className="tb-section tb-details" aria-labelledby="tb-details-title">
                <h2 id="tb-details-title" className="tb-h2">{T.details}</h2>
                <dl className="tb-table">
                  {details.map(row => (
                    <div key={row.key} className="tb-table-row">
                      <dt>{T.detailRows[row.key]}</dt>
                      {row.people?.length && people ? <dd><DetailPeople people={row.people} actions={people} /></dd> : <dd>{row.value}</dd>}
                    </div>
                  ))}
                </dl>
              </section>
            )}
            {episodes && <Episodes episodes={episodes} />}
            {alerts && <div className="tb-alerts">{alerts}</div>}
          </div>
          <aside className="tb-right">
            <WhereToWatch watch={watch} />
            {alsoAs?.links.length > 0 && <AlsoAs alsoAs={alsoAs} />}
            {similar.items.length > 0 && <Similar similar={similar} />}
          </aside>
        </div>
      )}
    </div>
  );
}
