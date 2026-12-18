// Delete account: the delete behind DeleteAccountStageBView.jsx. It is the
// call the live Settings page makes (SettingsView.jsx, handleDeleteAccount),
// with the same arguments: deleteAccountAndSignOut from @plot/core, the
// delete-account function's address, the phrase as typed, and on success the
// same account_deleted event and the same trip to the front page.
import { supabase } from '@plot/core/supabase.js';
import { edgeFunctionUrl } from '@plot/core/functions.js';
import { deleteAccountAndSignOut } from '../../utils/deleteAccount.js';
import { track, EVENTS } from '../../lib/analytics.js';
import DeleteAccountStageBView from './DeleteAccountStageBView.jsx';

/** @param {{ onClose: () => void }} props */
export default function DeleteAccountStageB({ onClose }) {
  const confirm = async (typedPhrase) => {
    const result = await deleteAccountAndSignOut({
      supabase,
      fetchImpl: fetch,
      deleteAccountUrl: edgeFunctionUrl('delete-account'),
      confirmationPhrase: typedPhrase,
      onDeleted: async () => {
        track(EVENTS.ACCOUNT_DELETED, {});
        window.location.href = '/';
      },
    });
    return result.ok ? { ok: true } : { ok: false, error: result.error };
  };
  return <DeleteAccountStageBView onConfirm={confirm} onClose={onClose} />;
}
