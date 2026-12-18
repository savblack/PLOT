// Native permission and token registration are mobile-only. The preference and
// Premium gate are shared/server-side in @plot/core and Postgres.
import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { supabase } from './supabase';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
let currentToken: string | null = null;

function allowed(settings: Notifications.NotificationPermissionsStatus) {
  return settings.granted || settings.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL;
}

type Registration = 'ok' | 'denied' | 'unavailable' | 'in_use';

// A quiet refresh (askPermission false) never runs twice at once, and after a failure
// waits a minute before trying again. Without this a failing register_push_token call
// was retried in a tight loop in the simulator (about 50 a second), which on a real
// phone would be a loop against the database. A tap that asks (true) always runs.
let refreshing: Promise<Registration> | null = null;
let retryAfter = 0;
const RETRY_AFTER_FAILURE_MS = 60_000;

export function registerPushToken(askPermission: boolean): Promise<Registration> {
  if (askPermission) return registerPushTokenNow(true);
  if (refreshing) return refreshing;
  if (Date.now() < retryAfter) return Promise.resolve('unavailable');
  refreshing = registerPushTokenNow(false)
    .catch(error => { retryAfter = Date.now() + RETRY_AFTER_FAILURE_MS; throw error; })
    .finally(() => { refreshing = null; });
  return refreshing;
}

async function registerPushTokenNow(askPermission: boolean): Promise<Registration> {
  if (!projectId || (Platform.OS !== 'ios' && Platform.OS !== 'android')) return 'unavailable';
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('title-alerts', {
      name: 'Title alerts', importance: Notifications.AndroidImportance.DEFAULT,
    });
  }
  let permission = await Notifications.getPermissionsAsync();
  if (!allowed(permission) && askPermission) permission = await Notifications.requestPermissionsAsync();
  if (!allowed(permission)) return 'denied';
  const token = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
  const { error } = await supabase.rpc('register_push_token', { p_token: token, p_platform: Platform.OS });
  // The token is still bound to another account that never signed out on
  // this device. register_push_token refuses to move it (a token is not a
  // secret, so a move on request would let anyone redirect a device's alerts);
  // that account's sign-out, or a token rotation, frees it.
  if (error?.message?.includes('push_token_in_use')) return 'in_use';
  if (error) throw error;
  currentToken = token;
  return 'ok';
}

export function listenForTokenChanges() {
  return Notifications.addPushTokenListener(async () => {
    // A token can rotate while the app is open. The current session is checked
    // by register_push_token; there is no service credential in the app.
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) return;
    await registerPushToken(false).catch(() => {});
  });
}

export async function unregisterPushToken(userId: string) {
  // Call before signOut while the RLS session still exists.
  if (!currentToken && projectId && allowed(await Notifications.getPermissionsAsync())) {
    currentToken = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
  }
  if (!currentToken) return;
  const { error } = await supabase.from('push_tokens').delete().eq('user_id', userId).eq('token', currentToken);
  if (error) throw error;
  currentToken = null;
}
