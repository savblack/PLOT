// A hint on Home (appHints.js picks which one): a title, a line, one compact
// action and an X to put it away. Render only; HomeStageB.jsx decides which
// hint shows and what its action does, so Storybook can draw each one.
//
// Mobile: the iPhone Home card system renders the same core hints.
import { APP_HINTS } from '@plot/core/copy/appHints.js';
import Icon from '../Icon.jsx';
import './AppHintCard.css';

/**
 * @param {{
 *   hint: import('@plot/core/appHints.js').AppHint,
 *   busy?: boolean,
 *   onAction: () => void,
 *   onDismiss: () => void,
 * }} props
 */
export default function AppHintCardView({ hint, busy = false, onAction, onDismiss }) {
  const copy = APP_HINTS.hints[hint.id];
  const body = typeof copy.body === 'function' ? copy.body(hint.subject?.title ?? '') : copy.body;
  const titleId = `ah-title-${hint.id}`;
  return (
    <section className={`ah-card ${hint.id === 'make-plot-yours' ? 'ah-card--pink' : 'ah-card--sage'}`} aria-labelledby={titleId} data-hint={hint.id}>
      <div className="ah-text">
        <h2 id={titleId} className="ah-title">{copy.title}</h2>
        <p className="ah-body">{body}</p>
      </div>
      <div className="ah-actions">
        <button type="button" className="ah-btn" onClick={onAction} disabled={busy}>{copy.action}</button>
        <button type="button" className="ah-x" onClick={onDismiss} aria-label={APP_HINTS.dismiss(copy.title)}>
          <Icon name="close" size={16} />
        </button>
      </div>
    </section>
  );
}
