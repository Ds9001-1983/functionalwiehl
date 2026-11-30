import type { Metadata } from "next";
import "./charity.css";

/**
 * Charity-Challenge 05./06.12.2026: Wand (/charity/) und Tablet (/charity/eintragen/).
 * Ohne Site-Rahmen, ohne Tracking, ohne Consent-Banner (Ausnahme in consent-banner.tsx).
 * noindex zusätzlich per X-Robots-Tag in next.config.ts; nicht in der Sitemap.
 */
export const metadata: Metadata = {
  title: "Charity-Challenge | Functional Wiehl",
  robots: { index: false, follow: false },
};

export default function CharityLayout({ children }: { children: React.ReactNode }) {
  return children;
}
