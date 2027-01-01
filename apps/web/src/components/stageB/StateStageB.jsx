// The shared empty and error state (Figma "Web / States" and "Mobile /
// States"; component "EmptyState"; Stage B). Render only. There is no loading
// state here: a screen that is loading draws nothing (components/Waiting.jsx).
//
// One layout for every screen: an icon in a circle, a title, one sentence and
// one compact button. Empty is the bookmark and the primary button; an error
// is the warning triangle in the danger red and a plain button. The words are
// the caller's, apart from the error every screen shares (STATE_STAGE_B.error).
//
// Mobile: apps/mobile has EmptyState / EmptyNote / EmptyPrompt (the older layout).
import { STATE_STAGE_B } from '@plot/core/copy/stateStageB.js';
import Icon from '../Icon.jsx';
import './StateStageB.css';

/**
 * @param {{
 *   kind?: 'empty' | 'error',
 *   icon?: import('@plot/core/icons.js').IconName,
 *   title?: string,
 *   body?: string | null,
 *   action?: string | null,
 *   onAction?: (() => void) | null,
 *   fill?: boolean,
 * }} props  An error with no words of its own says the shared ones. The button
 *   shows only when there is both a label and something for it to do. `fill`
 *   centers the state in a page that has nothing else on it.
 */
export default function StateStageB({ kind = 'empty', icon, title, body, action, onAction = null, fill = false }) {
  const error = kind === 'error';
  const shared = error ? STATE_STAGE_B.error : null;
  const heading = title ?? shared?.title;
  const sentence = body === undefined ? shared?.body : body;
  const label = action === undefined ? shared?.retry : action;
  return (
    <div className={`ss-state ss-state--${kind}${fill ? ' ss-state--fill' : ''}`} role={error ? 'alert' : 'status'}>
      <div className="ss-box">
        <span className="ss-icon"><Icon name={icon ?? (error ? 'alert' : 'bookmark')} size={24} /></span>
        <h2 className="ss-title">{heading}</h2>
        {sentence && <p className="ss-body">{sentence}</p>}
        {label && onAction && (
          <button type="button" className={`ss-btn ${error ? 'ss-btn--plain' : 'ss-btn--primary'}`} onClick={onAction}>{label}</button>
        )}
      </div>
    </div>
  );
}
