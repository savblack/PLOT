// The per-source sheet (phones) or dialog (desktop) that starts a background
// import: export steps and the drop zone for a file source, what gets read
// and the connect button for an account, then the "got it" state. State comes
// from hooks/useImportStart.js; onboarding and Settings both render this.
import PlotLoader from '@plot/ui/PlotLoader.jsx';
import { findImportSource } from '@plot/core/onboardingSetup.js';
import { importListChoiceOptions } from '@plot/core/importJobs.js';
import { ONBOARDING_FLOW } from '../copy/onboardingFlow.js';
import { IMPORT_JOBS } from '../copy/importJobs.js';
import { COMMON } from '../copy/common.js';
import ResponsiveDialog from './ResponsiveDialog.jsx';
import ImportSourceIcon from './ImportSourceIcon.jsx';
import './DialogActions.css';
import './ImportSourcePicker.css';

const S = ONBOARDING_FLOW.importSources;
const I = IMPORT_JOBS.onboarding;

export function CheckIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12l5 5 9-10" /></svg>
  );
}

function UploadIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 16V4M7 9l5-5 5 5" /><path d="M4 17v2a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-2" /></svg>
  );
}

function LockIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>
  );
}

function ReadsList({ id }) {
  const reads = S.reads[id] || [];
  const not = S.readsNot[id];
  return (
    <ul className="isp-reads">
      {reads.map(line => <li key={line}><CheckIcon /><span>{line}</span></li>)}
      {not && <li className="is-not"><span className="isp-reads-dash" aria-hidden="true">–</span><span>{not}</span></li>}
    </ul>
  );
}

/** A file that cannot say what it is (an IMDb list, or a renamed Letterboxd
 * watched/watchlist file): asked before upload. */
function ListChoice({ start }) {
  const { question, options } = importListChoiceOptions(start.source);
  return (
    <div className="isp-plex">
      <div className="isp-lbl" id="isp-list-choice">{question}</div>
      <div className="isp-radios" role="radiogroup" aria-labelledby="isp-list-choice">
        {options.map(option => {
          const on = start.listChoice === option.id;
          return (
            <button type="button" role="radio" aria-checked={on} key={option.id} className={`isp-radio${on ? ' is-on' : ''}`} onClick={() => start.chooseList(option.id)}>
              <i aria-hidden="true" /><span className="isp-radio-copy"><span>{option.label}</span><small>{option.note}</small></span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Server then profile, as radio lists. Shared with the Settings source detail. */
export function PlexPicker({ plex, quiet = false }) {
  return (
    <div className="isp-plex">
      {plex.servers.length > 0 && (
        <>
          <div className="isp-lbl">{I.plexServer}</div>
          <div className="isp-radios" role="radiogroup" aria-label={I.plexServer}>
            {plex.servers.map(server => {
              const on = plex.serverId === server.clientIdentifier;
              return (
                <button type="button" role="radio" aria-checked={on} key={server.clientIdentifier} className={`isp-radio${on ? ' is-on' : ''}`} disabled={plex.busy} onClick={() => plex.choose(server.clientIdentifier)}>
                  <i aria-hidden="true" /><span>{server.name}</span>{server.owned != null && <em>{server.owned ? I.plexOwned : I.plexShared}</em>}
                </button>
              );
            })}
          </div>
        </>
      )}
      {plex.profiles.length > 0 && (
        <>
          <div className="isp-lbl">{I.plexProfile}</div>
          <div className="isp-radios" role="radiogroup" aria-label={I.plexProfile}>
            {plex.profiles.map(profile => {
              const on = plex.selection?.profileName === profile.name;
              return (
                <button type="button" role="radio" aria-checked={on} key={profile.accountID} className={`isp-radio${on ? ' is-on' : ''}`} disabled={plex.busy} onClick={() => plex.choose(plex.serverId, profile.accountID)}>
                  <i aria-hidden="true" /><span>{profile.name}</span>
                </button>
              );
            })}
          </div>
        </>
      )}
      {plex.selected && plex.selection && <p className="isp-import-body">{I.plexSelected(plex.selection.name, plex.selection.profileName)}</p>}
      {!plex.selected && !plex.busy && plex.servers.length === 0 && <p className="isp-import-body">{I.plexServerLater}</p>}
      {plex.busy && <div className="isp-import-wait">{!quiet && <PlotLoader size="sm" />}<span>{COMMON.loading}</span></div>}
      {plex.error && <p className="isp-error" role="alert">{plex.error}</p>}
    </div>
  );
}

/**
 * @param {{
 *   start: ReturnType<typeof import('../hooks/useImportStart.js').useImportStart>,
 *   onContinue: () => void, continueLabel?: string, onAddAnother?: () => void,
 *   quiet?: boolean,
 * }} props
 * `quiet` drops the spinners and keeps their words (onboarding shows no loader
 * before its last step). Settings keeps them.
 *
 * Every step ends the way the app's other dialogs do (DialogActions): the main
 * button bottom right at the compact size, a quieter second choice to its left.
 */
export default function ImportSourceDialog({ start, onContinue, continueLabel = I.continue, onAddAnother, quiet = false }) {
  const src = findImportSource(start.source);
  if (!src || start.phase === 'pick') return null;
  const name = src.name;
  const { phase, plex, pendingFiles } = start;
  const title = (
    <span className="isp-dialog-title"><ImportSourceIcon id={src.id} name={name} size={28} /><span>{name}</span></span>
  );

  let body;
  if (phase === 'queued') {
    body = (
      <div className="isp-import isp-import--done" role="status">
        <div className="isp-import-check"><CheckIcon /></div>
        <p className="isp-import-title">{start.queuedBehind ? I.queuedBehind(name, start.queuedBehind) : I.queued(name)}</p>
        <p className="isp-import-body">{I.queuedBody}</p>
        <div className="dialog-actions isp-actions">
          {onAddAnother && <button type="button" className="btn btn-text btn-sm" onClick={onAddAnother}>{I.addAnother}</button>}
          <button type="button" className="btn btn-primary btn-sm" onClick={onContinue}>{continueLabel}</button>
        </div>
      </div>
    );
  } else if (src.lane === 'upload') {
    const ready = pendingFiles?.length > 0;
    body = (
      <div className="isp-import">
        <p className="isp-import-body isp-import-body--lead">{src.hint}.{src.noRatings && S.noRatings[src.id] ? ` ${S.noRatings[src.id]}` : ''}</p>
        {start.error && <p className="isp-error" role="alert">{start.error}</p>}
        {ready && phase !== 'uploading' ? (
          <div className="isp-drop is-ready" role="status">
            <CheckIcon />
            <span className="isp-drop-title">{S.fileReady(pendingFiles.map(f => f.name).join(', '), start.pendingRows)}</span>
            <button type="button" className="btn btn-text btn-sm" onClick={() => start.attachFiles([])}>{S.changeFile}</button>
          </div>
        ) : (
          <label className={`isp-drop${phase === 'uploading' ? ' is-busy' : ''}`}
            onDragOver={e => { e.preventDefault(); }}
            onDrop={e => { e.preventDefault(); if (phase === 'file' && e.dataTransfer?.files?.length) start.attachFiles(e.dataTransfer.files); }}>
            <input type="file" accept={src.accept} multiple disabled={phase === 'uploading'}
              onChange={e => { if (e.target.files?.length) start.attachFiles(e.target.files); e.target.value = ''; }} />
            {phase === 'uploading' && !quiet ? <PlotLoader size="sm" /> : <UploadIcon />}
            <span className="isp-drop-title">{phase === 'uploading' ? I.uploading : <><span className="isp-only-phone">{S.chooseTitle}</span><span className="isp-only-desktop">{S.dropTitle}</span></>}</span>
            <span className="isp-drop-hint">{S.dropFormats(src.formats)}</span>
          </label>
        )}
        {ready && start.listChoiceNeeded && phase !== 'uploading' && <ListChoice start={start} />}
        {src.steps && (
          <ol className="isp-steps">
            {src.steps.map((step, i) => <li key={step}><i>{i + 1}</i><span>{step}</span></li>)}
          </ol>
        )}
        <p className="isp-privacy"><LockIcon /><span>{src.noRatings ? S.privacyNoRatings : S.privacy}</span></p>
        <div className="dialog-actions isp-actions">
          <button type="button" className="btn btn-primary btn-sm" disabled={!ready || phase === 'uploading' || (start.listChoiceNeeded && !start.listChoice)} onClick={start.upload}>
            {phase === 'uploading' ? I.uploading : S.importRows(start.pendingRows)}
          </button>
        </div>
      </div>
    );
  } else if (phase === 'connect') {
    body = (
      <div className="isp-import">
        {start.error && <p className="isp-error" role="alert">{start.error}</p>}
        <ReadsList id={src.id} />
        <div className="dialog-actions isp-actions">
          <button type="button" className="btn btn-primary btn-sm" onClick={start.connect}>{S.continueTo(name)}</button>
        </div>
      </div>
    );
  } else if (phase === 'connecting') {
    body = (
      <div className="isp-import">
        <div className="isp-import-wait">{!quiet && <PlotLoader size="sm" />}<span>{I.connecting}</span></div>
        <div className="dialog-actions isp-actions">
          <button type="button" className="btn btn-text btn-sm" onClick={start.connect}>{S.openAgain}</button>
        </div>
      </div>
    );
  } else {
    // 'ready' | 'starting'
    body = (
      <div className="isp-import">
        {start.error && <p className="isp-error" role="alert">{start.error}</p>}
        <p className="isp-import-status"><span className="isp-st isp-st--ok"><i>✓</i>{S.tileConnected}</span>{start.connectedAs ? I.connectedAs(start.connectedAs) : null}</p>
        {plex && <PlexPicker plex={plex} quiet={quiet} />}
        <div className="dialog-actions isp-actions">
          <button type="button" className="btn btn-primary btn-sm" disabled={phase === 'starting' || (plex && !plex.selected)} onClick={start.startJob}>
            {phase === 'starting' ? I.starting : plex ? I.startPlexImport : I.startImport}
          </button>
        </div>
      </div>
    );
  }

  return (
    <ResponsiveDialog title={title} label={name} onClose={start.busy ? () => {} : start.close} size="compact" contentClassName="isp-dialog-content">
      {body}
    </ResponsiveDialog>
  );
}
