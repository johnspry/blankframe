// Phase 2 "done when" (docs/data-architecture.md): a profile exported from one
// browser profile imports into a fresh one, and an encrypted export opens only
// with its passphrase.
import { expect, test, type Page } from "@playwright/test";
import { openMenu, start } from "./helpers";

async function openTakeAway(page: Page) {
  const menu = await openMenu(page);
  await menu.getByRole("button", { name: /See and manage your data/ }).click();
  const panel = page.getByRole("dialog", { name: "Your data" });
  await panel.getByRole("button", { name: /^Take it with you/ }).click();
  await expect(
    panel.getByRole("heading", { name: "Take your data with you" }),
  ).toBeVisible();
  return panel;
}

/** Changes the profile name, so the export has something newer than a fresh install. */
async function renameTo(page: Page, name: string) {
  const menu = await openMenu(page);
  await menu.getByRole("button", { name: /See and manage your data/ }).click();
  const panel = page.getByRole("dialog", { name: "Your data" });
  await panel.getByRole("button", { name: /^About you/ }).click();
  await panel.getByRole("button", { name: /^Profile/ }).click();
  const field = panel.getByLabel("Name");
  await field.fill(name);
  await field.blur();
  await expect(panel.getByRole("status")).toContainText("Profile updated");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
}

async function download(page: Page, panel: ReturnType<Page["getByRole"]>) {
  const done = page.waitForEvent("download");
  await panel.getByRole("button", { name: "Download profile" }).click();
  const file = await done;
  return { name: file.suggestedFilename(), path: (await file.path())! };
}

test("a profile downloaded in one browser comes into a fresh one", async ({
  browser,
}) => {
  const a = await browser.newPage();
  await start(a);
  await renameTo(a, "Alex");
  const panelA = await openTakeAway(a);
  const file = await download(a, panelA);
  expect(file.name).toMatch(/^blankframe-profile-\d{4}-\d{2}-\d{2}\.json$/);

  // A fresh browser profile: its own sample data, none of A's changes.
  const b = await (await browser.newContext()).newPage();
  await start(b);
  const panelB = await openTakeAway(b);
  await panelB.getByRole("button", { name: /^Bring in a profile/ }).click();
  await panelB.getByLabel("Profile file").setInputFiles(file.path);

  // Only the renamed profile is newer than the fresh install's sample data.
  await expect(panelB.getByTestId("import-updated")).toContainText("1");
  await expect(
    panelB.getByRole("switch", { name: "Keep their sharing settings" }),
  ).toHaveCount(0);
  await panelB.getByRole("button", { name: "Bring in 1 item" }).click();
  await expect(panelB.getByRole("status")).toContainText("Brought in 1 item");

  await panelB.getByRole("button", { name: "Back" }).click();
  await panelB.getByRole("button", { name: /^About you/ }).click();
  await expect(panelB.getByRole("button", { name: /^Profile/ })).toContainText(
    "Alex",
  );
});

test("an encrypted profile opens only with its passphrase", async ({
  browser,
}) => {
  const a = await browser.newPage();
  await start(a);
  await renameTo(a, "Robin");
  const panelA = await openTakeAway(a);
  await panelA
    .getByRole("switch", { name: "Protect with a passphrase" })
    .first()
    .click();
  const download_ = panelA.getByRole("button", { name: "Download profile" });
  await expect(download_).toBeDisabled();
  await panelA
    .getByLabel("Passphrase", { exact: true })
    .first()
    .fill("blue harbour lamp");
  await panelA.getByLabel("Type it again").first().fill("blue harbour lamp");
  const file = await download(a, panelA);
  expect(file.name).toMatch(/\.jwe$/);

  const b = await (await browser.newContext()).newPage();
  await start(b);
  const panelB = await openTakeAway(b);
  await panelB.getByRole("button", { name: /^Bring in a profile/ }).click();
  await panelB.getByLabel("Profile file").setInputFiles(file.path);

  const pass = panelB.getByLabel("Passphrase", { exact: true });
  await pass.fill("wrong passphrase");
  await panelB.getByRole("button", { name: "Open" }).click();
  await expect(panelB.getByRole("alert")).toContainText(
    "That passphrase doesn't open this file",
  );

  await pass.fill("blue harbour lamp");
  await panelB.getByRole("button", { name: "Open" }).click();
  await expect(panelB.getByTestId("import-updated")).toContainText("1");
});
