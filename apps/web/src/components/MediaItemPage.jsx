import { useId, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMediaItem } from '@plot/core/useMediaItem.js';
import { reportAlsoAsOpen } from '@plot/core/mediaLibrary.js';
import { useFreePlan } from '@plot/core/useFreePlan.js';
import { canTrack, typeGroupFor } from '@plot/core/freeType.js';
import { isPremiumProfile } from '@plot/core/premium.js';
import { alsoAsFolds, alsoAsInCatalog, alsoAsLabel, alsoAsShown, itemFacts, itemNoteState, parseProgressInput, progressInput, progressText, ratingFromTen, ratingToTen } from '@plot/core/mediaItemPage.js';
import { PRIVATE_NOTES } from '@plot/core/copy/privateNotes.js';
import { MEDIA_STATUSES, statusLabel } from '@plot/core/mediaCatalog.js';
import { LIBRARY_TAB_PARAM, mediaItemPath } from '@plot/core/navigation.js';
import { STAR_COUNT, nextRating, ratingFromPointer, starFillPercent } from '../utils/ratings.js';
import { useApp } from '../hooks/useApp.js';
import { MEDIA_ITEM } from '../copy/mediaItemPage.js';
import { FREE_PLAN } from '../copy/freePlan.js';
import { MEDIA_PANEL } from '../copy/mediaPanel.js';
import { COMMON } from '@plot/core/copy/common.js';
import BackLink from './BackLink.jsx';
import Chip, { Tag } from './Chip.jsx';
import EmptyState from './EmptyState.jsx';
import LoadingSpinner from './LoadingSpinner.jsx';
import NoteDialog from './NoteDialog.jsx';
import ReadOnlyLine from './ReadOnlyLine.jsx';
import StarIcon from './StarIcon.jsx';
import WritingBox from './WritingBox.jsx';
import './MediaItemPage.css';

/* Web-only rendering of a book's, audiobook's, game's, anime's or manga's own page (/media/:id).
   Loading, saving and every fact shown live in @plot/core (useMediaItem,
   mediaItemPage, mediaLibrary), so mobile draws the same page its own way.

   The cover is the same poster a movie gets: the shared .media-card-img frame
   (2:3, cover zoomed to fill). See "One poster for every media" in
   docs/design/shared-design-system.md. */

const LIBRARY_PATH = `/my-lists?${LIBRARY_TAB_PARAM}=media`;

/** Five half-star targets on the 1-10 scale, like the title panel's. */
function Stars({ value, disabled, onPick }) {
  const [hover, setHover] = useState(0);
  const shown = hover || value;
  return (
    <div className="media-item-stars" role="group" aria-label={MEDIA_ITEM.ratingLabel} onPointerLeave={() => setHover(0)}>
      {Array.from({ length: STAR_COUNT }, (_, i) => i + 1).map(n => (
        <button
          key={n}
          type="button"
          className="media-item-star"
          disabled={disabled}
          aria-label={MEDIA_PANEL.foot.ratingStars(n)}
          onPointerMove={e => { if (e.pointerType !== 'touch') setHover(ratingFromPointer(e, n)); }}
          onClick={e => onPick(ratingFromPointer(e, n))}
        >
          <StarIcon fillPercent={starFillPercent(shown, n)} />
        </button>
      ))}
    </div>
  );
}

/** The progress box: a book with a page count asks for the page (progressInput), the rest in the row's unit. */
function Progress({ item, row, disabled, onSave }) {
  const id = useId();
  const input = progressInput(item, row);
  const byPage = input.kind === 'page';
  const [text, setText] = useState(progressText(input, row.progress_value));
  const [invalid, setInvalid] = useState(false);
  const label = byPage ? MEDIA_ITEM.pageLabel : MEDIA_ITEM.progressLabel[input.unit];
  const error = byPage ? MEDIA_ITEM.pageInvalid(input.pages) : MEDIA_ITEM.progressInvalid[input.unit];
  const submit = (event) => {
    event.preventDefault();
    const value = parseProgressInput(text, input);
    setInvalid(value === undefined);
    if (value !== undefined) onSave(value);
  };
  return (
    <form className="media-item-progress" onSubmit={submit} noValidate>
      <label className="media-item-label" htmlFor={id}>{label}</label>
      <div className="media-item-progress-row">
        <input
          id={id}
          type="text"
          inputMode={byPage ? 'numeric' : 'decimal'}
          autoComplete="off"
          value={text}
          aria-invalid={invalid || undefined}
          aria-describedby={[byPage ? `${id}-of` : '', invalid ? `${id}-error` : ''].filter(Boolean).join(' ') || undefined}
          onChange={e => { setText(e.target.value); setInvalid(false); }}
        />
        {byPage && <span id={`${id}-of`} className="media-item-progress-of">{MEDIA_ITEM.pageOf(input.pages)}</span>}
        <button type="submit" className="btn-secondary btn-sm" disabled={disabled}>{MEDIA_ITEM.progressSave}</button>
      </div>
      {invalid && <p id={`${id}-error`} className="media-item-error" role="alert">{error}</p>}
    </form>
  );
}

/**
 * The page itself, given everything it shows. Kept apart from the loading so
 * the smoke test can draw it over made-up rows.
 * @param {object} props
 * @param {any} props.item
 * @param {import('@plot/core/mediaLibrary.js').LibraryRow|null} props.row
 * @param {boolean} [props.signedIn]
 * @param {boolean} [props.detailsPending]
 * @param {any[]} [props.links]
 * @param {string|null} [props.saving]
 * @param {boolean} [props.failed]
 * @param {boolean} [props.readOnly] Their free plan keeps something else: show
 *   what they saved and why it cannot change. Removing it is still allowed.
 * @param {(status: string) => void} props.onStatus
 * @param {(value: number|null) => void} props.onProgress
 * @param {(rating: number|null) => void} props.onRating
 * @param {(note: string|null) => Promise<boolean>} [props.onNote] Save the
 *   library row's note (null clears it); resolves whether it was written.
 * @param {() => void} props.onRemove
 * @param {(tmdbId: number, kind: string) => void} [props.onOpenTitle]
 */
export function MediaItemDetail({
  item, row, signedIn = false, detailsPending = false, links = [], saving = null, failed = false, readOnly = false,
  onStatus, onProgress, onRating, onNote, onRemove, onOpenTitle,
}) {
  // The note being written, or null while the dialog is shut. A failed save keeps it.
  const [noteDraft, setNoteDraft] = useState(/** @type {string|null} */ (null));
  const [noteFailed, setNoteFailed] = useState(false);
  const openNote = (text) => { setNoteFailed(false); setNoteDraft(text); };
  const saveNote = (text) => onNote(text).then((ok) => { if (ok) setNoteDraft(null); else setNoteFailed(true); });
  const { kindLabel, year, credits, facts, genres } = itemFacts(item);
  const busy = Boolean(saving);
  const ten = ratingToTen(row?.rating);
  const tracked = row && row.status !== 'planned';
  const note = itemNoteState(row, { readOnly });

  return (
    <article className="media-item" translate="no">
      {/* Reached from Search, Home, For You or Library, so it goes back to wherever the reader came from. */}
      <BackLink to={LIBRARY_PATH} label={COMMON.back} history className="media-item-back" />
      <div className="media-item-head">
        <div className="media-item-poster">
          <div className="media-card-img">
            {item.cover_url
              ? <img src={item.cover_url} alt="" />
              : <div className="media-card-img-placeholder" aria-hidden="true">{item.title.charAt(0).toUpperCase()}</div>}
          </div>
        </div>
        <div className="media-item-info">
          {kindLabel && <Tag label={kindLabel} />}
          <h1 className="media-item-title">{item.title}</h1>
          <p className="media-item-meta">{[year, ...credits].filter(Boolean).join(' · ')}</p>
          {facts.length > 0 && <p className="media-item-meta">{facts.join(' · ')}</p>}

          {signedIn ? (
            <section className="media-item-track" aria-busy={busy}>
              {readOnly && (
                <>
                  {row && <p className="media-item-meta">{statusLabel(item.kind, row.status)}</p>}
                  <ReadOnlyLine className="media-item-meta" text={FREE_PLAN.readOnly[typeGroupFor(item.kind)] ?? FREE_PLAN.readOnly.any} />
                </>
              )}
              {!readOnly && <h2 className="media-item-label" id="media-item-status">{row ? MEDIA_ITEM.statusHeading : MEDIA_ITEM.saveHeading}</h2>}
              {!readOnly && <div className="media-item-statuses" role="radiogroup" aria-labelledby="media-item-status">
                {MEDIA_STATUSES.map(status => (
                  <Chip
                    key={status}
                    size="sm"
                    role="radio"
                    label={statusLabel(item.kind, status)}
                    selected={row?.status === status}
                    disabled={busy}
                    onClick={() => { if (row?.status !== status) onStatus(status); }}
                  />
                ))}
              </div>}
              {!readOnly && tracked && row.id && (
                <>
                  <Progress key={`${row.id}:${row.progress_value}`} item={item} row={row} disabled={busy} onSave={onProgress} />
                  <h2 className="media-item-label">{MEDIA_ITEM.ratingHeading}</h2>
                  <Stars value={ten} disabled={busy} onPick={picked => onRating(ratingFromTen(nextRating(ten, picked)))} />
                </>
              )}
              {note.show && onNote && (
                // The same box as the title page's private note.
                <div className="media-item-note">
                  <WritingBox
                    title={PRIVATE_NOTES.label}
                    audience={PRIVATE_NOTES.privacy}
                    text={note.note}
                    empty={PRIVATE_NOTES.placeholder}
                    action={note.canEdit ? (note.note ? PRIVATE_NOTES.edit : PRIVATE_NOTES.add) : ''}
                    onAction={() => openNote(note.note)}
                    disabled={busy}
                    isPrivate
                  />
                  {note.addsToLibrary && <p className="media-item-meta media-item-note-hint">{MEDIA_ITEM.noteAddsToLibrary(statusLabel(item.kind, 'planned'))}</p>}
                </div>
              )}
              {failed && noteDraft == null && <p className="media-item-error" role="alert">{MEDIA_ITEM.saveFailed}</p>}
              {row?.id && (
                <button type="button" className="btn btn-secondary btn-sm media-item-remove" disabled={busy} onClick={onRemove}>
                  {saving === 'remove' ? MEDIA_ITEM.removing : MEDIA_ITEM.remove}
                </button>
              )}
            </section>
          ) : (
            <p className="media-item-meta">{MEDIA_ITEM.signedOut}</p>
          )}
        </div>
      </div>

      <section className="media-item-section">
        <h2 className="media-item-heading">{MEDIA_ITEM.aboutHeading}</h2>
        {item.description
          ? <p className="media-item-description">{item.description}</p>
          : <p className="media-item-meta">{detailsPending ? MEDIA_ITEM.detailsPending : MEDIA_ITEM.noDescription}</p>}
        {genres.length > 0 && (
          <div className="media-item-genres">
            {genres.map(genre => <Tag key={genre} label={genre} tone="genre" />)}
          </div>
        )}
      </section>

      {noteDraft != null && note.canEdit && onNote && (
        <NoteDialog
          value={noteDraft}
          saved={note.note}
          onChange={setNoteDraft}
          saving={saving === 'note'}
          error={noteFailed ? MEDIA_ITEM.saveFailed : ''}
          // An emptied note clears it, as Delete does.
          onSave={() => saveNote(noteDraft.trim() ? noteDraft : null)}
          onDelete={() => saveNote(null)}
          onClose={() => setNoteDraft(null)}
        />
      )}

      {/* Keyed by the item, so "See all" is shut again on the next page. */}
      {links.length > 0 && <AlsoAs key={item.id} item={item} links={links} onOpenTitle={onOpenTitle} />}
    </article>
  );
}

/* The same story in its other formats. A long list (a much-filmed book) shows
   its first few links, then "See all" (alsoAsShown in core). */
function AlsoAs({ item, links, onOpenTitle }) {
  const [all, setAll] = useState(false);
  return (
    <section className="media-item-section">
      <div className="media-item-heading-row">
        <h2 className="media-item-heading">{MEDIA_ITEM.alsoAsHeading}</h2>
        {alsoAsFolds(links) && (
          <button type="button" className="media-item-more" onClick={() => setAll(v => !v)} aria-expanded={all}>
            {all ? MEDIA_ITEM.alsoAsShowLess : MEDIA_ITEM.alsoAsSeeAll}
          </button>
        )}
      </div>
      <ul className="media-item-links">
        {alsoAsShown(links, all).map(link => {
          // A book, audiobook or game opens its own page here; a movie or show opens the title.
          const inCatalog = alsoAsInCatalog(link);
          const body = <><span className="media-item-link-title">{link.title}</span><span className="media-item-meta">{alsoAsLabel(link)}</span></>;
          return (
            <li key={`${link.kind}:${link.id ?? link.tmdbId}`}>
              {inCatalog
                ? <Link className="media-item-link" to={mediaItemPath(link.id)} onClick={() => reportAlsoAsOpen(item.kind, link)}>{body}</Link>
                : <button type="button" className="media-item-link" onClick={() => { reportAlsoAsOpen(item.kind, link); onOpenTitle?.(link.tmdbId, link.kind); }}>{body}</button>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export default function MediaItemPage() {
  const { itemId } = useParams();
  const { user, profile, openPanel } = useApp();
  const page = useMediaItem(itemId, { signedIn: Boolean(user) });
  const { access } = useFreePlan({ userId: user?.id, isPremium: profile ? isPremiumProfile(profile) : null });

  if (!page.active) return null;
  if (page.loading) return <LoadingSpinner />;
  if (page.error) {
    return (
      <EmptyState
        role="alert"
        title={MEDIA_ITEM.loadFailedTitle}
        action={<button type="button" className="btn-secondary btn-sm" onClick={page.reload}>{MEDIA_ITEM.retry}</button>}
      />
    );
  }
  if (!page.item) {
    return (
      <EmptyState
        title={MEDIA_ITEM.notFoundTitle}
        body={MEDIA_ITEM.notFoundBody}
        action={<Link className="btn-secondary btn-sm" to={LIBRARY_PATH}>{MEDIA_ITEM.back}</Link>}
      />
    );
  }
  return (
    <MediaItemDetail
      item={page.item}
      row={page.row}
      signedIn={Boolean(user)}
      detailsPending={page.detailsPending}
      links={page.links}
      saving={page.saving}
      failed={page.failed}
      readOnly={!canTrack(access, page.item.kind)}
      onStatus={page.setStatus}
      onProgress={page.setProgress}
      onRating={page.setRating}
      onNote={page.setNote}
      onRemove={page.remove}
      onOpenTitle={openPanel}
    />
  );
}
