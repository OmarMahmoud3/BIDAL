/**
 * Centralized motion duration tokens (milliseconds) for BIDAL.
 * Follows restrained, purposeful production timing guidelines:
 * - Button feedback: 100–140ms
 * - Small UI transitions: 140–180ms
 * - Card appearance: 180–240ms
 * - Modal / Bottom Sheet: 220–280ms
 * - Screen content entrance: 180–250ms
 */
export const MOTION_DURATIONS = {
  /** Tactile press-in scale feedback */
  buttonPress: 110,
  /** Natural press-out recovery */
  buttonRelease: 135,
  /** Subtle icon pop (e.g., favorite toggle) */
  microInteraction: 140,
  /** Inline validation errors, banners, small panel toggles */
  smallTransition: 160,
  /** Newly sent or received chat message entrance */
  chatMessageEnter: 170,
  /** First-load listing card appearance */
  cardEntrance: 210,
  /** Screen / empty-state content entrance */
  screenEntrance: 200,
  /** Modal / dialog entrance */
  modalEnter: 240,
  /** Snappy modal / dialog exit so dismissal never feels delayed */
  modalExit: 170,
  /** Subtle stagger step for above-the-fold cards only */
  cardStaggerStep: 28,
} as const;

/** Maximum number of above-the-fold items that receive a subtle entrance stagger */
export const MAX_CARD_STAGGER_INDEX = 4;

export type MotionDurationKey = keyof typeof MOTION_DURATIONS;
