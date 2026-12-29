import { useState } from 'react';
import { useRouter, type Href } from 'expo-router';
import { usePeopleFollows } from '@plot/core/usePeopleFollows.js';
import { emit, PERSON_FOLLOWED_EVENT } from '@plot/core/events.js';
import { PERSON_ALERTS_ENABLED } from '@plot/core/features.js';
import { useAppData } from '../../contexts/AppDataContext';
import { PREMIUM_SETTINGS_PATH } from '../../lib/premium';
import UpgradeSheet from '../UpgradeSheet';

export interface FollowTarget {
  id: number;
  name: string;
  profile_path?: string | null;
  known_for_department?: string | null;
}

/**
 * While following people is hidden (PERSON_ALERTS_ENABLED in features.js) this
 * reads nothing and reports signedIn false, which is what every surface checks
 * before drawing a Follow control, so none is drawn. Same rule as web's hook.
 */
export function useFollowPerson() {
  const router = useRouter();
  const { userId, premiumExtras } = useAppData();
  const people = usePeopleFollows(PERSON_ALERTS_ENABLED ? userId : null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  // Following is a Premium extra: members and the 14 days (core premiumExtrasOn).
  // Until that is known (null), let the server decide.
  const knownFree = premiumExtras === false;

  const toggle = async (person: FollowTarget) => {
    if (!PERSON_ALERTS_ENABLED || !person?.id || busyId) return;
    setFailed(false);
    if (people.isFollowing(person.id)) {
      setBusyId(person.id);
      const ok = await people.unfollow(person.id);
      setBusyId(null);
      if (!ok) setFailed(true);
      return;
    }
    if (knownFree) {
      setSheetOpen(true);
      return;
    }
    setBusyId(person.id);
    const result = await people.follow(person);
    setBusyId(null);
    if (result.error === 'premium_required') {
      setSheetOpen(true);
      return;
    }
    if (!result.ok) {
      setFailed(true);
      return;
    }
    emit(PERSON_FOLLOWED_EVENT, {
      name: person.name,
      profilePath: person.profile_path ?? null,
      upcoming: result.upcoming,
    });
  };

  const sheet = (
    <UpgradeSheet
      visible={sheetOpen}
      reason="alerts"
      onClose={() => setSheetOpen(false)}
      onCompare={() => router.push(PREMIUM_SETTINGS_PATH as Href)}
    />
  );

  return {
    signedIn: PERSON_ALERTS_ENABLED && !!userId,
    isFollowing: people.isFollowing,
    busyId,
    failed,
    toggle,
    sheet,
    follows: people.follows,
    loading: people.loading,
    feedVersion: people.feedVersion,
  };
}
