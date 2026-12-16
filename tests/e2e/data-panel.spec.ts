import { expect, test, type Page } from "@playwright/test";
import { bar, installAndOpen, openMenu, say, start } from "./helpers";

async function openData(page: Page) {
  const menu = await openMenu(page);
  await menu.getByRole("button", { name: /See and manage your data/ }).click();
  const panel = page.getByRole("dialog", { name: "Your data" });
  await expect(panel).toBeVisible();
  return panel;
}

test("Your data shows and changes the real stores: vault edits persist, an app's history can be removed", async ({
  page,
}) => {
  await start(page);
  await installAndOpen(page, "localhost:4001", "Echo");
  await say(page, "hello");
  await expect(page.getByTestId("chat-log")).toContainText("You said: “hello”");

  let panel = await openData(page);
  await expect(
    panel.getByRole("heading", { name: "What BlankFrame keeps" }),
  ).toBeVisible();
  await expect(
    panel.getByText(/sample data for a person called Sam/),
  ).toBeVisible();

  // About you → confirm the agent's suggestion.
  await panel.getByRole("button", { name: /^About you/ }).click();
  await panel.getByRole("button", { name: /to review/ }).click();
  await panel
    .getByTestId("suggestion")
    .filter({ hasText: "live vocals" })
    .getByRole("button", { name: "That's right" })
    .click();
  await expect(panel.getByRole("status")).toContainText("Confirmed");

  // A sensitive memory can't be shared.
  await panel.getByRole("button", { name: "Back" }).click();
  await panel.getByRole("button", { name: /^Memories/ }).click();
  const knee = panel.getByTestId("vault-item").filter({ hasText: "sore knee" });
  await expect(knee).toContainText("Sensitive · never shared");
  await knee.click();
  await expect(
    panel.getByRole("switch", { name: "Apps can ask for this" }),
  ).toBeDisabled();
  for (let i = 0; i < 4; i++) await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();

  // Your activity → Echo: the real conversation and permission.
  panel = await openData(page);
  await panel.getByRole("button", { name: /^Your activity/ }).click();
  const echo = panel.getByTestId("compartment").filter({ hasText: "Echo" });
  await expect(echo).toContainText("1 conversation");
  await echo.click();
  await panel.getByRole("button", { name: /^hello/ }).click();
  await expect(
    panel.getByText("You said: “hello”", { exact: false }),
  ).toBeVisible();
  await panel.getByRole("button", { name: "Back" }).click();

  // Removing it from here removes the app too.
  await panel
    .getByRole("button", { name: "Remove Echo and its history" })
    .click();
  await panel.getByRole("button", { name: "Remove app and history" }).click();
  await expect(panel.getByText("No apps yet")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect(bar(page)).not.toHaveAttribute("data-app", "Echo");

  // After a reload the confirmed memory is still there: it was saved.
  await page.reload();
  await expect(page.getByLabel("Message")).toBeVisible();
  panel = await openData(page);
  await panel.getByRole("button", { name: /^About you/ }).click();
  await panel.getByRole("button", { name: /^Memories/ }).click();
  await expect(
    panel.getByTestId("vault-item").filter({ hasText: "live vocals" }),
  ).toBeVisible();
});

test("the profile has its own sharing switch, and turning it off is saved", async ({
  page,
}) => {
  await start(page);
  let panel = await openData(page);
  await panel.getByRole("button", { name: /^About you/ }).click();
  await panel.getByRole("button", { name: /^Profile/ }).click();
  const share = panel.getByRole("switch", { name: "Apps can ask for this" });
  await expect(share).toBeChecked();
  await share.click();
  await expect(share).not.toBeChecked();
  await expect(
    panel.getByText("No app gets your profile, even ones you've allowed."),
  ).toBeVisible();

  await page.reload();
  await expect(page.getByLabel("Message")).toBeVisible();
  panel = await openData(page);
  await panel.getByRole("button", { name: /^About you/ }).click();
  await panel.getByRole("button", { name: /^Profile/ }).click();
  await expect(
    panel.getByRole("switch", { name: "Apps can ask for this" }),
  ).not.toBeChecked();
});
