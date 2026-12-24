// One box of words the person wrote about a title: the review or the private
// note on the title page (TitleStageBView.jsx), and the note on a book's or
// game's page (MediaItemPage.jsx). The same shape whether it holds text or
// not: a heading line, the words or a quiet line saying why there are none,
// then a compact button when it can be written. Render only.
import './WritingBox.css';

/**
 * @param {{
 *   title: string,
 *   audience?: string,
 *   text?: string,
 *   empty?: string,
 *   action?: string,
 *   onAction?: () => void,
 *   disabled?: boolean,
 *   isPrivate?: boolean,
 *   actionClassName?: string,
 * }} props  `empty` shows when `text` is blank. `action` is the button's
 *   label; no label, no button. `isPrivate` marks words only their owner can
 *   read. `actionClassName` lets a page use its own button style.
 */
export default function WritingBox({
  title, audience = '', text = '', empty = '', action = '', onAction, disabled = false, isPrivate = false,
  actionClassName = 'btn btn-secondary btn-sm',
}) {
  return (
    <section className="writing-box" aria-label={title}>
      <h2 className="writing-box-head">
        {title}
        {audience && <span className="writing-box-audience">{` · ${audience}`}</span>}
      </h2>
      {/* PostHog never records what a person wrote here. */}
      {text
        ? <p className="writing-box-text ph-no-capture ph-mask" data-private={isPrivate || undefined}>{text}</p>
        : <p className="writing-box-empty">{empty}</p>}
      {action && (
        <button type="button" className={`${actionClassName} writing-box-action`} onClick={onAction} disabled={disabled}>
          {action}
        </button>
      )}
    </section>
  );
}
