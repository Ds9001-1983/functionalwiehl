import type { NextRequest } from "next/server";
import { ANFRAGE_COOKIE, LINK_GUELTIG_S } from "@/lib/charity/anmeldung";
import { antwort, cookieOptionen, dienste, ipKey, log, zuViele } from "@/lib/charity/server";
import { esc, kasten, knopf, mailHtml } from "@/lib/mail-html";
import { empfaenger, MailNichtKonfiguriertError, mailFehlerCode, sendeMail } from "@/lib/mailer";
import { gleicherOrigin } from "@/lib/request";

/**
 * POST /api/charity/anmelden/ – schickt Anmeldelink und Code an FORM_TO (gym@).
 * Kein Eingabefeld für eine Adresse: Es gibt genau einen Empfänger.
 * Rate-Limit je IP (CHARITY_LOGIN_LIMIT, Standard 5 je 15 min) und gesamt (×6 je Stunde).
 * Antwort { ok, ref } – ref steht im Betreff und hilft beim Zuordnen der Mail.
 */

export const maxDuration = 20;

export async function POST(request: NextRequest) {
  if (!gleicherOrigin(request.headers)) return antwort(403, { ok: false, fehler: "origin" });
  const d = dienste();
  if (!d) return antwort(503, { ok: false, fehler: "speicher" });

  const grenze = Number(process.env.CHARITY_LOGIN_LIMIT) || 5;
  try {
    const p = `${d.prefix}:rl`;
    if (
      (await zuViele(d.pipeline, `${p}:ip:${ipKey(request)}`, grenze, 900)) ||
      (await zuViele(d.pipeline, `${p}:gesamt`, grenze * 6, 3600))
    ) {
      return antwort(429, { ok: false, fehler: "zu_viele" });
    }
  } catch {
    log("rate_limit");
    return antwort(503, { ok: false, fehler: "speicher" });
  }

  let an: string;
  try {
    an = empfaenger("FORM_TO");
  } catch {
    log("mail_nicht_konfiguriert");
    return antwort(503, { ok: false, fehler: "mail" });
  }

  let anfrage: { anfrageId: string; token: string; code: string };
  try {
    anfrage = await d.anmeldung.neueAnfrage();
  } catch {
    log("anfrage");
    return antwort(503, { ok: false, fehler: "speicher" });
  }

  const ref = anfrage.anfrageId.slice(0, 6).toUpperCase();
  const link = `${request.nextUrl.origin}/charity/eintragen/anmelden/?t=${anfrage.token}`;
  const betreff = `Charity-Eingabe: Anmeldecode ${anfrage.code} (Ref. ${ref})`;
  const text = [
    "Anmeldung für die Kilometer-Eingabe der Charity-Challenge.",
    "",
    `Code für das Tablet: ${anfrage.code}`,
    "",
    "Oder diesen Link auf dem Tablet öffnen und „Jetzt anmelden“ tippen:",
    link,
    "",
    "Link und Code gelten 15 Minuten und nur einmal.",
    "Nicht angefordert? Dann diese Mail einfach löschen.",
  ].join("\n");
  const html = mailHtml({
    titel: "Anmeldung Charity-Eingabe",
    unterzeile: "24-Stunden-Charity-Challenge",
    vorschau: `Code ${anfrage.code} – gilt 15 Minuten`,
    inhalt: [
      `<p style="margin:0 0 12px;font-size:15px;">Code für das Tablet:</p>`,
      `<p style="margin:0 0 20px;font-size:34px;font-weight:800;letter-spacing:0.2em;">${esc(anfrage.code)}</p>`,
      `<p style="margin:0 0 12px;font-size:15px;">Oder auf dem Tablet diesen Knopf antippen:</p>`,
      knopf(link, "Charity-Eingabe öffnen"),
      kasten("Link und Code gelten 15 Minuten und nur einmal. Nicht angefordert? Dann diese Mail einfach löschen."),
    ].join("\n"),
    fuss: `Ref. ${esc(ref)}`,
  });

  try {
    await sendeMail({ an, betreff, text, html });
  } catch (err) {
    log(`mail ${mailFehlerCode(err)}`);
    return antwort(err instanceof MailNichtKonfiguriertError ? 503 : 502, { ok: false, fehler: "mail" });
  }

  const res = antwort(200, { ok: true, ref });
  res.cookies.set(ANFRAGE_COOKIE, anfrage.anfrageId, cookieOptionen(LINK_GUELTIG_S));
  return res;
}
