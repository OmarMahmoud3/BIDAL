import type { Metadata } from "next";
import { IBM_Plex_Sans_Arabic } from "next/font/google";
import * as React from "react";

import { AppProviders } from "@/components/shared/providers";
import { SITE_CONFIG } from "@/config/site";

import "./globals.css";

const ibmPlexArabic = IBM_Plex_Sans_Arabic({
  subsets: ["arabic", "latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-ibm-plex-arabic",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: SITE_CONFIG.dashboardTitleAr,
    template: `%s | ${SITE_CONFIG.dashboardTitleAr}`,
  },
  description: SITE_CONFIG.descriptionAr,
  icons: {
    icon: "/branding/bidal-icon.png",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang={SITE_CONFIG.defaultLocale}
      dir={SITE_CONFIG.defaultDir}
      suppressHydrationWarning
      className={ibmPlexArabic.variable}
    >
      <body className="min-h-screen antialiased">
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
