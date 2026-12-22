/**
 * Whether this phone may show a way to Premium (a price, See Premium, the
 * paywall's purchase button): the same storefront rule usePremiumCheckout
 * applies (@plot/core/purchaseLinkOut.js, US only, fails closed), without its
 * billing reads. For deciding whether to draw a Premium entry at all on a
 * screen that is always mounted; the paywall itself still runs
 * usePremiumCheckout. False until the storefront answers, and when `active`
 * is false.
 */
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { canLinkOutToPurchase } from '@plot/core/purchaseLinkOut.js';
import { BROWSER_CHECKOUT_ENABLED } from './launchFeatures';
import { getStorefrontCountry } from '../modules/plot-storefront';

export function useLinkOutAllowed(active: boolean): boolean {
  const [storefront, setStorefront] = useState<string | null>(null);
  useEffect(() => {
    if (!active || !BROWSER_CHECKOUT_ENABLED) return undefined;
    let on = true;
    void getStorefrontCountry().then(country => { if (on) setStorefront(country); });
    return () => { on = false; };
  }, [active]);
  return active && BROWSER_CHECKOUT_ENABLED && canLinkOutToPurchase({ platform: Platform.OS, storefront });
}
