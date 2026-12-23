import { useEffect } from 'react';
import { appIconAfterPlanChange } from '@plot/core/themes.js';
import { useAppData } from '../contexts/AppDataContext';
import { applyAppIcon, currentAppIcon } from '../lib/appIcons';

/**
 * The 14 days are over without Premium (@plot/core/freeType.js
 * premiumExtrasStatus 'ended'): an alternate app icon goes back to the
 * standard one, by the shared rule (@plot/core/themes.js
 * appIconAfterPlanChange). Never on 'unknown' or 'off', which can mean the
 * plan has not been read.
 */
export default function AppIconEntitlement() {
  const { userId, premiumStatus } = useAppData();
  useEffect(() => {
    if (!userId || premiumStatus !== 'ended') return;
    void (async () => {
      const icon = appIconAfterPlanChange(await currentAppIcon(), premiumStatus);
      if (icon === null) await applyAppIcon(null);
    })().catch(() => {});
  }, [userId, premiumStatus]);
  return null;
}
