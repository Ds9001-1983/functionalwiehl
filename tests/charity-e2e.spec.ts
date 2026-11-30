import { expect, test, type Page } from "@playwright/test";
import { erwarteTestMail } from "./helpers/mails";
import { LOKALER_SERVER, TEST_ENV } from "./helpers/test-env";

/**
 * Charity-Challenge: Anmeldung am Tablet (Code und Link aus der Mail an FORM_TO),
 * Lauf eintragen, Wand zeigt ihn samt Einblendung; Schutz der schreibenden Routen.
 * Der Memory-Speicher ist für alle Worker gemeinsam → immer eindeutige Namen prüfen.
 */

test.skip(!LOKALER_SERVER, "braucht Testsenke und Memory-Speicher");
// Das Tablet ist kein Handy; nur Desktop, damit sich parallele Läufe nicht die Einblendung wegnehmen
test.skip(({ isMobile }) => isMobile, "nur Desktop");
// Nacheinander statt fullyParallel: Die Wand zeigt nur die letzte Änderung. Schreibt ein anderer Test im selben
// Abfragetakt einen Lauf, ersetzt er die erwartete Einblendung (am 30.11. mit --workers=4 so passiert).
test.describe.configure({ mode: "default" });

const eindeutig = (praefix: string) => `${praefix} ${crypto.randomUUID().replace(/[^a-z]/g, "").slice(0, 6)}`;

async function mailFuerAnfrage(page: Page) {
  await page.goto("/charity/eintragen/");
  await page.getByRole("button", { name: "Anmeldelink an gym@ senden" }).click();
  const status = page.getByRole("status").filter({ hasText: "Mail ist unterwegs" });
  await expect(status).toBeVisible();
  const ref = /Ref\. ([A-F0-9]{6})/.exec((await status.textContent()) ?? "")?.[1];
  expect(ref).toBeTruthy();
  return erwarteTestMail(page.request, { an: TEST_ENV.FORM_TO, betreff: `(Ref. ${ref})` });
}

async function anmeldenPerCode(page: Page) {
  const mail = await mailFuerAnfrage(page);
  const code = /Code für das Tablet: (\d{6})/.exec(mail.text)?.[1];
  expect(code).toBeTruthy();
  await page.getByLabel("Code aus der Mail").fill(code!);
  await page.getByRole("button", { name: "Anmelden", exact: true }).click();
  await expect(page.getByRole("form", { name: "Lauf eintragen" })).toBeVisible();
}

test("Anmeldung per Code, Lauf eintragen, Wand zeigt ihn mit Einblendung", async ({ page, context, baseURL }) => {
  await anmeldenPerCode(page);

  const name = eindeutig("Tobi");
  const formular = page.getByRole("form", { name: "Lauf eintragen" });
  await formular.getByRole("button", { name: "Laufband 2" }).click();
  await formular.getByLabel("Name").fill(name);
  await formular.getByLabel("Kilometer").fill("12,4");
  await formular.getByRole("button", { name: "Deine km × 2" }).click();
  await expect(formular.getByRole("button", { name: "Deine km × 2" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("charity-vorschau")).toContainText("12,4 km ×");
  await expect(page.getByTestId("charity-vorschau")).toContainText("× 2");
  await formular.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByRole("status").filter({ hasText: `Gespeichert: ${name} · 12,4 km · Laufband 2` })).toContainText(
    "Glücksrad: Deine km × 2"
  );
  await expect(page.getByRole("listitem").filter({ hasText: name })).toContainText("Glücksrad: Deine km × 2");

  const wand = await context.newPage();
  await wand.goto("/charity/");
  await expect(wand.getByTestId("charity-wand")).toBeVisible();
  await expect(wand.getByText(name, { exact: false }).first()).toBeVisible();
  // Raster: Zelle mit „km“, Uhrzeiten zweistellig mit „Uhr“ (Dennis, 30.11.)
  await expect(wand.locator('[data-testid^="zelle-lauf2-"]').filter({ hasText: name })).toContainText("12,4 km");
  await expect(wand.getByTestId("zeile-12")).toContainText("00–01 Uhr");
  await expect(wand.getByTestId("zeile-0")).toContainText("12–13 Uhr");
  await expect(wand.getByRole("dialog", { name: "Cookie-Einstellungen" })).toHaveCount(0);

  // Neuer Lauf, während die Wand offen ist → Einblendung beim nächsten Abfragen
  const zweiter = eindeutig("Bea");
  const res = await page.request.post("/api/charity/laeufe/", {
    data: { geraet: "rad1", slot: 0, name: zweiter, km: "8,5", gluecksrad: "team-2" },
    headers: { Origin: new URL(baseURL!).origin },
  });
  expect(res.status()).toBe(200);
  const einblendung = wand.getByTestId("charity-einblendung");
  await expect(einblendung).toContainText(zweiter, { timeout: 12_000 });
  await expect(einblendung).toContainText("+8,5 km");
  await expect(wand.getByTestId("charity-einblendung-rad")).toContainText("Glücksrad: Teambonus: alle im Slot +2 €");
});

test("Glücksrad ist Pflicht am Tablet, die API lehnt unbekannte Felder ab", async ({ page, baseURL }) => {
  await anmeldenPerCode(page);
  const formular = page.getByRole("form", { name: "Lauf eintragen" });
  await formular.getByRole("button", { name: "Fahrrad 2" }).click();
  await formular.getByLabel("Stunde").selectOption("20");
  await formular.getByLabel("Name").fill(eindeutig("Ohne"));
  await formular.getByLabel("Kilometer").fill("5");
  await expect(page.getByTestId("charity-vorschau")).toHaveCount(0);
  await formular.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Bitte das Ergebnis vom Glücksrad wählen" })).toBeVisible();

  // „Nicht gedreht“ ist eine gültige Wahl, die Vorschau rechnet ohne Rad
  await formular.getByRole("button", { name: "Nicht gedreht" }).click();
  await expect(page.getByTestId("charity-vorschau")).toContainText("5 km ×");

  const falsch = await page.request.post("/api/charity/laeufe/", {
    data: { geraet: "rad2", slot: 21, name: eindeutig("Falsch"), km: "5", gluecksrad: "km-x9" },
    headers: { Origin: new URL(baseURL!).origin },
  });
  expect(falsch.status()).toBe(400);
  expect(await falsch.json()).toMatchObject({ fehler: "gluecksrad" });
});

test("Anmeldung per Link: erst der Knopf löst ein, danach ist der Link verbraucht", async ({ page }) => {
  const mail = await mailFuerAnfrage(page);
  const link = /https?:\/\/\S+\/charity\/eintragen\/anmelden\/\?t=[A-Za-z0-9_-]+/.exec(mail.text)?.[0];
  expect(link).toBeTruthy();
  const pfad = new URL(link!).pathname + new URL(link!).search;

  await page.context().clearCookies();
  await page.goto(pfad);
  await page.getByRole("button", { name: "Jetzt anmelden" }).click();
  await expect(page).toHaveURL(/\/charity\/eintragen\/$/);
  await expect(page.getByRole("form", { name: "Lauf eintragen" })).toBeVisible();

  await page.goto(pfad);
  await page.getByRole("button", { name: "Jetzt anmelden" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "abgelaufen oder wurde schon benutzt" })).toBeVisible();
});

test("Ein Lauf je Gerät und Stunde: belegte Stunde ist gesperrt, API antwortet 409", async ({ page, baseURL }) => {
  await anmeldenPerCode(page);
  const origin = new URL(baseURL!).origin;
  const name = eindeutig("Nadine");
  const daten = { geraet: "lauf1", slot: 15, name, km: "9" };
  expect((await page.request.post("/api/charity/laeufe/", { data: daten, headers: { Origin: origin } })).status()).toBe(200);
  const doppelt = await page.request.post("/api/charity/laeufe/", { data: { ...daten, name: "Doppelt" }, headers: { Origin: origin } });
  expect(doppelt.status()).toBe(409);
  expect(await doppelt.json()).toMatchObject({ fehler: "belegt" });

  await page.reload();
  const formular = page.getByRole("form", { name: "Lauf eintragen" });
  await formular.getByRole("button", { name: "Laufband 1" }).click();
  const option = formular.getByLabel("Stunde").locator("option", { hasText: "So 06.12. · 03–04 Uhr" });
  await expect(option).toBeDisabled();
  await expect(option).toContainText(`belegt (${name})`);
  // Ein anderes Gerät hat die Stunde noch frei
  await formular.getByRole("button", { name: "Fahrrad 1" }).click();
  await expect(option).toBeEnabled();
});

test("Schreibende Routen: ohne Sitzung 401, fremder Origin 403", async ({ request, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  const daten = { geraet: "rad1", slot: 0, name: "Niemand", km: "5" };
  expect((await request.post("/api/charity/laeufe/", { data: daten, headers: { Origin: origin } })).status()).toBe(401);
  expect((await request.post("/api/charity/laeufe/", { data: daten, headers: { Origin: "https://boese.example" } })).status()).toBe(403);
  expect((await request.put("/api/charity/einstellungen/", { data: { euroProKmRad: 1, euroProKmLaufband: 1 }, headers: { Origin: origin } })).status()).toBe(401);
  expect((await request.post("/api/charity/zuruecksetzen/", { data: { bestaetigung: "LÖSCHEN" }, headers: { Origin: origin } })).status()).toBe(401);
});

test("Header: noindex auf Wand und Tablet, nur die Wand darf eingebettet werden", async ({ request }) => {
  const wand = await request.get("/charity/");
  expect(wand.status()).toBe(200);
  expect(wand.headers()["x-robots-tag"]).toBe("noindex, nofollow");
  expect(wand.headers()["content-security-policy"]).toContain("frame-ancestors *");

  const tablet = await request.get("/charity/eintragen/");
  expect(tablet.status()).toBe(200);
  expect(tablet.headers()["x-robots-tag"]).toBe("noindex, nofollow");
  expect(tablet.headers()["content-security-policy"]).toContain("frame-ancestors 'self'");

  const stand = await request.get("/api/charity/stand/");
  expect(stand.status()).toBe(200);
  const json = (await stand.json()) as { version: number };
  // Parallele Tests können zwischendurch schreiben: dann kommt ein neuerer Stand
  const gleich = (await (await request.get(`/api/charity/stand/?v=${json.version}`)).json()) as { unveraendert?: boolean; version: number };
  expect(gleich.unveraendert === true || gleich.version > json.version).toBe(true);
});
