-- Allow 'goodreads' and 'storygraph' as import_jobs sources (pivot stage D):
-- a person uploads their library export as a file job (kind 'file'), and the
-- import-worker matches each book and saves it to media_library in the
-- background, the way it already runs watch-history exports.
--
-- Additive only: the check is re-created with every existing value plus the
-- two new ones, so no current row can fail it. The enqueue RPCs need no
-- change: enqueue_file_import_job (20261111090000) refuses only the
-- connection sources, and the table check is what limits the rest.
--
-- Nothing can queue one yet in practice: the apps offer no books import
-- while MEDIA_CATALOG_ENABLED is off, and the worker refuses a books job
-- outright until the CATALOG_SEARCH_ENABLED secret is "true".
--
-- import_jobs is small; lock_timeout makes this fail fast rather than queue
-- behind a long transaction. If it fails it rolls back and changes nothing.

set lock_timeout = '5s';

alter table public.import_jobs
  drop constraint import_jobs_source_check;

alter table public.import_jobs
  add constraint import_jobs_source_check check (source in (
    'letterboxd','netflix','prime','disney','max','apple','imdb','trakt-export','tvtime','trakt','plex','simkl','tmdb',
    'goodreads','storygraph'
  ));
