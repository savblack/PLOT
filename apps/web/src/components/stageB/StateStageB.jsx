// The shared empty and error state, and the loading skeletons (Figma
// "Web / States" and "Mobile / States"; components "EmptyState" and
// "Skeleton"; Stage B). Render only.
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

const lines = <span className="ss-skel-lines"><span /><span /></span>;

/**
 * What a screen draws while it loads: rows (a thumbnail and two lines) or
 * shelves (a heading bar over a row of covers). Flat blocks with a slow
 * pulse, no shimmer.
 * @param {{ kind?: 'rows' | 'shelves', label: string, count?: number }} props
 *   `label` is what a screen reader hears; `count` is rows, or shelves.
 */
export function StateStageBSkeleton({ kind = 'rows', label, count }) {
  const many = count ?? (kind === 'rows' ? 6 : 2);
  return (
    <div className={`ss-skel ss-skel--${kind}`} role="status" aria-label={label}>
      {Array.from({ length: many }, (_, i) => (kind === 'rows' ? (
        <div key={i} className="ss-skel-row" aria-hidden="true"><span className="ss-skel-thumb" />{lines}</div>
      ) : (
        <div key={i} className="ss-skel-shelf" aria-hidden="true">
          <span className="ss-skel-head" />
          <div className="ss-skel-cards">
            {Array.from({ length: 8 }, (_card, j) => <div key={j} className="ss-skel-card"><span className="ss-skel-cover" />{lines}</div>)}
          </div>
        </div>
      )))}
    </div>
  );
}
