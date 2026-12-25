// Trakt's and Simkl's Sync now, on the real Settings › Connections › Your
// sources (?view=settings) and the real import page (?view=import), with a
// Trakt and a Simkl account already connected. No live accounts: an in-memory
// Supabase holds the connections, and the spec answers the sync functions
// itself. The app's notice toast is mounted too, so a sentence shown twice
// (inline and as a toast) is visible here.
import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { configure } from '@plot/core/config.js';
import { createInMemorySupabase } from '@plot/core/tests/support/inMemorySupabase.js';
import { AppContext } from '../../../src/hooks/useApp.js';
import SettingsSources from '../../../src/components/SettingsSources.jsx';
import ImportView from '../../../src/components/ImportView.jsx';
import ConfirmModal from '../../../src/components/ConfirmModal.jsx';
import NoticeToast from '../../../src/components/NoticeToast.jsx';
import '../../../src/index.css';
// The app shell's styles (buttons), so screenshots match the live page.
import '../../../src/styles/app.css';

const params = new URLSearchParams(window.location.search);
const view = params.get('view') || 'settings';
const source = params.get('source') || 'trakt';
if (params.get('theme')) document.documentElement.dataset.theme = params.get('theme');

const tables = {
  media_integrations: [{ id: 'trakt', user_id: 'owner', provider: 'trakt', status: 'active', display_name: 'moviefan', last_sync_at: '2026-12-20T12:00:00', last_error: null, created_at: '2026-10-01T00:00:00Z' },
    { id: 'simkl', user_id: 'owner', provider: 'simkl', status: 'active', display_name: 'moviefan', last_sync_at: '2026-12-21T12:00:00', last_error: null, created_at: '2026-10-01T00:00:00Z' }],
  tracking_connections: [], tracking_jobs: [], tracking_review_items: [],
  import_jobs: [],
};
const session = { access_token: 'test-session-not-a-real-token', user: { id: 'owner' } };
const client = createInMemorySupabase({ tables, session });
client.rpc = async () => ({ data: {}, error: null });
const failures = [];
window.__actionFailures = failures;
configure({ supabaseUrl: 'https://placeholder.supabase.co', supabaseClient: client, simklClientId: 'smoke-test-not-a-real-id', onActionFailed: (props) => failures.push(props) });

export function Fixture() {
  const [confirm, setConfirm] = useState(null);
  if (view === 'import') {
    return (
      <MemoryRouter initialEntries={[`/import?source=${source}`]}>
        <AppContext.Provider value={{ user: { id: 'owner' } }}><ImportView /></AppContext.Provider>
        <NoticeToast />
      </MemoryRouter>
    );
  }
  return (
    <MemoryRouter initialEntries={['/settings?section=connections']}>
      <SettingsSources userId="owner" premium={{ isPremium: false }} showConfirm={setConfirm} />
      {confirm && <ConfirmModal {...confirm} onClose={() => setConfirm(null)} />}
      <NoticeToast />
    </MemoryRouter>
  );
}
createRoot(document.getElementById('root')).render(<Fixture />);
