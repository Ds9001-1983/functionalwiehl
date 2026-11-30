import type { Metadata } from "next";
import { cookies } from "next/headers";
import { Eingabe } from "@/components/charity/eingabe";
import { Login } from "@/components/charity/login";
import { SITZUNG_COOKIE } from "@/lib/charity/anmeldung";
import { dienste, log } from "@/lib/charity/server";

export const metadata: Metadata = {
  title: "Charity-Eingabe | Functional Wiehl",
};

/** Tablet im Studio: mit Sitzung die Eingabe, sonst die Anmeldung per Link oder Code an gym@. */
export default async function CharityEintragenSeite() {
  const token = (await cookies()).get(SITZUNG_COOKIE)?.value;
  const d = dienste();
  let angemeldet = false;
  if (d && token) {
    try {
      angemeldet = await d.anmeldung.pruefeSitzung(token);
    } catch {
      log("seite_sitzung");
    }
  }
  return angemeldet ? <Eingabe /> : <Login />;
}
