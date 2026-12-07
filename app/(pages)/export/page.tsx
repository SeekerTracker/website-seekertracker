import React from "react";
import ExportPage from "./ExportPage";
import type { Metadata } from "next";
import { absoluteUrl } from "app/(utils)/lib/site";

export const metadata: Metadata = {
  alternates: { canonical: absoluteUrl("/export") },
    title: "Export SKR List",
    description: "Download CSV export of all SeekerID holders",
};

export default function Page() {
    return <ExportPage />;
}
