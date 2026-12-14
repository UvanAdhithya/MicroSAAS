import { renderOgImage } from "@/lib/og-image";

export const alt = "Free redirect checker — SEOSnap";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpengraphImage() {
  return renderOgImage({
    eyebrow: "Free SEO tool",
    title: "Redirect Checker",
    subtitle:
      "See every hop between a URL and its final page, with the status code of each one and what to fix.",
    chips: ["Every hop", "301 vs 302", "Loop detection"],
  });
}
