import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('Plex and Trakt expose Free history-only actions; Plex sync stays Premium, Trakt sync is free', () => {
  const plex = read('../../../../supabase/functions/media-sync/index.ts');
  const trakt = read('../../../../supabase/functions/trakt-sync/index.ts');

  for (const source of [plex, trakt]) {
    assert.match(source, /action === 'import-history'/);
    assert.doesNotMatch(source, /action === 'import-history'[^\n]+premium/);
  }
  assert.match(plex, /action === 'sync'[\s\S]+premium_required/);
  // Trakt's manual sync is free, like Simkl's Sync now (owner decision,
  // 24 Dec 2026). packages/core/tests/unit/traktSyncFree.test.js guards it.

  assert.match(plex, /handleImportHistory[\s\S]+fetchPlexWatched[\s\S]+insertMissingHistory/);
  assert.doesNotMatch(plex.match(/async function handleImportHistory[\s\S]+?\n}\n/)?.[0] || '', /fetchPlexWatchlist|processOutbox/);

  assert.match(trakt, /handleImportHistory[\s\S]+fetchTraktHistory[\s\S]+insertMissingHistory/);
  assert.doesNotMatch(trakt.match(/async function handleImportHistory[\s\S]+?\n}\n/)?.[0] || '', /fetchTraktWatchlist|processOutbox/);
});

test('a Trakt account import reports import_completed once, from the screen', () => {
  const webHook = read('../../src/hooks/useTraktSync.js');
  const mobileHook = read('../../../mobile/hooks/useTraktSync.ts');
  const webImport = read('../../src/components/ImportView.jsx');
  const mobileImport = read('../../../mobile/components/ImportHistoryModal.tsx');

  for (const hook of [webHook, mobileHook]) {
    assert.doesNotMatch(hook, /IMPORT_COMPLETED/);
  }
  assert.match(webImport, /report\('completed', \{ source, count: result\.importedCount \|\| 0 \}\)/);
  assert.match(mobileImport, /report\('completed', \{ source: platform, count: result\.importedCount \|\| 0 \}\)/);
});

test('both import surfaces offer Plex and Trakt, and sync UI is Premium-gated', () => {
  const webImport = read('../../src/components/ImportView.jsx');
  const mobileImport = read('../../../mobile/components/ImportHistoryModal.tsx');
  const webPlex = read('../../src/hooks/useMediaSync.js');
  const mobilePlex = read('../../../mobile/hooks/useMediaSync.ts');
  // Web Settings: the Simkl row is a source (components/SettingsSources.jsx);
  // connecting and removing go through hooks/useImportStart.js, and a manual
  // import enqueues a job the worker runs through simkl-sync.
  const webSettings = read('../../src/components/SettingsSources.jsx') + read('../../src/hooks/useImportStart.js');
  // Mobile Settings mirrors it: the rows are components/SettingsSources.tsx,
  // on hooks/useImportStart.ts for connecting and removing.
  const mobileSettings = read('../../../mobile/app/(app)/settings.tsx') + read('../../../mobile/components/SettingsSources.tsx') + read('../../../mobile/hooks/useImportStart.ts');

  for (const source of [webImport, mobileImport]) {
    assert.match(source, /id: 'plex'/);
    assert.match(source, /id: 'trakt'/);
    assert.match(source, /importHistory/);
  }
  // Web: one-off imports are free for everyone; the automatic toggle is the
  // one Premium thing and opens the upgrade sheet for a Free viewer (the
  // parent, SettingsView, owns the sheet).
  assert.match(webSettings, /premium\.isPremium/);
  assert.match(webSettings, /onPremiumGate/);
  assert.match(read('../../src/components/SettingsView.jsx'), /setPremiumGate\('autoImport'\)/);
  // Plex sends its approval tab back to the import that started it, never to
  // plain Settings: on a phone that tab is the one left in front, and a
  // connected account that lands on Settings never imports.
  assert.match(webSettings, /startPlexAuth\(returnPath\('plex'\)\)/);
  assert.match(webImport, /startPlexAuth\(`\/import\?source=plex/);
  assert.match(webPlex, /forwardUrl: `\$\{window\.location\.origin\}\$\{path\}`/);
  // The returning tab picks up an approval the first tab has not, and the
  // /import page loads the server list itself once Plex is connected.
  assert.match(webPlex, /resumePlexAuth/);
  assert.match(webSettings, /initial === 'plex' \? plex\.resumePlexAuth/);
  assert.match(webImport, /usePlexSource\(user\?\.id, \{ autoPick: true \}\)/);
  assert.match(webSettings, /buildTraktAuthorizeUrl/);
  // Mobile: the same shape. No Premium gate on connecting; the automatic
  // toggle sends Free to the Premium section.
  assert.match(mobileSettings, /isPremium=\{!!profile\?\.is_premium\}/);
  assert.match(mobileSettings, /automaticNeedsPremium/);
  assert.doesNotMatch(mobileSettings, /openPremiumSyncGate|SHOW_MEDIA_SYNC_INTEGRATIONS/);
  assert.match(mobileSettings, /startPlexAuth\(\)/);
  assert.match(mobileSettings, /trakt\.connect\(\)/);
  for (const source of [webPlex, mobilePlex]) {
    assert.match(source, /pollPlexAuthorization/);
  }
});

test('both import surfaces offer Letterboxd and IMDb and resolve IMDb title ids', () => {
  const webImport = read('../../src/components/ImportView.jsx');
  const mobileImport = read('../../../mobile/components/ImportHistoryModal.tsx');

  for (const source of [webImport, mobileImport]) {
    assert.match(source, /id: 'letterboxd'/);
    assert.match(source, /id: 'imdb'/);
    assert.match(source, /findExternal/);
  }
});

test('Simkl brings watches in on both apps and sends nothing back', () => {
  const edge = read('../../../../supabase/functions/simkl-sync/index.ts');
  const webImport = read('../../src/components/ImportView.jsx');
  const mobileImport = read('../../../mobile/components/ImportHistoryModal.tsx');
  // Web Settings: the Simkl row is a source (components/SettingsSources.jsx);
  // connecting and removing go through hooks/useImportStart.js, and a manual
  // import enqueues a job the worker runs through simkl-sync.
  const webSettings = read('../../src/components/SettingsSources.jsx') + read('../../src/hooks/useImportStart.js');
  const mobileSettings = read('../../../mobile/app/(app)/settings.tsx') + read('../../../mobile/components/SettingsSources.tsx') + read('../../../mobile/hooks/useImportStart.ts');
  const mobileHook = read('../../../mobile/hooks/useSimklSync.ts');

  assert.match(edge, /pullFromSimkl/);
  // Plot follows Simkl (26 Dec 2026): no history is sent to Simkl.
  assert.doesNotMatch(edge, /pushToSimkl|\/sync\/history/);
  // Automatic sync is Premium, refused by the function itself.
  // The refusal has to come before the sync, in the same block.
  assert.match(edge, /if \(action === 'auto-sync'\) \{\s*const \{ data: premium \} = await admin\.rpc\('is_premium', \{ p_user: user\.id \}\)\s*if \(!premium\) return json\(\{ error: 'premium_required' \}, 403\)\s*return await handleAutoSync\(admin, user\.id\)\s*\}/);
  // No other path reaches it.
  assert.equal(edge.match(/handleAutoSync\(/g).length, 2);
  // A connection Simkl refuses is marked for reconnecting, not retried forever.
  assert.match(edge, /error instanceof SimklAuthError[\s\S]*status: 'error'/);
  assert.match(edge, /simkl_last_activity/);
  assert.match(edge, /date_from=/);
  assert.match(edge, /oauth2\/authorize/);
  assert.match(edge, /oauth2\/token/);
  assert.match(edge, /code_challenge_method: 'S256'/);
  assert.match(edge, /grant_type: 'refresh_token'/);
  // Plot only reads from Simkl, so it asks for read-only access and never for more.
  assert.match(edge, /scope: 'media:read'/);
  assert.doesNotMatch(edge, /media:write/);
  // Anime is a bucket of its own; a first or full read asks for it too.
  assert.match(edge, /simklRequest\('\/sync\/all-items\/anime', token\)/);
  assert.match(edge, /parseSimklHistory\(movies, shows, anime\)/);
  assert.match(edge, /parseSimklWatchlist\(movies, shows, anime\)/);
  // The repair never looks at anime: the old import did not read that bucket,
  // so an anime row cannot be one of its mistakes.
  assert.match(edge, /removeMisimportedHistory\(admin, integration, parseSimklNeverWatched\(movies, shows\), parsed\)/);
  assert.doesNotMatch(edge, /parseSimklNeverWatched\(movies, shows, anime\)/);
  // History rows are only ever removed by the repair, and only on a full read.
  assert.equal(edge.match(/\.delete\(/g).length, 1);
  assert.match(edge, /if \(full\) \{\s*try \{\s*removedCount = await removeMisimportedHistory\(/);
  // The connection's own age decides whether the old import could have run for
  // this account at all, and the delete repeats the rating and date tests.
  assert.match(edge, /\.delete\(\{ count: 'exact' \}\)\.eq\('user_id', userId\)\.in\('id', [^)]*\)\)\s*\.is\('rating', null\)\.lt\('created_at', SIMKL_STATUS_FIX_AT\)/);
  assert.match(edge, /wanted\.has\(`\$\{row\.media_type\}:\$\{row\.tmdb_id\}`\) && simklHistoryRowWasMisimported\(row, integration\.created_at\)/);
  // Only the import-worker can ask for a full re-read.
  assert.match(edge, /handleSync\(admin, user\.id, !!acting && body\.full === true\)/);
  // A watchlist failure is reported and does not fail the sync; rows are add-only.
  assert.match(edge, /catch \(error\) \{\s*reportError\('simkl-sync', '\[simkl-sync\] watchlist step failed', error\)/);
  assert.match(read('../../../../supabase/functions/import-worker/index.ts'), /job\.source === 'simkl' \? \{ full: true \} : \{\}/);
  // Plan-to-watch titles go to the list the apps show, never the unread import list.
  // Only the full import the person asked for puts a removed title back.
  assert.match(edge, /watchlist = await addToMyList\(admin, integration\.user_id, \[\.\.\.parseSimklWatchlist\(movies, shows, anime\), \.\.\.planned\.titles\], \{ source: 'simkl', again: full \}\)/);
  // A planned season with no id is placed by asking Simkl for its series, never by a title search.
  assert.match(edge, /const planned = await plannedSeries\(parseSimklUnmatchedPlanned\(movies, shows, anime\)\.slice\(0, PLANNED_CAP\), simklSeries\(token\)\)/);
  assert.match(edge, /\/sync\/all-items\?date_from=/);
  // A connection from before anime was read gets the whole anime bucket once,
  // on an ordinary sync, even when Simkl says nothing changed. If the watchlist
  // cannot finish, the stamp is cleared so the next sync reads everything.
  assert.match(edge, /const animeCatchUp = !full && !!integration\.simkl_last_activity && simklAnimeCatchUpDue\(integration\.last_sync_at\)/);
  assert.match(edge, /const unchanged = !full && !animeCatchUp && /);
  assert.match(edge, /anime = animeCatchUp \? await simklRequest\('\/sync\/all-items\/anime', token\) \?\? \{\} : changes/);
  assert.match(edge, /\} else if \(\(full \|\| animeCatchUp\) && integration\.simkl_last_activity\) \{/);
  // Only the full import carries the titles it could not place, and the
  // import-worker keeps them for "Finish matching" without writing history.
  assert.match(edge, /\.\.\.\(full \? \{\s*unmatched: unmatched\.slice\(0, UNMATCHED_CAP\),\s*unmatchedPlanned: plannedRest,\s*\} : \{ unplacedCount \}\)/);
  // An ordinary sync says how many are really missing; a failure there is reported, not thrown.
  assert.match(edge, /if \(!full\) \{\s*try \{\s*unplacedCount = await countStillUnplaced\(admin, integration\.user_id, unmatched, \{ parent: simklSeries\(token\) \}\)\s*\} catch \(error\) \{\s*reportError\('simkl-sync', '\[simkl-sync\] unplaced count failed', error\)/);
  const worker = read('../../../../supabase/functions/import-worker/index.ts');
  assert.match(worker, /review = await keepUnmatchedForReview\(admin, job, body\.unmatched, body\.unmatchedPlanned\)/);
  // Planned titles: only an exact outside-id match goes on the watchlist, through the add-only path.
  assert.match(worker, /const \{ titles, placed \} = await exactTitles\(plannedEntries\);/);
  assert.match(worker, /if \(titles\.length\) await addToMyList\(admin, job\.user_id, titles, \{ source: 'simkl', again: true \}\)/);
  assert.match(worker, /catch \(error\) \{\s*reportError\('import-worker', '\[import-worker\] simkl review list failed', error\)/);
  assert.match(worker, /review_count: review\.count/);
  // Simkl sends no poster. Every sync, changed or not, fills in history rows
  // that lack one, and a failure there never fails the sync.
  assert.equal(edge.match(/await fillPosters\(admin, integration\.user_id\)/g)?.length, 2);
  assert.match(edge, /async function fillPosters[^}]*try \{\s*await fillMissingHistoryFacts\(admin, userId\)\s*\} catch \(error\) \{\s*reportError\('simkl-sync', '\[simkl-sync\] history poster step failed', error\)/);
  assert.doesNotMatch(edge, /setInterval|cron/);
  for (const source of [webImport, mobileImport]) {
    assert.match(source, /id: 'simkl'/);
    assert.match(source, /simklClientId/);
    assert.match(source, /Sync now/);
  }
  for (const source of [webSettings, mobileSettings]) assert.match(source, /useSimklSync/);
  assert.match(webSettings, /startConnectionImport/);
  assert.match(webSettings, /simkl\.disconnect/);
  // Mobile: Simkl is a source row too; connect opens the system browser and
  // a manual import enqueues the same job.
  assert.match(mobileSettings, /simkl\.connect\(\)/);
  assert.match(mobileSettings, /simkl\.disconnect\(\)/);
  assert.match(mobileSettings, /startConnectionImport/);
  assert.match(mobileHook, /sync: importHistory/);
  assert.match(mobileHook, /disconnect/);
});

test('the iPhone import screen asks what an unnamed IMDb or Letterboxd list file is', () => {
  const modal = read('../../../mobile/components/ImportHistoryModal.tsx');
  assert.match(modal, /importListChoiceNeeded\(platform, head, files\[0\]\.name\)/);
  assert.match(modal, /importListChoiceOptions\(platform\)/);
  assert.match(modal, /importFileNameForListChoice\(options\[picked\]\.id, platform\)/);
});

test('every account sync saves watchlist titles to the list the apps show, and never over a saved title', () => {
  const shared = read('../../../../supabase/functions/_shared/myList.ts');
  // The apps read the list named "Watchlist" (DEFAULT_LIST_NAME in core).
  assert.match(read('../../../../packages/core/userMedia.js'), /DEFAULT_LIST_NAME = 'Watchlist'/);
  // Reads accept the new name too, while the row is renamed in steps; the two lists must agree.
  assert.match(read('../../../../packages/core/userMedia.js'), /WATCHLIST_NAMES = \['Watchlist', 'My List'\];/);
  assert.match(shared, /WATCHLIST_NAMES = \['Watchlist', 'My List'\]/);
  assert.match(shared, /\.in\('name', WATCHLIST_NAMES\)/);
  assert.match(shared, /name: WATCHLIST_NAMES\[0\], is_public: false/);
  // Add only: a title the person saved by hand keeps its row as it is.
  assert.match(shared, /onConflict: 'list_id,tmdb_id', ignoreDuplicates: true/);
  assert.equal(shared.match(/\.upsert\(/g).length, 2);
  assert.doesNotMatch(shared, /\.update\(|\.delete\(/);
  // The memory of what each source has brought in is read first and written
  // last, and is the table finish_tracking_page uses.
  assert.match(shared, /from\('tracking_import_items'\)\.select\('source_key'\)[\s\S]*from\('list_items'\)\s*\.upsert\([\s\S]*from\('tracking_import_items'\)\s*\.upsert\([^\n]*onConflict: 'user_id,source_key', ignoreDuplicates: true/);
  for (const name of ['simkl-sync', 'trakt-sync', 'media-sync']) {
    const edge = read(`../../../../supabase/functions/${name}/index.ts`);
    assert.match(edge, /addToMyList\(/, name);
    // Trakt and Plex send the whole watchlist every time and never say "again",
    // so a title removed in Plot is not put back.
    if (name !== 'simkl-sync') assert.doesNotMatch(edge, /again:/, name);
    // "__watchlist__" was a list no screen reads; nothing writes list rows itself now.
    assert.doesNotMatch(edge, /__watchlist__/, name);
    assert.doesNotMatch(edge, /from\('list_items'\)|from\('lists'\)/, name);
  }
});
