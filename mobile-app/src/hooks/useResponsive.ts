import { useMemo } from 'react';
import { useWindowDimensions } from 'react-native';

import { layout } from '@/theme';
import type { Breakpoint } from '@/types';
import { getBreakpoint, getHorizontalPadding } from '@/utils';

export interface ResponsiveInfo {
  width: number;
  height: number;
  breakpoint: Breakpoint;
  isCompact: boolean;
  isExpanded: boolean;
  horizontalPadding: number;
  contentMaxWidth: number;
}

export function useResponsive(): ResponsiveInfo {
  const { width, height } = useWindowDimensions();

  return useMemo(() => {
    const breakpoint = getBreakpoint(width);
    return {
      width,
      height,
      breakpoint,
      isCompact: breakpoint === 'compact',
      isExpanded: breakpoint === 'expanded',
      horizontalPadding: getHorizontalPadding(width),
      contentMaxWidth: layout.maxContentWidth,
    };
  }, [width, height]);
}
