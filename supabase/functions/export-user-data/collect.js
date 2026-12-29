// Tables that make up a user's personal data export. Mirrors the delete-account
// cleanup list, but reads rows instead of deleting them. The `omit` lists strip
// secrets (calendar feed token, encrypted Plex/Trakt OAuth material, device
// token hashes) so they never end up in a downloadable file. A step with
// `columns` reads only those columns instead of select('*').
export const EXPORT_STEPS = Object.freeze([
  { table: 'profiles', match: { type: 'eq', column: 'id' }, omit: ['calendar_token'] },
  { table: 'broadcast_preferences', match: { type: 'eq', column: 'user_id' } },
  { table: 'lists', match: { type: 'eq', column: 'user_id' } },
  { table: 'list_items', match: { type: 'eq', column: 'user_id' } },
  { table: 'private_title_notes', match: { type: 'eq', column: 'user_id' } },
  { table: 'history', match: { type: 'eq', column: 'user_id' } },
  { table: 'imported_lists', match: { type: 'eq', column: 'user_id' } },
  { table: 'imported_annotations', match: { type: 'eq', column: 'user_id' } },
  { table: 'imported_list_entries', match: { type: 'eq', column: 'user_id' } },
  { table: 'tracking_import_items', match: { type: 'eq', column: 'user_id' } },
  { table: 'tracking_connections', match: { type: 'eq', column: 'user_id' } },
  { table: 'tracking_jobs', match: { type: 'eq', column: 'user_id' }, omit: ['lease_token'] },
  { table: 'tracking_review_items', match: { type: 'eq', column: 'user_id' } },
  { table: 'episode_watch_overrides', match: { type: 'eq', column: 'user_id' } },
  { table: 'watch_events', match: { type: 'eq', column: 'user_id' } },
  { table: 'watching_progress', match: { type: 'eq', column: 'user_id' } },
  { table: 'reminders', match: { type: 'eq', column: 'user_id' } },
  { table: 'user_favourites', match: { type: 'eq', column: 'user_id' } },
  // The reading list: which news stories were saved, and when. `optional`: the
  // table arrives with 20261229200000 and this function can deploy first.
  {
    table: 'news_saves',
    match: { type: 'eq', column: 'user_id' },
    // The story's headline, link and publication are read through the row, so
    // the file says what was saved and not only a number (Savannah, 29 Dec 2026).
    // `post` is null for a story the person can no longer read.
    columns: ['post_id', 'created_at', 'post:news_posts(headline,url,source_name)'],
    order: ['post_id'],
    optional: true,
  },
  { table: 'user_top_lists', match: { type: 'eq', column: 'user_id' } },
  { table: 'user_custom_lists', match: { type: 'eq', column: 'user_id' } },
  { table: 'user_custom_list_items', match: { type: 'eq', column: 'user_id' } },
  // Books, audiobooks, games, anime and manga, and the one type a free account keeps.
  { table: 'media_library', match: { type: 'eq', column: 'user_id' } },
  // Keyed by user_id, with no id column: without its own order the export
  // sorted by a column that does not exist and failed for every account.
  { table: 'account_free_type', match: { type: 'eq', column: 'user_id' }, order: ['user_id'] },
  {
    table: 'media_integrations',
    match: { type: 'eq', column: 'user_id' },
    // The export runs under the person's own session, which can read only these
    // columns (20261221100000); select('*') would fail. Keep in step with that
    // grant. Everything else on the row is a secret and is never exported.
    columns: [
      'id', 'user_id', 'provider', 'display_name', 'status', 'last_sync_at', 'last_error',
      'created_at', 'updated_at', 'plex_account', 'selected_server', 'auth_expires_at',
      'sync_started_at', 'trakt_token_expires_at', 'trakt_redirect_uri',
      'simkl_token_expires_at', 'simkl_redirect_uri', 'simkl_last_activity',
    ],
    omit: [
      'device_token_hash',
      // Legacy resource blobs may contain provider-issued access tokens.
      'plex_servers',
      'plex_token_ciphertext',
      'plex_token_iv',
      'auth_pin_id',
      'auth_pin_code',
      'trakt_token_ciphertext',
      'trakt_token_iv',
      'trakt_refresh_ciphertext',
      'trakt_refresh_iv',
    ],
  },
  { table: 'integration_items', match: { type: 'eq', column: 'user_id' } },
  { table: 'integration_outbox', match: { type: 'eq', column: 'user_id' } },
  { table: 'follows', match: { type: 'or', columns: ['follower_id', 'following_id'] } },
  // Watch together (20260927100000 to 20260927120000). Optional so the export
  // keeps working if this function is deployed before those migrations run.
  // Composite keys (no id column), so each names its own stable sort order.
  { table: 'watch_together', match: { type: 'or', columns: ['requester_id', 'recipient_id'] }, optional: true, order: ['requester_id', 'recipient_id'] },
  { table: 'watch_together_sessions', match: { type: 'or', columns: ['host_id', 'guest_id'] }, optional: true },
  { table: 'watch_together_votes', match: { type: 'eq', column: 'user_id' }, optional: true, order: ['session_id', 'tmdb_id', 'media_type'] },
  { table: 'watch_together_links', match: { type: 'eq', column: 'user_id' }, optional: true, order: ['user_id'] },
  { table: 'user_custom_list_members', match: { type: 'eq', column: 'user_id' }, optional: true, order: ['list_id'] },
  // Premium alert opt-ins (20260928120000). Optional for the same reason.
  { table: 'person_alerts', match: { type: 'eq', column: 'user_id' }, optional: true, order: ['tmdb_person_id'] },
  { table: 'season_ready_alerts', match: { type: 'eq', column: 'user_id' }, optional: true, order: ['tmdb_id'] },
  // What was typed into the describe search (20261221180000). The person's own
  // policy returns only their rows, and none older than the 90 days they are
  // kept. Optional so the export keeps working if this deploys before the table exists.
  { table: 'search_requests', match: { type: 'eq', column: 'user_id' }, optional: true },
  // Profile photos the automatic check took down (20261229110000): when, and
  // which categories matched. Readable by its owner since 20261229120000.
  // The row id is left out: it counts every removal Plot has made, which is
  // not this person's information.
  { table: 'avatar_removals', match: { type: 'eq', column: 'user_id' }, optional: true, omit: ['id'] },
  { table: 'feedback', match: { type: 'eq', column: 'user_id' } },
]);

// PostgREST reports a table that doesn't exist yet as PGRST205 (schema cache)
// or Postgres 42P01.
function isMissingTable(error) {
  return error?.code === 'PGRST205' || error?.code === '42P01';
}

/**
 * Shared lists the user is on but didn't create: user_custom_lists and
 * user_custom_list_items are exported by owner above, so a member's copy has
 * to be looked up through their memberships.
 */
async function sharedListsFor(supabaseClient, memberships) {
  const ids = memberships.map((m) => m.list_id);
  if (!ids.length) return { lists: [], items: [] };
  const lists = await supabaseClient.from('user_custom_lists').select('*').in('id', ids);
  if (lists.error) return { error: { table: 'shared_custom_lists', error: lists.error } };
  const items = await supabaseClient.from('user_custom_list_items').select('*').in('list_id', ids);
  if (items.error) return { error: { table: 'shared_custom_list_items', error: items.error } };
  return { lists: lists.data ?? [], items: items.data ?? [] };
}

function stripColumns(row, omit) {
  if (!omit || omit.length === 0) return row;
  const clean = { ...row };
  for (const column of omit) delete clean[column];
  return clean;
}

export async function runDataExport(supabaseClient, userId) {
  const data = {};

  for (const step of EXPORT_STEPS) {
    const rows = [];
    for (let from = 0; ; from += 1000) {
      let query = supabaseClient.from(step.table).select(step.columns ? step.columns.join(',') : '*');
      query = step.match.type === 'or'
        ? query.or(step.match.columns.map((column) => `${column}.eq.${userId}`).join(','))
        : query.eq(step.match.column, userId);
      // Use each table’s stable key for deterministic pagination.
      const order = step.order ?? (step.table === 'broadcast_preferences' ? ['user_id'] : step.table === 'private_title_notes' ? ['tmdb_id', 'media_type'] : step.table === 'follows' ? ['follower_id', 'following_id'] : step.table === 'tracking_connections' ? ['integration_id'] : ['id']);
      for (const column of order) query = query.order(column, { ascending: true });
      const result = await query.range(from, from + 999);
      if (result?.error) {
        // Tables from a migration that isn't live yet export as empty.
        if (step.optional && isMissingTable(result.error)) break;
        return { table: step.table, error: result.error };
      }
      rows.push(...(result?.data ?? []).map(row => {
        const clean = stripColumns(row, step.omit);
        if (step.table === 'media_integrations' && clean.selected_server) {
          const source = clean.selected_server;
          clean.selected_server = { clientIdentifier: source.clientIdentifier, accountID: source.accountID, name: source.name, profileName: source.profileName };
        }
        return clean;
      }));
      if (!result?.data || result.data.length < 1000) break;
    }
    data[step.table] = rows;
  }

  const shared = await sharedListsFor(supabaseClient, data.user_custom_list_members ?? []);
  if (shared.error) return shared.error;
  data.shared_custom_lists = shared.lists;
  data.shared_custom_list_items = shared.items;

  return { data };
}
