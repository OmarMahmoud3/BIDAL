/**
 * Centralized Design System Tokens for BIDAL Admin Dashboard.
 * CSS custom properties in `src/app/globals.css` are the runtime source of truth
 * for Light and Dark themes; this file documents and exports typed references.
 */
export const DESIGN_TOKENS = {
  colors: {
    light: {
      background: "#f7faf9",
      foreground: "#181c1c",
      surface: "#ffffff",
      surfaceSubtle: "#f1f4f3",
      primary: "#005454",
      primaryForeground: "#ffffff",
      primarySoft: "#e6f4f4",
      secondary: "#515f74",
      accent: "#e07a22",
      muted: "#ebeeee",
      mutedForeground: "#6e7979",
      border: "#e6e9e8",
      borderStrong: "#bec9c8",
      success: "#15803d",
      warning: "#b45309",
      destructive: "#ba1a1a",
    },
    dark: {
      background: "#0c1414",
      foreground: "#f1f6f5",
      surface: "#121e1e",
      surfaceSubtle: "#182727",
      primary: "#2ba8a3",
      primaryForeground: "#071919",
      primarySoft: "#123332",
      secondary: "#94a3b8",
      accent: "#f59e0b",
      muted: "#1b2c2c",
      mutedForeground: "#95a6a5",
      border: "#223535",
      borderStrong: "#324a4a",
      success: "#22c55e",
      warning: "#f59e0b",
      destructive: "#ef4444",
    },
  },
  typography: {
    fontFamily: "var(--font-ibm-plex-arabic), system-ui, -apple-system, sans-serif",
    scale: {
      pageTitle: "1.5rem", // 24px
      sectionTitle: "1.125rem", // 18px
      cardTitle: "0.9375rem", // 15px
      body: "0.875rem", // 14px
      caption: "0.75rem", // 12px
    },
  },
  spacing: {
    pageGutterMobile: "1rem",
    pageGutterTablet: "1.5rem",
    pageGutterDesktop: "2rem",
    sectionGap: "1.5rem",
    cardPadding: "1.25rem",
  },
  radius: {
    sm: "0.5rem",
    md: "0.625rem",
    lg: "0.75rem",
    xl: "1rem",
  },
  shadows: {
    xs: "var(--shadow-xs)",
    sm: "var(--shadow-sm)",
    md: "var(--shadow-md)",
    lg: "var(--shadow-lg)",
  },
  breakpoints: {
    sm: 640,
    md: 768,
    lg: 1024,
    xl: 1280,
    "2xl": 1536,
  },
} as const;
