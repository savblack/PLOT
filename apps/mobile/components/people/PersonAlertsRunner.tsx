import { usePersonAlertsRunner } from '@plot/core/usePersonAlerts.js';
import { useAppData } from '../../contexts/AppDataContext';
import { readStorage, writeStorage } from '../../lib/storage';

// Where person alerts and what was last seen are kept on this phone.
const STORAGE = { read: (key: string) => readStorage(key), write: (key: string, value: string) => writeStorage(key, value) };

/**
 * Person alerts: once a day when the app opens, while Premium's extras are on
 * (members and the 14 days, core premiumExtrasOn), worked out on
 * the phone (@plot/core/usePersonAlerts.js). Draws nothing; the alerts show in
 * Notifications through useNotifications. Same rule as web's App.jsx.
 */
export function PersonAlertsRunner() {
  const { userId, premiumExtras } = useAppData();
  usePersonAlertsRunner({ userId, premium: premiumExtras, storage: STORAGE });
  return null;
}
