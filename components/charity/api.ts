"use client";

/** JSON an eine Charity-Route schicken; liefert Status und Antwort (bei Netzfehler Status 0). */
export async function sende(
  url: string,
  methode: "POST" | "PUT" | "DELETE",
  body?: unknown
): Promise<{ status: number; json: Record<string, unknown> }> {
  try {
    const res = await fetch(url, {
      method: methode,
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
    });
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    return { status: res.status, json };
  } catch {
    return { status: 0, json: {} };
  }
}

export const KNOPF =
  "inline-flex min-h-14 items-center justify-center gap-2 rounded-2xl px-6 text-lg font-bold transition active:scale-[0.98] disabled:opacity-50";
export const KNOPF_HAUPT = `${KNOPF} bg-brand text-cream hover:bg-brand-dark`;
export const KNOPF_ZWEIT = `${KNOPF} border-2 border-brand bg-white text-brand hover:bg-brand/5`;
export const FELD =
  "min-h-14 w-full rounded-2xl border-2 border-brand/25 bg-white px-4 text-xl text-brand outline-none focus:border-brand focus:ring-4 focus:ring-brand/15";
