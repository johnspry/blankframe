// The guided examples from /docs, driven exactly as the guides tell readers to.
import { expect, test } from "@playwright/test";
import { bar, install, installAndOpen, say, start } from "./helpers";

test("first app guide: hello agent greets by name and asks before resetting", async ({
  page,
}) => {
  await start(page);
  const dialog = await install(page, "localhost:5101", "Hello agent");
  await dialog.getByRole("button", { name: "Add app" }).click();
  // Wait for the app to open, as a person would, before typing to it.
  await expect(bar(page)).toHaveAttribute("data-app", "Hello agent");
  await say(page, "hi there");
  const log = page.getByTestId("chat-log");
  await expect(log).toContainText("Hello, Sam! You said: hi there");
  await say(page, "reset");
  await page
    .getByTestId("interrupt")
    .getByRole("button", { name: "Yes" })
    .click();
  await expect(log).toContainText("Done. Let's start over.");
});

test("cards guide: forecast agent shows an A2UI card", async ({ page }) => {
  await start(page);
  await installAndOpen(page, "localhost:5102", "Forecast");
  await say(page, "weather in Lisbon");
  await expect(page.getByTestId("a2ui")).toContainText(
    "Lisbon: next five days",
  );
  await expect(page.getByTestId("a2ui")).toContainText(/Mon\s+\w+, \d+°C/);
});

test("MCP guide: the user's model calls the todo tools and the widget shows the list", async ({
  page,
}) => {
  await start(page);
  await installAndOpen(page, "localhost:5103", "Todo");
  const item = `Buy milk ${Date.now()}`;
  await say(page, `/add_todo {"text": "${item}"}`);
  await expect(page.getByTestId("chat-log")).toContainText(`Added “${item}”.`);
  await say(page, "/list_todos");
  await expect(
    page
      .frameLocator('iframe[title="list_todos"]')
      .getByRole("listitem")
      .filter({ hasText: item }),
  ).toBeVisible();
});

test("full app guide: focus timer installs with its CSP, keeps state, shares context", async ({
  page,
}) => {
  await start(page);
  const dialog = await install(page, "localhost:5104", "Focus timer");
  await expect(dialog.getByRole("button", { name: "Add app" })).toBeEnabled();
  await dialog.getByRole("button", { name: "Add app" }).click();
  const app = page.frameLocator('iframe[title="Focus timer"]');
  await expect(app.locator("#clock")).toHaveText("25:00");

  await app.getByRole("button", { name: "Use my music taste" }).click();
  await page
    .getByRole("dialog", { name: "Focus timer wants to" })
    .getByRole("button", { name: "Allow once" })
    .click();
  await expect(
    app.getByRole("button", { name: "Using your music taste" }),
  ).toBeVisible();

  await say(page, "start 15 minutes");
  await expect(app.locator("#status")).toHaveText("Focusing");
  await expect(app.locator("#clock")).toHaveText(/^1[45]:\d\d$/);
  await expect(app.locator("bf-transcript")).toContainText(
    "try something instrumental",
  );
  await say(page, "pause");
  await expect(app.locator("#status")).toHaveText("Ready");
});

test("voice guide: the browser's mic reaches the focus timer, which starts a session", async ({
  page,
  browserName,
}) => {
  test.skip(
    browserName === "webkit",
    "WebKit has no fake microphone in Playwright",
  );
  await start(page);
  await installAndOpen(page, "localhost:5104", "Focus timer");
  const app = page.frameLocator('iframe[title="Focus timer"]');
  await page.getByRole("button", { name: "Talk", exact: true }).click();
  await page
    .getByRole("dialog", { name: "Focus timer wants to" })
    .getByRole("button", { name: "Allow once" })
    .click();
  await expect(app.locator("bf-transcript")).toContainText("start 10 minutes", {
    timeout: 15_000,
  });
  await expect(app.locator("bf-transcript")).toContainText(
    "Started a 10 minute focus session.",
  );
  await expect(app.locator("#status")).toHaveText("Focusing");
});
