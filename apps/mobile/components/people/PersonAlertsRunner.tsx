import { usePersonAlertsRunner } from '@plot/core/usePersonAlerts.js';
import { isPremiumProfile } from '@plot/core/premium.js';
import { useAppData } from '../../contexts/AppDataContext';
import { readStorage, writeStorage } from '../../lib/storage';

// Where person alerts and what was last seen are kept on this phone.
const STORAGE = { read: (key: string) => readStorage(key), write: (key: string, value: string) => writeStorage(key, value) };

/**
 * Person alerts: once a day when the app opens, Premium only, worked out on
 * the phone (@plot/core/usePersonAlerts.js). Draws nothing; the alerts show in
 * Notifications through useNotifications. Same rule as web's App.jsx.
 */
export function PersonAlertsRunner() {
  const { userId, profile } = useAppData();
  usePersonAlertsRunner({ userId, premium: profile ? isPremiumProfile(profile) : null, storage: STORAGE });
  return null;
}
