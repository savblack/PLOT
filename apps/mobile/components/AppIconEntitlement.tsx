import { useEffect } from 'react';
import { useAppData } from '../contexts/AppDataContext';
import { resetAppIconWithoutPremium } from '../lib/appIcons';

/**
 * A signed-in account without Premium's extras goes back to the default icon:
 * a Free account, a previous account's Premium icon, or the first 14 days
 * ending without Premium (@plot/core/freeType.js premiumExtrasOn; null while
 * loading changes nothing).
 */
export default function AppIconEntitlement() {
  const { userId, premiumExtras } = useAppData();
  useEffect(() => {
    if (userId && premiumExtras === false) {
      void resetAppIconWithoutPremium().catch(() => {});
    }
  }, [userId, premiumExtras]);
  return null;
}
