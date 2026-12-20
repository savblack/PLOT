// Delete account (Figma "ConfirmModal", Phrase kind, in "Web / Settings /
// Delete account" and "Mobile / Settings / Delete account"; Stage B). Render
// only: DeleteAccountStageB.jsx owns the delete itself, so Storybook can draw
// every state without one.
//
// The button stays locked until the phrase is typed (deletePhraseMatches, the
// live confirmation's rule). Delete is the danger red, never the accent.
//
// Mobile: ConfirmPhraseModal in apps/mobile (same phrase and copy).
import { useId, useRef, useState } from 'react';
import { SETTINGS_STAGE_B } from '@plot/core/copy/settingsStageB.js';
import { deletePhraseMatches } from '@plot/core/settingsStageB.js';
import SettingsStageBDialog from './SettingsStageBDialog.jsx';
import './DeleteAccountStageB.css';

const D = SETTINGS_STAGE_B.deleteAccount;

/**
 * @param {{
 *   onConfirm: (typedPhrase: string) => Promise<{ ok: boolean, error?: string | null }>,
 *   onClose: () => void,
 * }} props  onConfirm gets the phrase exactly as typed (the server checks it
 *   again). `ok: false` keeps the pop-up open and shows `error`.
 */
export default function DeleteAccountStageBView({ onConfirm, onClose }) {
  const titleId = useId();
  const messageId = useId();
  const fieldId = useId();
  const [typed, setTyped] = useState('');
  const [working, setWorking] = useState(false);
  const [error, setError] = useState(/** @type {string | null} */ (null));
  // A second press cannot start a second delete before the first render lands.
  const sent = useRef(false);
  const matches = deletePhraseMatches(typed, D.phrase);

  const submit = async (event) => {
    event.preventDefault();
    if (sent.current || !matches) return;
    sent.current = true;
    setWorking(true);
    setError(null);
    try {
      const result = await onConfirm(typed);
      if (result?.ok) { onClose(); return; }
      setError(result?.error || D.failed);
    } catch (err) {
      console.error('[delete account] failed:', err);
      setError(D.failed);
    }
    sent.current = false;
    setWorking(false);
  };

  return (
    <SettingsStageBDialog variant="modal" labelledBy={titleId} describedBy={messageId} onClose={onClose} busy={working} className="da-modal">
      <form className="da-form" onSubmit={submit} noValidate>
        <h2 id={titleId} className="da-title">{D.title}</h2>
        <p id={messageId} className="da-message">{D.message} {D.exportFirst}</p>
        <div className="da-field">
          <label htmlFor={fieldId}>{D.typeToConfirm(D.phrase)}</label>
          <input
            id={fieldId}
            type="text"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            disabled={working}
          />
        </div>
        {error && <p className="da-error" role="alert">{error}</p>}
        <div className="da-actions">
          <button type="button" className="da-cancel" onClick={onClose} disabled={working}>{D.cancel}</button>
          <button type="submit" className="da-confirm" disabled={working || !matches}>{working ? D.working : D.confirm}</button>
        </div>
      </form>
    </SettingsStageBDialog>
  );
}
