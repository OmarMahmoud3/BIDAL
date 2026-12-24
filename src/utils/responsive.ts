import type { Breakpoint } from '@/types';

export const BREAKPOINTS = {
  compactMax: 374,
  mediumMax: 767,
} as const;

export function getBreakpoint(width: number): Breakpoint {
  if (width <= BREAKPOINTS.compactMax) {
    return 'compact';
  }
  if (width <= BREAKPOINTS.mediumMax) {
    return 'medium';
  }
  return 'expanded';
}

export function getHorizontalPadding(width: number): number {
  const bp = getBreakpoint(width);
  if (bp === 'compact') {
    return 12;
  }
  if (bp === 'medium') {
    return 16;
  }
  return 24;
}
