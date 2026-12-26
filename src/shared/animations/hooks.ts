import { useCallback, useEffect, useRef } from 'react';
import {
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { MOTION_DURATIONS } from './durations';
import { MOTION_EASINGS } from './easings';
import { MOTION_VALUES, TIMING_CONFIG } from './presets';

/**
 * UI-thread tactile press scale hook (~0.98) for buttons, cards, and FABs.
 * - Zero delay on `onPress` execution.
 * - Automatically disabled when system Reduce Motion is active or control is disabled.
 */
export function usePressScale(options?: {
  pressedScale?: number;
  disabled?: boolean;
}) {
  const pressedScale = options?.pressedScale ?? MOTION_VALUES.buttonPressScale;
  const disabled = options?.disabled ?? false;
  const reducedMotion = useReducedMotion();
  const scale = useSharedValue(1);

  const onPressIn = useCallback(() => {
    if (disabled || reducedMotion) return;
    scale.set(withTiming(pressedScale, TIMING_CONFIG.buttonPress));
  }, [disabled, pressedScale, reducedMotion, scale]);

  const onPressOut = useCallback(() => {
    if (reducedMotion) {
      scale.set(1);
      return;
    }
    scale.set(withTiming(1, TIMING_CONFIG.buttonRelease));
  }, [reducedMotion, scale]);

  useEffect(() => {
    return () => {
      cancelAnimation(scale);
    };
  }, [scale]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return {
    animatedStyle,
    onPressIn,
    onPressOut,
  };
}

/**
 * Subtle one-time mount entrance (fade + small translateY).
 * - Runs strictly ONCE on initial mount; never replays on re-renders.
 * - Renders immediately at final state when `enabled` is false or Reduce Motion is on.
 */
export function useOnceEntrance(options?: {
  delayMs?: number;
  translateY?: number;
  duration?: number;
  enabled?: boolean;
}) {
  const delayMs = options?.delayMs ?? 0;
  const initialTranslateY = options?.translateY ?? MOTION_VALUES.cardTranslateY;
  const duration = options?.duration ?? MOTION_DURATIONS.cardEntrance;
  const enabled = options?.enabled ?? true;

  const reducedMotion = useReducedMotion();
  const shouldAnimate = enabled && !reducedMotion;

  const opacity = useSharedValue(shouldAnimate ? 0 : 1);
  const translateY = useSharedValue(shouldAnimate ? initialTranslateY : 0);
  const hasRunRef = useRef(false);

  useEffect(() => {
    if (hasRunRef.current) return;
    hasRunRef.current = true;

    if (!shouldAnimate) {
      opacity.value = 1;
      translateY.value = 0;
      return;
    }

    const timing = {
      duration,
      easing: MOTION_EASINGS.decelerate,
    };

    opacity.value =
      delayMs > 0
        ? withDelay(delayMs, withTiming(1, timing))
        : withTiming(1, timing);
    translateY.value =
      delayMs > 0
        ? withDelay(delayMs, withTiming(0, timing))
        : withTiming(0, timing);

    return () => {
      cancelAnimation(opacity);
      cancelAnimation(translateY);
    };
  }, [delayMs, duration, opacity, shouldAnimate, translateY]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateY: translateY.value }],
  }));

  return animatedStyle;
}

/**
 * Subtle scale pulse for favorite heart icons.
 * - Fires ONLY when `isFavorited` changes after mount (never on initial load).
 * - Respects system Reduce Motion.
 */
export function useFavoritePop(isFavorited: boolean) {
  const reducedMotion = useReducedMotion();
  const scale = useSharedValue(1);
  const previousRef = useRef(isFavorited);

  useEffect(() => {
    const changed = previousRef.current !== isFavorited;
    previousRef.current = isFavorited;

    if (!changed || reducedMotion) {
      return;
    }

    scale.value = withSequence(
      withTiming(
        isFavorited ? MOTION_VALUES.favoritePulseScale : 0.92,
        TIMING_CONFIG.buttonPress
      ),
      withTiming(1, TIMING_CONFIG.microInteraction)
    );

    return () => {
      cancelAnimation(scale);
    };
  }, [isFavorited, reducedMotion, scale]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return animatedStyle;
}

/**
 * Drives backdrop fade and subtle dialog/sheet lift+scale on visibility changes.
 * - Fast, non-blocking, and Reduce Motion compliant.
 */
export function useModalMotion(visible: boolean) {
  const reducedMotion = useReducedMotion();
  const backdropOpacity = useSharedValue(visible ? 1 : 0);
  const contentOpacity = useSharedValue(visible ? 1 : 0);
  const contentTranslateY = useSharedValue(
    visible || reducedMotion ? 0 : MOTION_VALUES.modalTranslateY
  );
  const contentScale = useSharedValue(
    visible || reducedMotion ? 1 : MOTION_VALUES.modalInitialScale
  );

  useEffect(() => {
    if (visible) {
      if (reducedMotion) {
        backdropOpacity.value = 1;
        contentOpacity.value = 1;
        contentTranslateY.value = 0;
        contentScale.value = 1;
      } else {
        backdropOpacity.value = 0;
        contentOpacity.value = 0;
        contentTranslateY.value = MOTION_VALUES.modalTranslateY;
        contentScale.value = MOTION_VALUES.modalInitialScale;

        backdropOpacity.value = withTiming(1, TIMING_CONFIG.modalEnter);
        contentOpacity.value = withTiming(1, TIMING_CONFIG.modalEnter);
        contentTranslateY.value = withTiming(0, TIMING_CONFIG.modalEnter);
        contentScale.value = withTiming(1, TIMING_CONFIG.modalEnter);
      }
    } else {
      backdropOpacity.value = 0;
      contentOpacity.value = 0;
      contentTranslateY.value = reducedMotion ? 0 : MOTION_VALUES.modalTranslateY;
      contentScale.value = reducedMotion ? 1 : MOTION_VALUES.modalInitialScale;
    }

    return () => {
      cancelAnimation(backdropOpacity);
      cancelAnimation(contentOpacity);
      cancelAnimation(contentTranslateY);
      cancelAnimation(contentScale);
    };
  }, [
    backdropOpacity,
    contentOpacity,
    contentScale,
    contentTranslateY,
    reducedMotion,
    visible,
  ]);

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: backdropOpacity.value,
  }));

  const contentStyle = useAnimatedStyle(() => ({
    opacity: contentOpacity.value,
    transform: [
      { translateY: contentTranslateY.value },
      { scale: contentScale.value },
    ],
  }));

  return {
    backdropStyle,
    contentStyle,
  };
}
