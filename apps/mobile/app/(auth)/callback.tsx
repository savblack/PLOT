/**
 * Deep-link handler for Supabase auth callbacks.
 * Supabase email links and OAuth redirect to: plot://auth/callback?...
 * This screen catches that URL and lets Supabase verify the token.
 * The root _layout auth listener then redirects to /(app).
 */
import { useEffect } from 'react';
import { View } from 'react-native';
import * as Linking from 'expo-linking';
import type { EmailOtpType } from '@supabase/supabase-js';
import { consumeMagicLink } from '../../lib/magicLink';
import { useTheme } from '../../contexts/ThemeContext';
import Waiting from '../../components/Waiting';

// The email types whose links come back into the app (see
// app/(auth)/index.tsx AUTH_APP_CALLBACK). Recovery stays on the web.
const APP_EMAIL_TYPES: ReadonlyArray<EmailOtpType> = ['magiclink', 'signup', 'email', 'invite'];

export default function AuthCallback() {
  const { colors } = useTheme();

  useEffect(() => {
    // Handle the URL that launched this screen
    const handleUrl = async (url: string) => {
      // Every link goes through consumeMagicLink, which refuses one this
      // device did not ask for (see lib/magicLink.ts). It reads `token_hash`
      // (Supabase's default email templates) or the older `token` name.
      // The root layout may already have verified this link on cold start.
      // OAuth (Google) returns the session in the URL fragment. The sign-in
      // screen normally consumes it from openAuthSessionAsync's result, but a
      // redirect that reaches the app as a plain deep link lands here instead.
      // signup-bypass links (Admin API generateLink) arrive the same way.
      // detectSessionInUrl is off (lib/configureCore.ts), so parse it by hand.
      // Shared with the root layout so a link handled by both signs in, and
      // is counted, once.
      await consumeMagicLink(url, APP_EMAIL_TYPES);
    };

    // Get the URL that opened the app (cold start)
    Linking.getInitialURL().then(url => { if (url) handleUrl(url); });

    // Also listen for foreground deep links
    const sub = Linking.addEventListener('url', ({ url }) => handleUrl(url));
    return () => sub.remove();
  }, []);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <Waiting />
    </View>
  );
}
