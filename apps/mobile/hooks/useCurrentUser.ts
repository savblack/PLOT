import { useState, useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { supabase } from '../lib/supabase';
import { loadPremiumEntitlement, withEntitlement } from '@plot/core/billing.js';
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

export function useCurrentUser() {
  const [userId,  setUserId]  = useState<string | null>(null);
  const [user,    setUser]    = useState<any>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const profileOwnerRef = useRef<string | null>(null);

  const loadProfile = async (uid: string, isMounted: () => boolean) => {
    // Premium is the entitlement (is_premium() in the database, which reads
    // the subscription's dates), never the row's own is_premium badge: that
    // can still say true after a cancellation. Web does the same in App.jsx.
    const [{ data }, entitled] = await Promise.all([
      supabase
        .from('profiles')
        .select('*')
        .eq('id', uid)
        .maybeSingle(),
      loadPremiumEntitlement(),
    ]);
    if (!isMounted() || profileOwnerRef.current !== uid || !data) return;
    setProfile(withEntitlement(data as Profile, entitled));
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
  // each time it comes forward; one small read, and only on that moment.
  useEffect(() => {
    if (!userId) return undefined;
    let live = true;
    const subscription = AppState.addEventListener('change', async state => {
      if (state !== 'active') return;
      const entitled = await loadPremiumEntitlement();
      if (live && profileOwnerRef.current === userId) setProfile(current => withEntitlement(current, entitled));
    });
    return () => { live = false; subscription.remove(); };
  }, [userId]);

  const refreshProfile = () => {
    if (userId) loadProfile(userId, () => profileOwnerRef.current === userId);
  };

  return { userId, user, profile, refreshProfile };
}
