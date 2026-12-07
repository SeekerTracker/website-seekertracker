import type { Metadata } from "next";
import { absoluteUrl } from "app/(utils)/lib/site";

const TITLE = "Ledger x Solana Mobile";
const DESCRIPTION =
  "Seeker app and Solana dApp Store on Ledger Atom. First hardware partner. 8 million Ledger devices. Summer 2027.";
const OG = absoluteUrl("/og/ledger.png");
const URL = absoluteUrl("/ledger");

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  alternates: { canonical: URL },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: URL,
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

export default function LedgerLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
