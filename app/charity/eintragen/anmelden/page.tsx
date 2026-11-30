import type { Metadata } from "next";
import { LinkEinloesen } from "@/components/charity/login";

export const metadata: Metadata = {
  title: "Anmelden | Charity-Eingabe",
};

/** Ziel des Links aus der Mail. Eingelöst wird erst per Knopf (Mail-Scanner öffnen Links). */
export default async function CharityAnmeldenSeite({ searchParams }: PageProps<"/charity/eintragen/anmelden">) {
  const { t } = await searchParams;
  return <LinkEinloesen token={typeof t === "string" ? t : ""} />;
}
