import { expect, type Page } from "@playwright/test";

export const bar = (page: Page) => page.locator('[data-frame="input-bar"]');

export async function openMenu(page: Page) {
  await page.getByRole("button", { name: "Open BlankFrame menu" }).click();
  return page.getByRole("complementary", { name: "BlankFrame menu" });
}

export async function closeMenu(page: Page) {
  await page.keyboard.press("Escape");
  await expect(page.locator('[data-frame="sidebar"]')).toBeHidden();
}

export async function start(page: Page, { signIn = true } = {}) {
  await page.goto("/demo");
  await expect(page.getByLabel("Message")).toBeVisible();
  if (signIn) {
    const menu = await openMenu(page);
    await menu.getByRole("button", { name: "Sign in" }).click();
    await closeMenu(page);
  }
}

/** Types into the one input bar, whatever is on screen. The router decides where it goes. */
export async function send(page: Page, text: string) {
  const box = page.getByLabel("Message");
  await box.fill(text);
  await box.press("Enter");
}

/** Installs an app by typing its address, as a user would. */
export async function install(page: Page, address: string, expectName: string) {
  await send(page, address);
  const dialog = page.getByRole("dialog", { name: `Add ${expectName}?` });
  await expect(dialog).toBeVisible();
  return dialog;
}

export async function installAndOpen(
  page: Page,
  address: string,
  name: string,
) {
  const dialog = await install(page, address, name);
  await dialog.getByRole("button", { name: "Add app" }).click();
  await expect(dialog).toBeHidden();
  await expect(bar(page)).toHaveAttribute("data-app", name);
}

export const say = (page: Page, text: string) => send(page, text);
export const askAssistant = (page: Page, text: string) => send(page, text);
