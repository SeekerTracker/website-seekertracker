import type { Metadata } from "next";
import WhalesClient from "./WhalesClient";
import { absoluteUrl } from "app/(utils)/lib/site";

export const metadata: Metadata = {
  alternates: { canonical: absoluteUrl("/whales") },
  title: "TRACKER Whales & Holders",
  description:
    "Live TRACKER holder leaderboard: wallet, balance, and how long they have been holding. Plus whale Telegram access.",
  openGraph: {
    title: "TRACKER Whales & Holders | Seeker Tracker",
    description:
      "Every TRACKER holder wallet, balance, and hold duration — ranked by size.",
    url: absoluteUrl("/whales"),
    images: [
      {
        url: absoluteUrl("/og/home.png"),
        width: 1200,
        height: 630,
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "TRACKER Whales & Holders | Seeker Tracker",
    description:
      "Live TRACKER holders: balance + hold duration.",
    images: [absoluteUrl("/og/home.png")],
  },
};

export default function WhalesPage() {
  return <WhalesClient />;
}
