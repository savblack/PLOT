// Smart lists (Figma "Web / Smart lists" and "Mobile / Smart lists"; Stage
// B). Render only: SmartListStageB.jsx owns the data, so Storybook can draw
// every state. Shown at /smart-lists while STAGE_B_ENABLED is on.
//
// One row per smart list: its name, its rules in a few words, how many
// matches are new since the last visit, and a chevron to its own page. A
// Free viewer sees a Premium card under the rows; it opens the upgrade sheet.
//
// Mobile: no Stage B Smart lists screen yet (same rules from @plot/core/smartListStageB.js).
import { SMART_LIST_STAGE_B } from '@plot/core/copy/smartListStageB.js';
import Icon from '../Icon.jsx';
import './SmartListStageB.css';

const S = SMART_LIST_STAGE_B;

/**
 * @param {{
 *   cards: Array<{ id: string, name: string, summary: string, newCount: number }>,
 *   loading: boolean,
 *   premium: boolean,
 *   onNew: (() => void) | null,
 *   newRef?: import('react').Ref<HTMLButtonElement>,
 *   onOpen: (card: { id: string, name: string }) => void,
 *   onUnlock: () => void,
 * }} props  `onNew` is null on a read-only account.
 */
export default function SmartListStageBView({ cards, loading, premium, onNew, newRef, onOpen, onUnlock }) {
  return (
    <div className="sl-page">
      <div className="sl-head">
        <h1 className="sl-heading">{S.title}</h1>
        {onNew && (
          <button type="button" className="sl-tool" onClick={onNew} ref={newRef}>
            <Icon name="plus" size={16} /><span>{S.newSmartList}</span>
          </button>
        )}
      </div>
      <p className="sl-intro">{S.intro}</p>

      {loading ? (
        <ul className="sl-rows" role="status" aria-label={S.loading}>
          {Array.from({ length: 3 }, (_, i) => <li key={i} className="sl-row sl-row--skeleton"><span className="sl-skeleton" /></li>)}
        </ul>
      ) : cards.length === 0 ? (
        <div className="sl-empty" role="status">
          <p className="sl-empty-title">{S.empty.title}</p>
          <p className="sl-empty-body">{S.empty.body}</p>
        </div>
      ) : (
        <ul className="sl-rows">
          {cards.map(card => (
            <li key={card.id}>
              <button type="button" className="sl-row" onClick={() => onOpen(card)} aria-label={S.openList(card.name)}>
                <span className="sl-row-text">
                  <span className="sl-row-title">{card.name}</span>
                  <span className="sl-row-meta">{card.summary}</span>
                </span>
                {card.newCount > 0 && <span className="sl-new">{S.newCount(card.newCount)}</span>}
                <Icon name="chevronRight" size={20} className="sl-chevron" />
              </button>
            </li>
          ))}
        </ul>
      )}

      {!loading && !premium && (
        <section className="sl-premium" aria-labelledby="sl-premium">
          <div className="sl-premium-text">
            <h2 id="sl-premium" className="sl-premium-title">{S.premium.title}</h2>
            <p className="sl-premium-body">{S.premium.body}</p>
          </div>
          <button type="button" className="sl-premium-pill" onClick={onUnlock} aria-label={S.premium.open}>
            <span>{S.premium.pill}</span>
            <Icon name="spark" size={11} filled className="sl-spark" />
          </button>
        </section>
      )}
    </div>
  );
}
