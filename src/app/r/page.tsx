import type { Metadata } from "next";
import { Report } from "@/components/report/Report";

/** Reports live in the address, so every one of them would look the same to a search engine. */
export const metadata: Metadata = { robots: { index: false } };

export default function ReportPage() {
  return <Report />;
}
