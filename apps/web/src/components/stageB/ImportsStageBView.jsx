// Import your history (Figma "Web / Imports" and "Mobile / Imports", rows are
// "ImportSourceRow"; Stage B). Render only: ImportsStageB.jsx owns the jobs
// and starts the imports, so Storybook can draw every state with made-up rows.
//
// One row per app. Every import is one-time: a row never says connected, live
// or syncing. What a row says and offers is decided in
// @plot/core/importsStageB.js.
//
// Mobile: not built yet (the iPhone import screen is still the live one).
import { SETTINGS_STAGE_B } from '@plot/core/copy/settingsStageB.js';
import Icon from '../Icon.jsx';
import Spinner from '../Spinner.jsx';
import ReadOnlyLine from '../ReadOnlyLine.jsx';
import './ImportsStageB.css';

const I = SETTINGS_STAGE_B.imports;

// The app's first letter on a tile, as in the frames. The page passes real
// logos through `icon`.
const letterIcon = (row) => <span className="im-letter" aria-hidden="true">{row.name.charAt(0)}</span>;

function Row({ row, icon, locked, onImport, onFinish }) {
  let end = null;
  if (row.state === 'importing' || row.state === 'queued') {
    end = <Spinner size="md" label={I.importing(row.name)} className="im-spinner" />;
  } else if (row.state === 'done') {
    end = <span className="im-tag">{I.imported}</span>;
  } else if (!locked && row.action === 'finish') {
    end = <button type="button" className="btn btn-secondary btn-sm" onClick={() => onFinish(row)} aria-label={I.finishMatchingFor(row.name)}>{I.finishMatching}</button>;
  } else if (!locked && row.action === 'retry') {
    end = <button type="button" className="btn btn-secondary btn-sm" onClick={() => onImport(row.id)} aria-label={I.tryAgainFor(row.name)}>{I.tryAgain}</button>;
  } else if (!locked && row.action === 'import') {
    end = <button type="button" className="btn btn-secondary btn-sm" onClick={() => onImport(row.id)} aria-label={I.importFrom(row.name)}>{I.importAction}</button>;
  }
  return (
    <li className={`im-row im-row--${row.state}`}>
      <span className="im-logo">{icon(row)}</span>
      <span className="im-text">
        <span className="im-name">{row.name}</span>
        <span className={`im-line${row.state === 'failed' ? ' im-line--failed' : ''}`}>{row.line}</span>
      </span>
      {end}
    </li>
  );
}

/**
 * @param {{
 *   rows: import('@plot/core/importsStageB.js').ImportRow[],
 *   onImport: (sourceId: string) => void,
 *   onFinish: (row: import('@plot/core/importsStageB.js').ImportRow) => void,
 *   notice?: string | null,
 *   locked?: string | null,
 *   icon?: (row: import('@plot/core/importsStageB.js').ImportRow) => import('react').ReactNode,
 * }} props  notice: "Import finished. 1,204 titles added", shown for a moment.
 *   locked: the sentence for an account that cannot import right now (movies
 *   and TV are read-only on its free plan); the rows then offer nothing.
 *   reminder: the "Finish your Letterboxd import" card (they opened Letterboxd
 *   or left the file step without uploading): { title, sub, cta, dismiss, onFinish, onDismiss }.
 */
export default function ImportsStageBView({ rows, onImport, onFinish, notice = null, locked = null, reminder = null, icon = letterIcon }) {
  return (
    <section className="im-page" aria-labelledby="im-title">
      <h2 id="im-title" className="im-title">{I.title}</h2>
      <p className="im-intro">{I.intro}</p>
      {locked && <ReadOnlyLine className="im-locked" text={locked} />}
      {reminder && (
        <div className="im-reminder">
          <span className="im-text">
            <span className="im-name">{reminder.title}</span>
            <span className="im-line">{reminder.sub}</span>
          </span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={reminder.onFinish}>{reminder.cta}</button>
          <button type="button" className="btn btn-text btn-sm" onClick={reminder.onDismiss}>{reminder.dismiss}</button>
        </div>
      )}
      <ul className="im-rows" aria-label={I.sourcesLabel}>
        {rows.map(row => <Row key={row.id} row={row} icon={icon} locked={!!locked} onImport={onImport} onFinish={onFinish} />)}
      </ul>
      {/* Always in the page, so a screen reader hears the note when it arrives. */}
      <div className={`im-toast${notice ? ' is-on' : ''}`} role="status">
        {notice && <><Icon name="check" size={18} className="im-toast-check" /><span>{notice}</span></>}
      </div>
    </section>
  );
}
