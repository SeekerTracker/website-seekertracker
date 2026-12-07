import type { Metadata } from "next";
import { absoluteUrl } from "app/(utils)/lib/site";

const TITLE = "Whitepaper | SeekerTracker";
const DESCRIPTION =
  "TRACKER Bags fees: 50% compound liquidity, 30% AMM, 20% dividends. Snake hold 250k TRACKER.";
const OG = absoluteUrl("/og/whitepaper.png");

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: absoluteUrl("/whitepaper") },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: absoluteUrl("/whitepaper"),
    images: [{ url: OG, width: 1200, height: 630, alt: TITLE }],
    type: "website",
    siteName: "SeekerTracker",
  },
  twitter: {
    card: "summary_large_image",
    title: TITLE,
    description: DESCRIPTION,
    images: [OG],
    creator: "@seeker_tracker",
  },
};

export default function WhitepaperLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
