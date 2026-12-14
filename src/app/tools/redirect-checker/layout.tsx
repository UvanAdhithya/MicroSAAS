import type { Metadata } from "next";

/* Metadata lives in the route layout because page.tsx is a client component. */

export const metadata: Metadata = {
  title: "Free Redirect Checker",
  description:
    "See every redirect hop between a URL and its final page, with the status code of each one. Finds chains, loops and temporary redirects. Free, no signup.",
  alternates: { canonical: "/tools/redirect-checker" },
};

export default function RedirectCheckerLayout({ children }: { children: React.ReactNode }) {
  return children;
}
