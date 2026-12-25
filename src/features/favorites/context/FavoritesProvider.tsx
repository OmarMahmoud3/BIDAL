import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import { useAuth } from '@/features/auth';

import {
  addFavorite,
  fetchFavoriteIds,
  removeFavorite,
} from '../services/favoritesService';
import type { FavoritesContextValue } from '../types';

const FavoritesContext = createContext<FavoritesContextValue | null>(null);

interface FavoritesProviderProps {
  children: React.ReactNode;
}

export function FavoritesProvider({ children }: FavoritesProviderProps) {
  const { user } = useAuth();
  const userId = user?.id ?? null;

  const [favoriteIds, setFavoriteIds] = useState<Set<string>>(() => new Set());
  const [togglingIds, setTogglingIds] = useState<Set<string>>(() => new Set());
  const [isHydrating, setIsHydrating] = useState(false);

  const inFlightRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    let cancelled = false;

    const hydrate = async () => {
      if (!userId) {
        setFavoriteIds(new Set());
        return;
      }

      setIsHydrating(true);
      try {
        const res = await fetchFavoriteIds();
        if (!cancelled && res.ok && res.data) {
          setFavoriteIds(new Set(res.data));
        }
      } finally {
        if (!cancelled) {
          setIsHydrating(false);
        }
      }
    };

    void hydrate();

    return () => {
      cancelled = true;
    };
  }, [userId]);

  const refreshFavorites = useCallback(async () => {
    if (!userId) {
      setFavoriteIds(new Set());
      return;
    }
    const res = await fetchFavoriteIds();
    if (res.ok && res.data) {
      setFavoriteIds(new Set(res.data));
    }
  }, [userId]);

  const isFavorited = useCallback(
    (listingId: string) => favoriteIds.has(listingId),
    [favoriteIds]
  );

  const isToggling = useCallback(
    (listingId: string) => togglingIds.has(listingId),
    [togglingIds]
  );

  const toggleFavorite = useCallback(
    async (listingId: string) => {
      if (!userId) {
        return {
          ok: false,
          isFavorited: false,
          errorMessage: 'يرجى تسجيل الدخول لإدارة المفضلة.',
        };
      }

      if (inFlightRef.current.has(listingId)) {
        return {
          ok: true,
          isFavorited: favoriteIds.has(listingId),
        };
      }

      const wasFavorited = favoriteIds.has(listingId);
      const nextFavorited = !wasFavorited;

      inFlightRef.current.add(listingId);
      setTogglingIds((prev) => new Set(prev).add(listingId));

      // Optimistic immediate UI update
      setFavoriteIds((prev) => {
        const next = new Set(prev);
        if (nextFavorited) {
          next.add(listingId);
        } else {
          next.delete(listingId);
        }
        return next;
      });

      try {
        const res = nextFavorited
          ? await addFavorite(listingId)
          : await removeFavorite(listingId);

        if (!res.ok) {
          // Roll back optimistic state on server/network failure
          setFavoriteIds((prev) => {
            const rolled = new Set(prev);
            if (wasFavorited) {
              rolled.add(listingId);
            } else {
              rolled.delete(listingId);
            }
            return rolled;
          });

          return {
            ok: false,
            isFavorited: wasFavorited,
            errorMessage: res.errorMessage,
          };
        }

        return { ok: true, isFavorited: nextFavorited };
      } finally {
        inFlightRef.current.delete(listingId);
        setTogglingIds((prev) => {
          const next = new Set(prev);
          next.delete(listingId);
          return next;
        });
      }
    },
    [userId, favoriteIds]
  );

  const value = useMemo<FavoritesContextValue>(
    () => ({
      favoriteIds,
      isHydrating,
      isFavorited,
      isToggling,
      toggleFavorite,
      refreshFavorites,
    }),
    [
      favoriteIds,
      isHydrating,
      isFavorited,
      isToggling,
      toggleFavorite,
      refreshFavorites,
    ]
  );

  return (
    <FavoritesContext.Provider value={value}>
      {children}
    </FavoritesContext.Provider>
  );
}

export function useFavorites(): FavoritesContextValue {
  const ctx = useContext(FavoritesContext);
  if (!ctx) {
    throw new Error('useFavorites must be used within a FavoritesProvider.');
  }
  return ctx;
}
