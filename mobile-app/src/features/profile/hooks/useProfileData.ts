import { useCallback, useEffect, useState } from 'react';

import { useAuth } from '@/features/auth';

import {
  fetchCurrentUserListings,
  fetchCurrentUserProfile,
} from '../services/profileService';
import type { ProfileListingSummary, ProfileRow } from '../types';

export function useProfileData() {
  const { user, profile: authProfile, refreshProfile } = useAuth();
  const [fetchedProfile, setFetchedProfile] = useState<ProfileRow | null>(null);
  const [listings, setListings] = useState<ProfileListingSummary[]>([]);
  const [isLoading, setIsLoading] = useState(Boolean(user));
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const userId = user?.id ?? null;

  useEffect(() => {
    if (!userId) {
      return;
    }

    let cancelled = false;

    const runInitialFetch = async () => {
      const [profileRes, listingsRes] = await Promise.all([
        fetchCurrentUserProfile(),
        fetchCurrentUserListings(),
      ]);

      if (cancelled) return;

      if (profileRes.ok && profileRes.data) {
        setFetchedProfile(profileRes.data);
      }

      if (listingsRes.ok && listingsRes.data) {
        setListings(listingsRes.data);
      }

      if (!profileRes.ok && profileRes.errorMessage) {
        setErrorMessage(profileRes.errorMessage);
      } else if (!listingsRes.ok && listingsRes.errorMessage) {
        setErrorMessage(listingsRes.errorMessage);
      } else {
        setErrorMessage(null);
      }

      setIsLoading(false);
    };

    void runInitialFetch();

    return () => {
      cancelled = true;
    };
  }, [userId]);

  const loadManual = useCallback(
    async (mode: 'reload' | 'refresh') => {
      if (!userId) return;

      if (mode === 'reload') {
        setIsLoading(true);
      } else {
        setIsRefreshing(true);
      }
      setErrorMessage(null);

      try {
        const [profileRes, listingsRes] = await Promise.all([
          fetchCurrentUserProfile(),
          fetchCurrentUserListings(),
        ]);

        if (profileRes.ok && profileRes.data) {
          setFetchedProfile(profileRes.data);
        }

        if (listingsRes.ok && listingsRes.data) {
          setListings(listingsRes.data);
        }

        if (!profileRes.ok && profileRes.errorMessage) {
          setErrorMessage(profileRes.errorMessage);
        } else if (!listingsRes.ok && listingsRes.errorMessage) {
          setErrorMessage(listingsRes.errorMessage);
        }
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [userId]
  );

  const reload = useCallback(() => loadManual('reload'), [loadManual]);

  const refresh = useCallback(async () => {
    await Promise.all([refreshProfile(), loadManual('refresh')]);
  }, [refreshProfile, loadManual]);

  return {
    profile: fetchedProfile ?? authProfile,
    listings,
    isLoading: Boolean(userId) && isLoading,
    isRefreshing,
    errorMessage,
    reload,
    refresh,
  };
}
