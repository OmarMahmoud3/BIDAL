import { FadeIn, ReduceMotion, type WithTimingConfig } from 'react-native-reanimated';

import { MOTION_DURATIONS } from './durations';
import { MOTION_EASINGS } from './easings';

/**
 * Subtle spatial & scale constants for restrained motion across BIDAL.
 */
export const MOTION_VALUES = {
  /** Button tactile press scale (~0.98) */
  buttonPressScale: 0.98,
  /** Card tactile press scale */
  cardPressScale: 0.985,
  /** Floating action button tactile press scale */
  fabPressScale: 0.96,
  /** Subtle peak scale for favorite heart feedback */
  favoritePulseScale: 1.16,
  /** Small vertical lift for first-load card appearance */
  cardTranslateY: 8,
  /** Small vertical lift for screen / empty-state entrance */
  screenTranslateY: 8,
  /** Vertical lift for modal / dialog entrance */
  modalTranslateY: 14,
  /** Initial scale for modal / dialog entrance */
  modalInitialScale: 0.97,
  /** Minimal vertical lift for newly added chat messages */
  chatMessageTranslateY: 6,
} as const;

/**
 * Reusable Reanimated `withTiming` configs with system Reduce Motion support.
 */
export const TIMING_CONFIG = {
  buttonPress: {
    duration: MOTION_DURATIONS.buttonPress,
    easing: MOTION_EASINGS.subtleOut,
    reduceMotion: ReduceMotion.System,
  } satisfies WithTimingConfig,
  buttonRelease: {
    duration: MOTION_DURATIONS.buttonRelease,
    easing: MOTION_EASINGS.standard,
    reduceMotion: ReduceMotion.System,
  } satisfies WithTimingConfig,
  microInteraction: {
    duration: MOTION_DURATIONS.microInteraction,
    easing: MOTION_EASINGS.subtleOut,
    reduceMotion: ReduceMotion.System,
  } satisfies WithTimingConfig,
  smallTransition: {
    duration: MOTION_DURATIONS.smallTransition,
    easing: MOTION_EASINGS.decelerate,
    reduceMotion: ReduceMotion.System,
  } satisfies WithTimingConfig,
  cardEntrance: {
    duration: MOTION_DURATIONS.cardEntrance,
    easing: MOTION_EASINGS.decelerate,
    reduceMotion: ReduceMotion.System,
  } satisfies WithTimingConfig,
  screenEntrance: {
    duration: MOTION_DURATIONS.screenEntrance,
    easing: MOTION_EASINGS.decelerate,
    reduceMotion: ReduceMotion.System,
  } satisfies WithTimingConfig,
  modalEnter: {
    duration: MOTION_DURATIONS.modalEnter,
    easing: MOTION_EASINGS.decelerate,
    reduceMotion: ReduceMotion.System,
  } satisfies WithTimingConfig,
  modalExit: {
    duration: MOTION_DURATIONS.modalExit,
    easing: MOTION_EASINGS.accelerate,
    reduceMotion: ReduceMotion.System,
  } satisfies WithTimingConfig,
  chatMessageEnter: {
    duration: MOTION_DURATIONS.chatMessageEnter,
    easing: MOTION_EASINGS.decelerate,
    reduceMotion: ReduceMotion.System,
  } satisfies WithTimingConfig,
} as const;

/**
 * Subtle Reanimated layout-entering preset for inline validation messages,
 * feedback banners, and collapsible panels. Respects system Reduce Motion.
 */
export function createSubtleFadeIn(
  duration: number = MOTION_DURATIONS.smallTransition
) {
  return FadeIn.duration(duration)
    .easing(MOTION_EASINGS.decelerate)
    .reduceMotion(ReduceMotion.System);
}
