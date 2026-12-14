import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { SiteHeader, SiteFooter } from "./site-chrome";

// Self-hosted so builds never depend on Google Fonts; sources are in ./fonts/README.md.
// globals.css refers to both families by name, so the font-family declarations must stay.
const inter = localFont({
  src: "./fonts/Inter-latin-variable.woff2",
  weight: "100 900",
  style: "normal",
  display: "swap",
  variable: "--font-inter",
  declarations: [
    { prop: "font-family", value: "Inter" },
    { prop: "unicode-range", value: "U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD" },
  ],
});
const mono = localFont({
  src: "./fonts/JetBrainsMono-latin-variable.woff2",
  weight: "400 500",
  style: "normal",
  display: "swap",
  variable: "--font-mono",
  declarations: [
    { prop: "font-family", value: "JetBrains Mono" },
    { prop: "unicode-range", value: "U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD" },
  ],
});

export const metadata: Metadata = {
  title: { template: "%s — SEOSnap", default: "SEOSnap — Free SEO audit & website analysis tools" },
  description: "SEOSnap: free SEO analyzer, broken link checker, sitemap and content extractors, and an AI readability checker. No signup required.",
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "https://www.seosnap.xyz"),
  openGraph: { type: "website", siteName: "SEOSnap" },
  robots: { index: true, follow: true },
  verification: { google: "c8NVcS7u1cw86D3xvzzAzknlPPjb4zUZJa-9jXO2cic" },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#0F0F10" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className={`${inter.variable} ${mono.variable}`} style={{ fontFamily: "var(--sans)" }} suppressHydrationWarning>
        <a href="#main" className="skip-nav">Skip to content</a>
        <SiteHeader />
        <main id="main">{children}</main>
        <SiteFooter />
      </body>
    </html>
  );
}
