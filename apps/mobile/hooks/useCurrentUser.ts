import { useState, useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { supabase } from '../lib/supabase';
import { readPremiumEntitlement, withEntitlement } from '@plot/core/billing.js';
import { setUserTimezone } from '@plot/core/date.js';
import { clearPremiumTrialPrompt } from '@plot/core/premiumTrialPrompt.js';

interface Profile {
  id: string;
  username?: string;
  display_name?: string | null;
  avatar_url?: string | null;
  is_public?: boolean;
  region?: string;
  timezone?: string;
  streaming_providers?: Array<{ id: number; name: string; logo_path?: string | null }>;
  guide_channels?: Array<{ id: number; name: string; logo_path?: string | null }>;
  calendar_token?: string | null;
  is_premium?: boolean;
  show_parental_guide?: boolean;
}

const FOREGROUND_RECHECK_MS = 60_000;

/**
 * @param initialUser The signed-in user the root layout already holds when it
 *   mounts the provider. With it the account is known on the very first
 *   render, so every data hook below can draw from the copy of the library
 *   kept on the phone (core deviceSnapshot.js) instead of starting empty and
 *   learning who is signed in a moment later. The session read below still
 *   runs and stays the authority.
 */
export function useCurrentUser(initialUser: { id: string } | null = null) {
  const [userId,  setUserId]  = useState<string | null>(initialUser?.id ?? null);
  const [user,    setUser]    = useState<any>(initialUser);
  const [profile, setProfile] = useState<Profile | null>(null);
  const profileOwnerRef = useRef<string | null>(initialUser?.id ?? null);
  // Entitlement reads in the order they were sent, so a slow early answer
  // cannot overwrite a later one (back from checkout, two go out together).
  const entitlementRead = useRef(0);
  const entitlementAt = useRef(0);

  const loadProfile = async (uid: string, isMounted: () => boolean) => {
    // Premium is the entitlement (is_premium() in the database, which reads
    // the subscription's dates), never the row's own is_premium badge: that
    // can still say true after a cancellation. Web does the same in App.jsx.
    // A read that failed (offline) leaves the row's own answer in place.
    const read = ++entitlementRead.current;
    entitlementAt.current = Date.now();
    const [{ data }, entitled] = await Promise.all([
      supabase
        .from('profiles')
        .select('*')
        .eq('id', uid)
        .maybeSingle(),
      readPremiumEntitlement(),
    ]);
    if (!isMounted() || profileOwnerRef.current !== uid || !data) return;
    // Overtaken by a later read: keep what that one settled, on the fresh row.
    const latest = read === entitlementRead.current;
    setProfile(current => withEntitlement(data as Profile, latest ? entitled : current?.is_premium ?? null));
    // Every date helper in @plot/core/date.js reads this. Applied on the
    // initial load and on every refreshProfile() so a timezone change made
    // anywhere takes effect app-wide. Null falls back to the device timezone.
    setUserTimezone(data.timezone || null);
  };

  useEffect(() => {
    let mounted = true;
    const applySession = (session: any) => {
      if (!mounted) return;
      if (profileOwnerRef.current && profileOwnerRef.current !== (session?.user?.id ?? null)) clearPremiumTrialPrompt();
      if (session?.user) {
        profileOwnerRef.current = session.user.id;
        setUserId(session.user.id);
        setUser(session.user);
        setProfile(null);
        loadProfile(session.user.id, () => mounted);
      } else {
        profileOwnerRef.current = null;
        setUserId(null);
        setUser(null);
        setProfile(null);
      }
    };
    supabase.auth.getSession().then(({ data: { session } }) => applySession(session));
    // Track login/logout too — the hook now lives in the root AppDataProvider,
    // which mounts once and never remounts across auth transitions.
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => applySession(session));
    return () => { mounted = false; subscription.unsubscribe(); };
  }, []);

  // A subscription can end while the app sits in the background. Ask again
  // when it comes forward: one small read, at most once a minute (Control
  // Centre and system dialogs also count as coming forward).
  useEffect(() => {
    if (!userId) return undefined;
    let live = true;
    const subscription = AppState.addEventListener('change', async state => {
      if (state !== 'active' || Date.now() - entitlementAt.current < FOREGROUND_RECHECK_MS) return;
      const read = ++entitlementRead.current;
      entitlementAt.current = Date.now();
      const entitled = await readPremiumEntitlement();
      if (live && profileOwnerRef.current === userId && read === entitlementRead.current) {
        setProfile(current => withEntitlement(current, entitled));
      }
    });
    return () => { live = false; subscription.remove(); };
  }, [userId]);

  const refreshProfile = () => {
    if (userId) loadProfile(userId, () => profileOwnerRef.current === userId);
  };

  return { userId, user, profile, refreshProfile };
}
