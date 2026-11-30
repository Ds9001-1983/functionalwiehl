import type { NextRequest } from "next/server";
import { pruefeLauf, type Lauf } from "@/lib/charity/rechnen";
import { antwort, jsonBody, log, schreibzugriff } from "@/lib/charity/server";

/**
 * PUT    /api/charity/laeufe/{id}/ { geraet, slot, name, km, gluecksrad?, erstellt? } – Lauf ändern oder
 *        nach dem Löschen wiederherstellen („Rückgängig“, gleiche id, keine Einblendung auf der Wand)
 * DELETE /api/charity/laeufe/{id}/ – Lauf löschen, Antwort enthält den gelöschten Lauf
 * 409 { fehler: belegt }, wenn das Gerät in der Stunde schon einen anderen Lauf hat
 */

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export async function PUT(request: NextRequest, ctx: RouteContext<"/api/charity/laeufe/[id]">) {
  const zugriff = await schreibzugriff(request);
  if ("fehler" in zugriff) return zugriff.fehler;
  const { id } = await ctx.params;
  if (!ID.test(id)) return antwort(404, { ok: false, fehler: "unbekannt" });
  const body = await jsonBody(request);
  if (!body) return antwort(400, { ok: false, fehler: "eingabe" });
  const pruefung = pruefeLauf(body, Date.now());
  if (!pruefung.ok) return antwort(400, { ok: false, fehler: pruefung.fehler });

  try {
    const alt = await zugriff.d.store.lauf(id);
    const erstelltAusBody =
      typeof body.erstellt === "string" && !Number.isNaN(Date.parse(body.erstellt)) ? new Date(body.erstellt).toISOString() : null;
    const lauf: Lauf = {
      id,
      ...pruefung.lauf,
      erstellt: alt?.erstellt ?? erstelltAusBody ?? new Date().toISOString(),
      geaendert: new Date().toISOString(),
    };
    if ((await zugriff.d.store.speichereLauf(lauf, "geaendert")) === "belegt") {
      return antwort(409, { ok: false, fehler: "belegt" });
    }
    return antwort(200, { ok: true, lauf });
  } catch {
    log("lauf_aendern");
    return antwort(503, { ok: false, fehler: "speicher" });
  }
}

export async function DELETE(request: NextRequest, ctx: RouteContext<"/api/charity/laeufe/[id]">) {
  const zugriff = await schreibzugriff(request);
  if ("fehler" in zugriff) return zugriff.fehler;
  const { id } = await ctx.params;
  if (!ID.test(id)) return antwort(404, { ok: false, fehler: "unbekannt" });
  try {
    const lauf = await zugriff.d.store.loescheLauf(id);
    if (!lauf) return antwort(404, { ok: false, fehler: "unbekannt" });
    return antwort(200, { ok: true, lauf });
  } catch {
    log("lauf_loeschen");
    return antwort(503, { ok: false, fehler: "speicher" });
  }
}
