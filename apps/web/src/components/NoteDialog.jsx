// Writing a private note in a dialog: the title page's note on a movie or show
// (usePrivateNoteEditor, its own table) and the note on a book's or game's
// page (the library row's note, useMediaItem's setNote). Render only: the
// caller holds the draft, so a failed save keeps it. The iPhone app draws the
// same fields in its ComposeSheet.
import { useId } from 'react';
import { PRIVATE_NOTE_LIMIT, noteLength } from '@plot/core/privateNotes.js';
import { PRIVATE_NOTES as COPY } from '@plot/core/copy/privateNotes.js';
import { COMMON } from '@plot/core/copy/common.js';
import ResponsiveDialog from './ResponsiveDialog.jsx';
import './NoteDialog.css';

/**
 * @param {{
 *   value: string,
 *   saved: string,
 *   onChange: (text: string) => void,
 *   saving?: boolean,
 *   error?: string,
 *   conflict?: boolean,
 *   onReload?: () => void,
 *   onSave: () => void,
 *   onDelete?: () => void,
 *   onClose: () => void,
 * }} props  `saved` is the note as stored ('' when there is none). `conflict`
 *   means the note changed elsewhere: Save waits until the latest is loaded.
 */
export default function NoteDialog({ value, saved, onChange, saving = false, error = '', conflict = false, onReload, onSave, onDelete, onClose }) {
  const id = useId();
  const length = noteLength(value);
  const tooLong = length > PRIVATE_NOTE_LIMIT;
  const unchanged = value.trim() === saved.trim();
  return (
    <ResponsiveDialog
      title={COPY.label}
      onClose={onClose}
      footer={(
        <>
          {saved && onDelete && (
            <button type="button" className="btn btn-sm note-dialog-delete" onClick={onDelete} disabled={saving || conflict}>{COMMON.delete}</button>
          )}
          <button type="button" className="btn btn-secondary btn-sm" onClick={onClose} disabled={saving}>{COMMON.cancel}</button>
          {conflict ? (
            <button type="button" className="btn btn-secondary btn-sm" onClick={onReload}>{COPY.reload}</button>
          ) : (
            <button type="button" className="btn btn-primary btn-sm" onClick={onSave} disabled={saving || tooLong || unchanged}>
              {saving ? COMMON.saving : COPY.save}
            </button>
          )}
        </>
      )}
    >
      {/* PostHog never records the note: the words are the account's most private content. */}
      <div className="note-dialog-body ph-no-capture ph-mask" data-private="true">
        <textarea
          id={id}
          className="note-dialog-field"
          value={value}
          placeholder={COPY.placeholder}
          aria-label={COPY.label}
          aria-describedby={`${id}-help`}
          aria-invalid={tooLong || undefined}
          disabled={saving}
          autoFocus
          onChange={(e) => onChange(e.target.value)}
        />
        <p id={`${id}-help`} className="note-dialog-help">
          <span>{COPY.privacy}</span>
          <span className={tooLong ? 'is-over' : ''}>{length}/{PRIVATE_NOTE_LIMIT}</span>
        </p>
        {(error || tooLong) && <p className="note-dialog-error" role="alert">{error || COPY.tooLong}</p>}
      </div>
    </ResponsiveDialog>
  );
}
