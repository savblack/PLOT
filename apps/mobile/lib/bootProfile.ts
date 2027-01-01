// What the last profile read said about a finished account, kept on this
// phone so that account opens without waiting for the read again.
//
// The root layout (app/_layout.tsx) cannot show any screen until it knows
// whether the person has finished setup, and that answer is a round trip to
// the database. "Finished" never becomes untrue, so once a read has said it,
// the next open starts from it and re-reads in the background. Web does the
// same with the profile it caches (apps/web/src/utils/sessionCache.js), on
// the same rule: core's cachedProfileSkipsOnboardingGate.
//
// Only a finished account is ever written. Anything else (not finished, no
// row, a failed read) removes the entry, so its absence means "wait for the
// read", exactly as before. Signing out removes it too. The region and the
// timezone ride along because the first screen reads both before any request.
import { cachedProfileSkipsOnboardingGate } from '@plot/core/onboardingGate.js';
import { readStorage, removeStorage, writeStorage } from './storage';

const KEY = 'plot_boot_profile';

export type CachedBootProfile = { userId: string; region: string | null; timezone: string | null };

export async function readBootProfile(): Promise<CachedBootProfile | null> {
  try {
    const parsed = JSON.parse((await readStorage(KEY)) ?? 'null');
    if (typeof parsed?.userId !== 'string' || !parsed.userId) return null;
    return {
      userId: parsed.userId,
      region: typeof parsed.region === 'string' ? parsed.region : null,
      timezone: typeof parsed.timezone === 'string' ? parsed.timezone : null,
    };
  } catch {
    return null;
  }
}

/** Remember a finished account; forget anything else. Returns what is now kept. */
export function rememberBootProfile(
  userId: string,
  profile: { onboarding_complete?: boolean | null; region?: string | null; timezone?: string | null } | null,
): CachedBootProfile | null {
  if (!cachedProfileSkipsOnboardingGate(profile)) {
    void removeStorage(KEY);
    return null;
  }
  const kept = { userId, region: profile?.region ?? null, timezone: profile?.timezone ?? null };
  void writeStorage(KEY, JSON.stringify(kept));
  return kept;
}

export function forgetBootProfile(): void {
  void removeStorage(KEY);
}
