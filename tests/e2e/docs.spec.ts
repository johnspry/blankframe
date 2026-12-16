// The in-app developer docs: every page renders with code read from the
// examples, and "Add to BlankFrame" opens the install review (it never
// installs on its own).
import {
  Client,
  StreamableHTTPClientTransport,
} from "@modelcontextprotocol/client";
import { expect, test } from "@playwright/test";

const GUIDE_PAGES: [string, string][] = [
  ["/docs/first-app", "Build your first app"],
  ["/docs/cards", "Show a card in the chat"],
  ["/docs/mcp", "Bring your MCP server"],
  ["/docs/full-app", "Build a full-screen app"],
  ["/docs/context", "Use what people share"],
  ["/docs/voice", "Add voice"],
  ["/docs/ship", "Get ready to ship"],
  ["/docs/reference", "Quick reference"],
];

for (const [path, title] of GUIDE_PAGES) {
  test(`docs page ${path} renders`, async ({ page }) => {
    await page.goto(path);
    await expect(
      page.getByRole("heading", { level: 1, name: title }),
    ).toBeVisible();
    await expect(
      page
        .getByRole("navigation", { name: "Docs" })
        .getByRole("link", { name: "Overview" }),
    ).toBeVisible();
    // Region markers are stripped from code shown to readers.
    await expect(page.locator("pre", { hasText: "#region" })).toHaveCount(0);
  });
}

test("the tabs switch between the page for humans and the page for AI", async ({
  page,
}) => {
  await page.goto("/docs");
  const tabs = page.getByRole("navigation", { name: "Audience" });
  await expect(tabs.getByRole("link", { name: "For humans" })).toHaveAttribute(
    "aria-current",
    "page",
  );

  await tabs.getByRole("link", { name: "For AI" }).click();
  await expect(page).toHaveURL(/\/docs\/ai$/);
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: "Connect an AI to BlankFrame",
    }),
  ).toBeVisible();
  await expect(tabs.getByRole("link", { name: "For AI" })).toHaveAttribute(
    "aria-current",
    "page",
  );

  // A guide belongs to the humans tab.
  await page.goto("/docs/first-app");
  await expect(tabs.getByRole("link", { name: "For humans" })).toHaveAttribute(
    "aria-current",
    "page",
  );
});

test("the humans tab starts with the technical detail closed", async ({
  page,
}) => {
  await page.goto("/docs");
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: "One AI interface. Any service.",
    }),
  ).toBeVisible();
  // Overview keeps the side menu, so readers can always move between pages.
  await expect(
    page
      .getByRole("navigation", { name: "Docs" })
      .getByRole("link", { name: "Overview" }),
  ).toHaveAttribute("aria-current", "page");

  const details = page.locator("main details");
  await expect(details).toHaveCount(5);
  await expect(page.locator("main img")).toHaveCount(3);
  for (const img of await page.locator("main img").all()) {
    await img.scrollIntoViewIfNeeded();
    await expect
      .poll(() => img.evaluate((el: HTMLImageElement) => el.naturalWidth))
      .toBeGreaterThan(0);
  }
  await expect(page.locator("main details[open]")).toHaveCount(0);

  // Everything outside the collapsibles is free of protocol names.
  const open = await page.locator("main").evaluate((main) => {
    const copy = main.cloneNode(true) as HTMLElement;
    copy.querySelectorAll("details").forEach((d) => d.remove());
    return copy.textContent ?? "";
  });
  expect(open).not.toMatch(/\b(MCP|A2A|AG-UI|A2UI|JWT|OIDC|IndexedDB|CORS)\b/);

  await expect(
    page.getByRole("region", { name: "One provider's AI app" }),
  ).toContainText("Developers can’t bypass it");
  await expect(
    page.getByRole("region", { name: "BlankFrame" }).getByRole("listitem"),
  ).toHaveCount(3);

  const choices = page.getByRole("img", { name: /^A grid of two choices/ });
  await expect(choices).toContainText("Night Deck");
  await expect(choices).toContainText("Calendar");

  await page.getByText("Run it on your computer").click();
  await page
    .getByRole("link", { name: "Show a card in the chat" })
    .first()
    .click();
  await expect(page).toHaveURL(/\/docs\/cards$/);
});

test("the AI tab's prompt uses this browser's address", async ({
  page,
  baseURL,
}) => {
  await page.goto("/docs/ai");
  const prompt = page
    .locator("figure", { hasText: "Prompt" })
    .first()
    .locator("pre");
  await expect(prompt).toContainText(`${baseURL}/api/oidc/jwks`);
  await expect(prompt).toContainText("What I want");
  await expect(
    page.getByRole("button", { name: "Copy prompt", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: `${baseURL}/llms.txt` }),
  ).toBeVisible();
});

test("the AI tab's copy buttons put the text on the clipboard", async ({
  page,
  context,
  browserName,
}) => {
  test.skip(
    browserName !== "chromium",
    "Only Chromium lets a test read the clipboard",
  );
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/docs/ai");

  await page.getByRole("button", { name: "Copy prompt", exact: true }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(
    "## What I want",
  );

  await page.getByRole("button", { name: "Copy the full reference" }).click();
  await expect(
    page.getByRole("button", { name: "Copied", exact: true }),
  ).toBeVisible();
  const full = await page.evaluate(() => navigator.clipboard.readText());
  expect(full).toContain("# Developer guide");
  expect(full).toContain('name: "Hello agent"');
});

test("the AI endpoints are public, read-only docs", async ({
  request,
  baseURL,
}) => {
  const brief = await request.get("/llms.txt");
  expect(brief.headers()["content-type"]).toContain("text/markdown");
  expect(brief.headers()["access-control-allow-origin"]).toBe("*");
  expect(await brief.text()).toContain(`${baseURL}/api/oidc/jwks`);

  const full = await (await request.get("/llms-full.txt")).text();
  expect(full).toContain("# Developer guide");
  expect(full).toContain('name: "Hello agent"');
  expect(full).not.toContain("](../");

  const index = await (await request.get("/api/docs")).json();
  expect(index.guide.map((s: { id: string }) => s.id)).toContain(
    "7-identity-and-tokens",
  );
  for (const url of [
    index.guide[0].url,
    index.sources[0].url,
    `${baseURL}/api/docs/source/examples/hello-agent/server.ts`,
  ]) {
    expect((await request.get(url)).ok(), url).toBe(true);
  }

  for (const path of [
    "guide/nope",
    "source/package.json",
    "source/.env.example",
    "source/examples/%2E%2E/.env.example",
    "source/docs/%2E%2E/%2E%2E/.env.example",
    "nope",
  ]) {
    expect((await request.get(`/api/docs/${path}`)).status(), path).toBe(404);
  }
});

test("an MCP client can read and search the docs", async ({
  request,
  baseURL,
}) => {
  const client = new Client({ name: "docs-test", version: "1.0.0" });
  await client.connect(
    new StreamableHTTPClientTransport(new URL(`${baseURL}/api/mcp`)),
  );
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const result = await client.callTool({ name, arguments: args });
    return {
      text: (result.content as { text: string }[])[0].text,
      isError: result.isError,
    };
  };
  try {
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual([
      "get_brief",
      "list_docs",
      "read_guide_section",
      "read_source",
      "search_docs",
    ]);
    expect(tools.every((t) => t.annotations?.readOnlyHint)).toBe(true);
    expect(client.getInstructions()).toContain("get_brief");

    expect((await call("get_brief")).text).toContain(
      `${baseURL}/api/oidc/jwks`,
    );
    expect(JSON.parse((await call("list_docs")).text).sources).toContain(
      "examples/hello-agent/server.ts",
    );
    expect(
      (await call("read_guide_section", { id: "7-identity-and-tokens" })).text,
    ).toContain("## 7. Identity and tokens");
    expect(
      (await call("read_source", { path: "examples/hello-agent/server.ts" }))
        .text,
    ).toContain('name: "Hello agent"');

    const found = JSON.parse(
      (await call("search_docs", { query: "frame-ancestors CSP" })).text,
    );
    expect(found.total).toBeGreaterThan(0);
    expect(found.results.length).toBeLessThanOrEqual(20);

    expect((await call("read_guide_section", { id: "nope" })).isError).toBe(
      true,
    );
    for (const path of [
      "package.json",
      ".env.example",
      "../.env.example",
      "examples/../.env.example",
    ]) {
      expect((await call("read_source", { path })).isError, path).toBe(true);
    }
  } finally {
    await client.close();
  }
  expect((await request.get("/api/mcp")).status()).toBe(405);
});

test("guide code comes from the example files", async ({ page }) => {
  await page.goto("/docs/first-app");
  await expect(page.locator("pre").first()).toContainText(
    'name: "Hello agent"',
  );
  await expect(
    page.locator("pre", { hasText: "verifyToken" }).first(),
  ).toBeVisible();
});

test("the demo links to the docs", async ({ page }) => {
  await page.goto("/demo");
  await page.getByRole("button", { name: "Open BlankFrame menu" }).click();
  await page.getByRole("link", { name: "Developer docs" }).click();
  await expect(page).toHaveURL(/\/docs$/);
});

test("'Add to BlankFrame' opens the install review and installs nothing by itself", async ({
  page,
}) => {
  await page.goto("/docs/first-app");
  await page
    .getByRole("link", { name: "Add Hello agent to BlankFrame" })
    .click();
  const dialog = page.getByRole("dialog", { name: "Add Hello agent?" });
  await expect(dialog).toBeVisible();
  await expect(page).not.toHaveURL(/install=/);
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("button", { name: /^Hello agent/ })).toHaveCount(
    0,
  );
});

test("the For humans page shows how sharing works, described for screen readers", async ({
  page,
}) => {
  await page.goto("/docs");
  await expect(
    page.getByRole("heading", { name: "How sharing works" }),
  ).toBeVisible();
  const flow = page.getByRole("img", { name: /^How sharing works/ });
  await expect(flow).toBeVisible();
  await expect(flow).toContainText("Apps can ask for this");
  await expect(flow).toContainText("Allow once");
  await expect(flow).toContainText("Nothing sent");
  await expect(
    page.getByText("It’s delivered with your next message"),
  ).toBeVisible();
});

test("on a phone, the docs Menu button opens the page list and closes after picking one", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/docs/first-app");
  const nav = page.getByRole("navigation", { name: "Docs" });
  await expect(nav).toBeHidden();
  await page.getByText("Menu", { exact: true }).click();
  await nav.getByRole("link", { name: "Overview" }).click();
  await expect(page).toHaveURL(/\/docs$/);
  await expect(nav).toBeHidden();
  await page.getByText("Menu", { exact: true }).click();
  await expect(nav.getByRole("link", { name: "Overview" })).toHaveAttribute(
    "aria-current",
    "page",
  );
});
