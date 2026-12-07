import type { Metadata } from "next";
import { absoluteUrl } from "app/(utils)/lib/site";

const TITLE = "Competitors";
const DESCRIPTION =
  "Competitors: circulating $SKR mcap vs public phone OEM equity. Seeker Tracker.";
const OG = absoluteUrl("/og/competitors.png");

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: absoluteUrl("/competitors") },
  openGraph: {
    title: "Competitors | Seeker Tracker",
    description: DESCRIPTION,
    url: absoluteUrl("/competitors"),
    images: [{ url: OG, width: 1200, height: 630, alt: "Competitors | Seeker Tracker" }],
    type: "website",
    siteName: "SeekerTracker",
  },
  twitter: {
    card: "summary_large_image",
    title: "Competitors | Seeker Tracker",
    description: DESCRIPTION,
    images: [OG],
    creator: "@seeker_tracker",
  },
};

export default function CompetitorsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
