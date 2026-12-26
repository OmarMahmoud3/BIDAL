import { Easing } from 'react-native-reanimated';

/**
 * Calm, natural easing curves for BIDAL.
 * Avoids exaggerated bounce or elastic curves to preserve a clean, commercial feel.
 */
export const MOTION_EASINGS = {
  /** Standard smooth deceleration curve for general transitions */
  standard: Easing.bezier(0.2, 0, 0, 1),
  /** Fast start, gentle landing for entrances */
  decelerate: Easing.bezier(0, 0, 0.2, 1),
  /** Swift departure for exits */
  accelerate: Easing.bezier(0.4, 0, 1, 1),
  /** Crisp cubic ease-out for micro-interactions (buttons, heart toggle) */
  subtleOut: Easing.out(Easing.cubic),
} as const;
