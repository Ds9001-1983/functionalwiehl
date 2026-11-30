import { NextResponse, type NextRequest } from "next/server";
import { clientIp, gleicherOrigin, ipSchluessel } from "@/lib/request";
import type { RedisPipeline } from "@/lib/upstash-rest";
import { charityAnmeldung, SITZUNG_COOKIE } from "./anmeldung";
import { charityPrefix, charityStore, pipelineAusEnv } from "./speicher";

/**
 * Gemeinsame Teile der Routen unter app/api/charity/ (Node-Runtime).
 * Env wird bei jedem Aufruf gelesen. Antworten nie cachen.
 */

export function antwort(status: number, body: Record<string, unknown>) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export function log(code: string) {
  console.error("[charity]", code);
}

export function dienste() {
  const pipeline = pipelineAusEnv();
  if (!pipeline) return null;
  const prefix = charityPrefix();
  return { pipeline, prefix, store: charityStore(pipeline, prefix), anmeldung: charityAnmeldung(pipeline, prefix) };
}

export type Dienste = NonNullable<ReturnType<typeof dienste>>;

/** Secure nur auf Vercel (https); die lokale Abnahme läuft auf http://localhost. */
export function cookieOptionen(maxAgeS: number) {
  return { httpOnly: true, sameSite: "lax" as const, secure: Boolean(process.env.VERCEL), path: "/", maxAge: maxAgeS };
}

/**
 * Prüft eine schreibende Anfrage: gleicher Origin (403), Speicher da (503), Sitzung (401).
 * Liefert die Dienste oder die fertige Fehlerantwort.
 */
export async function schreibzugriff(request: NextRequest): Promise<{ d: Dienste } | { fehler: NextResponse }> {
  if (!gleicherOrigin(request.headers)) return { fehler: antwort(403, { ok: false, fehler: "origin" }) };
  const d = dienste();
  if (!d) return { fehler: antwort(503, { ok: false, fehler: "speicher" }) };
  try {
    if (!(await d.anmeldung.pruefeSitzung(request.cookies.get(SITZUNG_COOKIE)?.value))) {
      return { fehler: antwort(401, { ok: false, fehler: "anmeldung" }) };
    }
  } catch {
    log("sitzung_pruefen");
    return { fehler: antwort(503, { ok: false, fehler: "speicher" }) };
  }
  return { d };
}

/** JSON-Body bis 4 KB, sonst null */
export async function jsonBody(request: NextRequest): Promise<Record<string, unknown> | null> {
  if (!request.headers.get("content-type")?.includes("application/json")) return null;
  const text = await request.text().catch(() => "");
  if (!text || text.length > 4096) return null;
  try {
    const wert: unknown = JSON.parse(text);
    return wert && typeof wert === "object" && !Array.isArray(wert) ? (wert as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** Zähler mit Ablauf (SET NX EX + INCR); true, wenn die Grenze überschritten ist */
export async function zuViele(pipeline: RedisPipeline, schluessel: string, grenze: number, fensterS: number): Promise<boolean> {
  const [, wert] = await pipeline([
    ["SET", schluessel, 0, "EX", fensterS, "NX"],
    ["INCR", schluessel],
  ]);
  return Number(wert) > grenze;
}

export function ipKey(request: NextRequest): string {
  return ipSchluessel(clientIp(request.headers) || "unbekannt");
}
