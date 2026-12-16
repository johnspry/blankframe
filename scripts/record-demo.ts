// Records the landing page video from the real app: `npm run video`.
//
// Needs the demo running (`npm run dev:all`). Setup happens off camera in a
// throwaway browser profile: sign in, add the three services, turn off the
// demo labels. Then the same profile is reopened with recording on, and the
// script types into the one input bar at human speed. Run it again whenever
// the interface changes.
//
// Writes public/landing/demo.webm and public/landing/demo-poster.jpg.

import { mkdir, mkdtemp, rename, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  type BrowserContext,
  chromium,
  expect,
  type Page,
} from "@playwright/test";

const BASE = process.env.DEMO_BASE_URL ?? "http://localhost:3000";
const SIZE = { width: 1440, height: 900 };
const OUT = join(process.cwd(), "public", "landing");
// Playwright's own Chromium is used if installed; otherwise the installed Chrome.
const channel = process.env.PW_CHROME_CHANNEL ?? "chrome";

const SERVICES = [
  { address: "localhost:4004", name: "Night Deck" },
  { address: "localhost:4002", name: "Trip planner" },
  { address: "localhost:4006", name: "Calendar" },
];

/** Hides Next's dev-mode badge so it isn't in the video. */
const HIDE_DEV_BADGE = "nextjs-portal { display: none !important; }";

async function checkDemoIsRunning() {
  const urls = [
    BASE,
    ...SERVICES.map(
      (s) => `http://${s.address}/.well-known/mcp/server-card.json`,
    ),
  ];
  for (const url of urls) {
    const ok = await fetch(url).then(
      (r) => r.status < 500,
      () => false,
    );
    if (!ok)
      throw new Error(
        `Nothing answered at ${url}. Start the demo first: npm run dev:all`,
      );
  }
}

const message = (page: Page) => page.getByLabel("Message");

async function send(page: Page, text: string, { typing = false } = {}) {
  const box = message(page);
  if (typing) {
    await box.focus(); // Focus, not click: a click opens the suggestions list.
    await box.pressSequentially(text, { delay: 55 });
    await page.waitForTimeout(350);
  } else {
    await box.fill(text);
  }
  await box.press("Enter");
}

async function open(
  dir: string,
  record: boolean,
): Promise<{ context: BrowserContext; page: Page }> {
  const context = await chromium.launchPersistentContext(dir, {
    channel,
    headless: true,
    viewport: SIZE,
    deviceScaleFactor: 1,
    ...(record ? { recordVideo: { dir: join(dir, "video"), size: SIZE } } : {}),
  });
  const page = context.pages()[0] ?? (await context.newPage());
  await page.addInitScript((css) => {
    document.addEventListener("DOMContentLoaded", () => {
      const style = document.createElement("style");
      style.textContent = css;
      document.head.append(style);
    });
  }, HIDE_DEV_BADGE);
  return { context, page };
}

/** Off camera: sign in, add the services, turn the demo labels off, close everything. */
async function setUp(dir: string) {
  const { context, page } = await open(dir, false);
  await page.goto(`${BASE}/demo`);
  await expect(message(page)).toBeVisible();

  await page.getByRole("button", { name: "Open BlankFrame menu" }).click();
  await page
    .getByRole("complementary", { name: "BlankFrame menu" })
    .getByRole("button", { name: "Sign in" })
    .click();
  await page.keyboard.press("Escape");

  for (const s of SERVICES) {
    await send(page, s.address);
    const dialog = page.getByRole("dialog", { name: `Add ${s.name}?` });
    await dialog.getByRole("button", { name: "Add app" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.locator('[data-frame="input-bar"]')).toHaveAttribute(
      "data-app",
      s.name,
    );
  }

  // Night Deck has its own account, separate from BlankFrame's (spec §10.2).
  const deckPage = await context.newPage();
  await deckPage.goto("http://localhost:4004/");
  await deckPage.evaluate(() => localStorage.setItem("nightdeck.user", "Sam"));
  await deckPage.close();

  const demo = page.getByRole("switch", { name: "Demo" });
  if ((await demo.getAttribute("aria-checked")) === "true") await demo.click();

  // "close" closes the service on screen and shows the one before, so close each.
  const bar = page.locator('[data-frame="input-bar"]');
  for (let i = 0; i < SERVICES.length * 2; i++) {
    const current = await bar.getAttribute("data-app");
    if (!current) break;
    await send(page, "close");
    await expect(bar).not.toHaveAttribute("data-app", current);
    await page.waitForTimeout(1000); // Closing finishes after the dissolve.
  }
  await expect(bar).not.toHaveAttribute("data-app", /.+/);
  await context.close();
}

/** On camera: switch between services by asking, and talk to each one. */
async function record(dir: string) {
  const { context, page } = await open(dir, true);
  await page.goto(`${BASE}/demo`);
  await expect(message(page)).toBeVisible();
  await page.waitForTimeout(1200);

  const bar = page.locator('[data-frame="input-bar"]');
  // Long enough to watch one screen dissolve into the next (DISSOLVE_MS, plus a beat).
  const afterSwitch = () => page.waitForTimeout(1600);

  // The frame opens Night Deck and passes it the rest of the request.
  await send(page, "open Night Deck and play something", { typing: true });
  const deck = page.frameLocator('iframe[title="Night Deck"]');
  await expect(deck.locator("#track")).toHaveText(/^Now: /);
  await afterSwitch();
  await page.waitForTimeout(1200);

  // Straight to Night Deck's own AI.
  await send(page, "faster", { typing: true });
  await page.waitForTimeout(2000);
  await page.screenshot({
    path: join(OUT, "demo-poster.jpg"),
    type: "jpeg",
    quality: 82,
  });

  // The frame switches services: dark and centred to light, with a different chat box.
  await send(page, "open Trip planner", { typing: true });
  await expect(bar).toHaveAttribute("data-app", "Trip planner");
  await afterSwitch();

  // Straight to Trip planner's own AI.
  await send(page, "Plan a trip to Japan", { typing: true });
  await expect(page.getByTestId("a2ui")).toContainText("Trains");
  await page.waitForTimeout(2800);

  // The frame hands the itinerary to Calendar: review, send, then the switch.
  await send(page, "send this itinerary to calendar", { typing: true });
  const handoff = page.getByRole("dialog", { name: /^Send/ });
  await expect(handoff).toBeVisible();
  await page.waitForTimeout(2200);
  await handoff.getByRole("button", { name: /^Send/ }).click();
  const cal = page.frameLocator('iframe[title="Calendar"]');
  await expect(cal.getByRole("list", { name: "Events" })).toContainText(
    "Osaka",
  );
  await afterSwitch();
  await page.waitForTimeout(1400);

  // And back: the chat box moves from Calendar's corner to Night Deck's centre.
  await send(page, "open Night Deck", { typing: true });
  await expect(bar).toHaveAttribute("data-app", "Night Deck");
  await afterSwitch();
  await page.waitForTimeout(1000);

  const video = page.video();
  await context.close();
  if (!video) throw new Error("No video was recorded");
  await rename(await video.path(), join(OUT, "demo.webm"));
}

async function main() {
  await checkDemoIsRunning();
  await mkdir(OUT, { recursive: true });
  const dir = await mkdtemp(join(tmpdir(), "blankframe-demo-"));
  try {
    await setUp(dir);
    await record(dir);
    console.log(`Wrote ${join(OUT, "demo.webm")} and demo-poster.jpg`);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
