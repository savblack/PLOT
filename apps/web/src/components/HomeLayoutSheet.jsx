// Customize Home: the sheet behind the Customize button on Home.
//   Shelves  the movable shelves: reorder, hide, reset
// Rules and persistence are in @plot/core (homeLayout.js, useHomeLayout.js);
// this file only renders. Drag uses the browser's native drag and drop, and
// every row also has buttons for keyboard and touch.
//
// Stage B Home draws neither pinned shelves nor the density and card style
// choices, so the sheet offers only what the page shows.
import { DISCOVER_VIEW } from '@plot/core/copy/discoverView.js';
import ResponsiveDialog from './ResponsiveDialog.jsx';
import { useStableClose } from '../hooks/useDialogClose.js';
import ReorderRows from './ReorderRows.jsx';
import './HomeLayoutSheet.css';

const C = DISCOVER_VIEW.customize;

/**
 * @param {{
 *   sections: { id: string, label: string }[],
 *   layout: import('@plot/core/homeLayout.js').HomeLayout,
 *   isDefault: boolean,
 *   error: any,
 *   onMove: (id: string, toIndex: number) => void,
 *   onNudge: (id: string, delta: -1 | 1) => void,
 *   onToggle: (id: string) => void,
 *   onReset: () => void,
 *   onClose: () => void,
 * }} props
 */
export default function HomeLayoutSheet({ sections, layout, isDefault, error, onMove, onNudge, onToggle, onReset, onClose }) {
  const close = useStableClose(onClose);
  return (
    <ResponsiveDialog title={C.title} onClose={close} tall surfaceClassName="home-layout-sheet">
      <div className="home-layout-sheet-body">
        <p className="home-layout-sheet-intro"><span className="home-layout-intro-drag">{C.body}</span><span className="home-layout-intro-arrows">{C.bodyArrows}</span></p>
        {error && <p className="home-layout-sheet-error" role="alert">{C.saveError}</p>}
        <h3 className="home-layout-heading">{C.shelvesTitle}</h3>
        <ReorderRows
          rows={sections.map(s => ({ id: s.id, label: s.label, hidden: layout.hidden.includes(s.id) }))}
          onMove={onMove}
          onNudge={onNudge}
          onToggle={onToggle}
          labels={{ moveUp: C.moveUp, moveDown: C.moveDown, drag: C.dragHandle, hiddenTag: C.hiddenTag, show: C.show, hide: C.hide }}
        />
        <button type="button" className="btn btn-secondary home-layout-reset" onClick={onReset} disabled={isDefault}>{C.reset}</button>
      </div>
    </ResponsiveDialog>
  );
}
