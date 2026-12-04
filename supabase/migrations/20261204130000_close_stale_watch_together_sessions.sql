-- Close Watch Together sessions that were left "live".
--
-- Watch Together was removed from both apps in December 2026 (the pivot cut
-- list), so nothing can end a session any more. One session has sat "live"
-- since 27 Oct 2026 with no votes (bug B9 on the pivot card). The tables stay;
-- this only marks leftover rows as ended, the same two-column write
-- end_watch_together_session() made.
--
-- Data only: no schema, function or policy changes. Safe to run twice, and a
-- no-op where there is nothing live (Staging). The 12 hour guard matches the
-- age at which the old read path already stopped treating a session as live.
update public.watch_together_sessions
   set status = 'ended', ended_at = now()
 where status = 'live'
   and created_at < now() - interval '12 hours';
