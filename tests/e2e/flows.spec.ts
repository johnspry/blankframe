import { expect, test } from "@playwright/test";
import {
  askAssistant,
  bar,
  install,
  installAndOpen,
  openMenu,
  say,
  start,
} from "./helpers";

test("Level 0 AG-UI app: one-tap sign-in delivers the profile, and an interrupt resumes", async ({
  page,
}) => {
  await start(page);
  const dialog = await install(page, "localhost:4001", "Echo");
  await expect(dialog.getByText("Uses its own AI")).toBeVisible();
  await dialog.getByRole("button", { name: "Add app" }).click();
  // Wait for the app to open, as a person would, before typing to it.
  await expect(bar(page)).toHaveAttribute("data-app", "Echo");

  await say(page, "hello");
  const log = page.getByTestId("chat-log");
  await expect(log).toContainText("Hi Sam! You said: “hello” (signed-in user)");

  await say(page, "delete everything");
  const card = page.getByTestId("interrupt");
  await expect(card).toContainText("Delete everything?");
  await card.getByRole("button", { name: "No" }).click();
  await expect(log).toContainText("Okay, I kept everything.");
});

test("signed out, with profile unticked: an anonymous install identity and no name", async ({
  page,
}) => {
  await start(page, { signIn: false });
  const dialog = await install(page, "localhost:4001", "Echo");
  await expect(
    dialog.getByRole("checkbox", { name: /Sign you in/ }),
  ).toBeDisabled();
  await dialog.getByRole("checkbox", { name: /See your name/ }).uncheck();
  await dialog.getByRole("button", { name: "Add app" }).click();
  await say(page, "hi");
  await expect(page.getByTestId("chat-log")).toContainText(
    "You said: “hi” (anonymous install)",
  );
  await expect(page.getByTestId("chat-log")).not.toContainText("Sam");
});

test("Level 1 A2A app: signed card, A2UI itinerary, exact consent preview, handoff to Calendar", async ({
  page,
}) => {
  await start(page);
  await installAndOpen(page, "localhost:4006", "Calendar");
  const dialog = await install(page, "localhost:4002", "Trip planner");
  await expect(dialog.getByText(/may ask later/i)).toBeVisible();
  await dialog.getByRole("button", { name: "Add app" }).click();

  // Runtime consent shows exactly the data, and only the travel topic.
  await page.getByRole("button", { name: /Share: .*travel/ }).click();
  const consent = page.getByRole("dialog", { name: "Trip planner wants to" });
  await expect(consent.getByTestId("consent-preview")).toHaveText(
    "Prefers window seats on trains.",
  );
  await consent.getByRole("button", { name: "Allow once" }).click();

  await say(page, "Plan a trip to Japan");
  const log = page.getByTestId("chat-log");
  await expect(log).toContainText("1. Tokyo — 2027-04-10 to 2027-04-13");
  await expect(log).toContainText(
    "I've noted: Prefers window seats on trains.",
  );
  await expect(page.getByTestId("a2ui")).toContainText("Tokyo → Kyoto");
  await expect(
    page
      .frameLocator('iframe[title="Next trip"]')
      .getByRole("img", { name: /Tokyo, Kyoto, Osaka/ }),
  ).toBeVisible();

  // The one-time grant was used up by that run.
  await expect(
    page.getByRole("button", { name: /Share: .*travel/ }),
  ).toBeVisible();

  await say(page, "send this itinerary to calendar");
  const handoff = page.getByRole("dialog", { name: /^Send/ });
  await expect(handoff.getByLabel("Handoff text")).toHaveValue(
    /Osaka — 2027-04-16 to 2027-04-19/,
  );
  await handoff.getByRole("button", { name: "Send" }).click();
  const cal = page.frameLocator('iframe[title="Calendar"]');
  await expect(cal.getByRole("list", { name: "Events" })).toContainText(
    "Osaka",
  );
  await expect(cal.getByRole("list", { name: "Events" })).toContainText(
    "2027-04-16 → 2027-04-19",
  );
});

test("Level 1 MCP app on the user's model: tool calls and an MCP Apps widget", async ({
  page,
}) => {
  await start(page);
  const dialog = await install(page, "localhost:4003", "Notes");
  await expect(dialog.getByText("Uses your AI agent")).toBeVisible();
  await dialog.getByRole("button", { name: "Add app" }).click();
  const note = `e2e note ${Date.now()}`;
  await say(page, `note: ${note}`);
  await expect(page.getByTestId("chat-log")).toContainText(
    `Added note: ${note}`,
  );
  await say(page, "show my notes");
  await expect(
    page
      .locator('iframe[title="list_notes"]')
      .last()
      .contentFrame()
      .getByRole("listitem")
      .filter({ hasText: note }),
  ).toBeVisible();
});

test("Level 2 app-hosted app: own UI, shared state, consent from the app, and input through the frame's bar", async ({
  page,
}) => {
  await start(page);
  await installAndOpen(page, "localhost:4004", "Night Deck");
  const deck = page.frameLocator('iframe[title="Night Deck"]');
  await expect(deck.getByRole("heading", { name: "NIGHT DECK" })).toBeVisible();

  await deck.getByRole("button", { name: "Use my music taste" }).click();
  const consent = page.getByRole("dialog", { name: "Night Deck wants to" });
  await expect(consent.getByTestId("consent-preview")).toHaveText(
    "Prefers deep house around 122 BPM for late-night sets.",
  );
  await consent.getByRole("button", { name: "Allow once" }).click();
  await expect(deck.getByText("Using your music taste.")).toBeVisible();

  // The page has no input of its own in BlankFrame; the bar is restyled and resized by the service.
  await expect(deck.locator("bf-composer")).toBeHidden();
  await expect(bar(page)).toHaveCSS("background-color", "rgb(31, 15, 51)");
  await say(page, "play something");
  await expect(deck.locator("#bpm")).toHaveText("122 BPM");
  await say(page, "faster");
  await expect(deck.locator("#bpm")).toHaveText("126 BPM");
});

test("live audio: the frame captures the mic and the app transcribes over bf-audio/0", async ({
  page,
  browserName,
}) => {
  test.skip(
    browserName === "webkit",
    "WebKit has no fake microphone in Playwright",
  );
  await start(page);
  await installAndOpen(page, "localhost:4004", "Night Deck");
  const deck = page.frameLocator('iframe[title="Night Deck"]');
  await page.getByRole("button", { name: "Talk", exact: true }).click();
  const consent = page.getByRole("dialog", { name: "Night Deck wants to" });
  await expect(consent).toContainText("Hear your microphone");
  await consent.getByRole("button", { name: "Allow once" }).click();
  await expect(page.locator('[data-frame="mic"]')).toContainText(
    "Mic on · Night Deck",
  );
  await expect(deck.locator("bf-transcript")).toContainText(
    "play something deeper",
    { timeout: 15_000 },
  );
  await expect(deck.locator("bf-transcript")).toContainText(
    "BPM, something deeper",
  );
  await page
    .locator('[data-frame="mic"]')
    .getByRole("button", { name: "Stop" })
    .click();
  await expect(page.locator('[data-frame="mic"]')).toBeHidden();
});

test("Level 2 browser-hosted app: entry view in an opaque-origin sandbox, driven by the user's model", async ({
  page,
}) => {
  await start(page);
  await installAndOpen(page, "localhost:4006", "Calendar");
  const frame = page.locator('iframe[title="Calendar"]');
  await expect(frame).toHaveAttribute("sandbox", "allow-scripts allow-forms");
  const cal = page.frameLocator('iframe[title="Calendar"]');
  await say(page, "add Dentist on 2027-05-01");
  await expect(cal.getByRole("list", { name: "Events" })).toContainText(
    "Dentist",
  );
});

test("BlankFrame assistant: settings, opening apps and usage, without touching app data", async ({
  page,
}) => {
  await start(page);
  await installAndOpen(page, "localhost:4001", "Echo");
  await askAssistant(page, "make the browser pink");
  const reply = page.getByTestId("assistant-reply");
  await expect(reply).toContainText("accent colour is now pink");
  await askAssistant(page, "close");
  await expect(bar(page)).toHaveAttribute("data-app", "");
  await askAssistant(page, "open echo");
  await expect(page.getByRole("region", { name: "Echo" })).toBeVisible();
  await expect(reply).toHaveCount(0);
  await expect(bar(page)).toHaveAttribute("data-app", "Echo");
  await askAssistant(page, "how long have I spent in Echo?");
  await expect(reply).toContainText(/Echo: .* in the last/);
});

test("what an app can see: turn something off, and remove the app from the sidebar", async ({
  page,
}) => {
  await start(page);
  await installAndOpen(page, "localhost:4001", "Echo");
  const menu = await openMenu(page);
  await expect(menu.getByRole("region", { name: "Open now" })).toContainText(
    "localhost:4001",
  );
  await menu.getByRole("button", { name: "What it can see" }).click();
  const panel = page.getByRole("dialog", { name: "What Echo can see" });
  await expect(
    panel.getByRole("button", { name: /Turn off: Your name/ }),
  ).toBeVisible();
  await panel.getByRole("button", { name: /Turn off: Your name/ }).click();
  await expect(
    panel.getByRole("button", { name: /Turn off: Your name/ }),
  ).toHaveCount(0);
  await panel.getByRole("button", { name: "Close" }).click();
  await expect(panel).toBeHidden();

  const again = await openMenu(page);
  await again.getByRole("button", { name: "Remove Echo" }).click();
  const confirm = page.getByRole("dialog", { name: "Remove Echo?" });
  await confirm.getByRole("button", { name: "Keep it" }).click();
  await expect(confirm).toBeHidden();
  await expect(
    again.getByRole("button", { name: "Remove Echo" }),
  ).toBeVisible();

  await again.getByRole("button", { name: "Remove Echo" }).click();
  await confirm.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(again.getByText("No apps yet.")).toBeVisible();
  await expect(bar(page)).toHaveAttribute("data-app", "");
});

test("every way out of a dialog closes it", async ({ page }) => {
  await start(page);
  const dialog = await install(page, "localhost:4001", "Echo");
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toBeHidden();

  await install(page, "localhost:4001", "Echo");
  await dialog.click({ position: { x: 5, y: 5 } });
  await expect(dialog).toBeVisible();
  await page.mouse.click(5, 5);
  await expect(dialog).toBeHidden();

  await install(page, "localhost:4001", "Echo");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});

test("the input bar: routes on send, dissolves between services without a reload, and no tabs or dashboard", async ({
  page,
}) => {
  await start(page);
  await expect(page.getByRole("heading", { name: "Your apps" })).toBeHidden();
  await installAndOpen(page, "localhost:4001", "Echo");
  await page.evaluate(
    () => ((window as unknown as { __kept: boolean }).__kept = true),
  );
  await say(page, "hello");
  await expect(page.getByTestId("chat-log")).toContainText("You said: “hello”");

  // Opened from the bar while another service is on screen: no service sees the request.
  await installAndOpen(page, "localhost:4003", "Notes");
  await askAssistant(page, "open echo");
  await expect(bar(page)).toHaveAttribute("data-app", "Echo");
  const echo = page
    .getByRole("region", { name: "Echo" })
    .getByTestId("chat-log");
  await expect(echo).toContainText("You said: “hello”");
  await expect(echo).not.toContainText("open echo");
  await expect(page.getByRole("region", { name: "Notes" })).toBeHidden();
  expect(
    await page.evaluate(
      () => (window as unknown as { __kept?: boolean }).__kept,
    ),
  ).toBe(true);
  await expect(page.getByRole("navigation", { name: "Open apps" })).toHaveCount(
    0,
  );
});

test("files reach a service only after routing and the user's approval", async ({
  page,
}) => {
  await start(page);
  await installAndOpen(page, "localhost:4001", "Echo");
  await page.getByTestId("file-picker").setInputFiles({
    name: "notes.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("hi"),
  });
  await say(page, "read this");
  const review = page.getByRole("dialog", { name: "Share with Echo?" });
  await expect(review.getByTestId("file-review")).toHaveText("notes.txt");
  await expect(page.getByTestId("chat-log")).not.toContainText("read this");
  await review.getByRole("button", { name: "Share", exact: true }).click();
  await expect(page.getByTestId("chat-log")).toContainText(
    "Attached: notes.txt",
  );
});

test("the sidebar adds apps by address and switches between them", async ({
  page,
}) => {
  await start(page);
  await installAndOpen(page, "localhost:4001", "Echo");
  let menu = await openMenu(page);
  await menu.getByLabel("Add an app by address").fill("localhost:4003");
  await menu.getByRole("button", { name: "Add", exact: true }).click();
  await page
    .getByRole("dialog", { name: "Add Notes?" })
    .getByRole("button", { name: "Add app" })
    .click();
  await expect(bar(page)).toHaveAttribute("data-app", "Notes");
  menu = await openMenu(page);
  await menu.getByRole("button", { name: "Echo", exact: true }).click();
  await expect(bar(page)).toHaveAttribute("data-app", "Echo");
  await expect(page.locator('[data-frame="sidebar"]')).toBeHidden();
});

test("the demo layer: labels come from the card, and suggestions open from the input and use the real router", async ({
  page,
}) => {
  await start(page);
  const box = page.getByLabel("Message");
  const list = page.locator('[data-demo="suggestions"]');
  await expect(box).toHaveAttribute("placeholder", "Click here");
  await expect(list).toHaveCount(0);
  await expect(page.locator('[data-demo="ai"]')).toContainText("your agent");

  await box.click();
  for (const name of [
    "Night Deck",
    "Trip planner",
    "Calendar",
    "Notes",
    "Echo",
  ])
    await expect(
      list.getByRole("option", { name: `Add ${name}` }),
    ).toBeVisible();
  await list.getByRole("option", { name: "Add Echo" }).click();
  await expect(list).toHaveCount(0);
  await page
    .getByRole("dialog", { name: "Add Echo?" })
    .getByRole("button", { name: "Add app" })
    .click();
  await expect(bar(page)).toHaveAttribute("data-app", "Echo");
  await expect(page.locator('[data-demo="level"]')).toContainText("Level 0");
  await expect(page.locator('[data-demo="ai"]')).toContainText(
    "Echo's own AI (echo-1)",
  );
  // The service starts with something on screen, and nothing says what just opened.
  await expect(page.getByTestId("chat-log")).toContainText(
    "Say something and I'll say it back.",
  );
  await expect(page.getByTestId("assistant-reply")).toHaveCount(0);

  await box.click();
  await list.getByRole("option", { name: "hello" }).click();
  await expect(page.getByTestId("chat-log")).toContainText("You said: “hello”");

  // Typing narrows the list; Escape closes it; the arrow keys and Enter pick.
  await box.click();
  await box.fill("note");
  await expect(list.getByRole("option")).toHaveText(["Add Notes"]);
  await box.press("Escape");
  await expect(list).toHaveCount(0);
  await box.fill("");
  await box.click();
  for (const name of ["Night Deck", "Trip planner", "Calendar", "Notes"])
    await expect(
      list.getByRole("option", { name: `Add ${name}` }),
    ).toBeVisible();
  await box.fill("night");
  await box.press("ArrowDown");
  await box.press("Enter");
  await page
    .getByRole("dialog", { name: "Add Night Deck?" })
    .getByRole("button", { name: "Add app" })
    .click();
  await expect(page.locator('[data-demo="level"]')).toContainText("Level 2");
  await expect(page.locator('[data-demo="ai"]')).toContainText(
    "Night Deck's own AI",
  );

  await box.click();
  await list.getByRole("option", { name: "Open Echo" }).click();
  await expect(bar(page)).toHaveAttribute("data-app", "Echo");
  await expect(page.getByTestId("assistant-reply")).toHaveCount(0);

  const toggle = page.getByRole("switch", { name: "Demo" });
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  await expect(page.locator('[data-demo="level"]')).toHaveCount(0);
  await expect(box).toHaveAttribute("placeholder", "Say anything");
  // Suggestions belong to the input bar, so they stay with Demo off.
  await box.click();
  await expect(
    list.getByRole("option", { name: "Open Night Deck" }),
  ).toBeVisible();
  await expect(list.getByRole("option", { name: "hello" })).toBeVisible();
});

test("an earlier agent reply doesn't come back when the page loads", async ({
  page,
}) => {
  await start(page);
  await say(page, "make the browser pink");
  await expect(page.getByTestId("assistant-reply")).toContainText(
    "accent colour is now pink",
  );
  await page.reload();
  await expect(page.getByLabel("Message")).toBeVisible();
  await expect(page.getByTestId("assistant-reply")).toHaveCount(0);
});

test("services start themed and with something on screen", async ({ page }) => {
  await start(page);
  await installAndOpen(page, "localhost:4003", "Notes");
  await expect(
    page
      .frameLocator('iframe[title="list_notes"]')
      .getByRole("listitem")
      .filter({ hasText: "Buy coffee beans" }),
  ).toBeVisible();
  await expect(
    page
      .getByRole("region", { name: "Notes" })
      .locator(".bg-background")
      .first(),
  ).toHaveCSS("background-color", "rgb(253, 243, 215)");
  await expect(
    page.getByTestId("chat-log").locator('[data-role="user"]'),
  ).toHaveCount(0);
});

test("the frame's chat continues the last saved conversation, and can start a new one", async ({
  page,
}) => {
  await start(page);
  await installAndOpen(page, "localhost:4001", "Echo");
  await say(page, "hello there");
  const log = page.getByTestId("chat-log");
  await expect(log).toContainText("You said: “hello there”");

  await page.reload();
  await expect(page.getByLabel("Message")).toBeVisible();
  await say(page, "open Echo");
  await expect(bar(page)).toHaveAttribute("data-app", "Echo");
  await expect(log.getByTestId("earlier")).toContainText(
    "Continuing your conversation",
  );
  await expect(log).toContainText("You said: “hello there”");

  await log.getByRole("button", { name: "Start a new one" }).click();
  await expect(log).not.toContainText("hello there");
  await expect(log).toContainText("Say something and I'll say it back.");
});
