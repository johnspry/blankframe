import { afterEach, describe, expect, it, vi } from "vitest";

// The hosted demo bakes its services' host in at build time; these load the
// modules fresh with that setting.
async function load(host?: string) {
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_BF_APPS_HOST", host ?? "");
  const apps = await import("@/lib/host/demo-apps");
  const install = await import("@/lib/host/install");
  return { ...apps, ...install };
}

afterEach(() => vi.unstubAllEnvs());

describe("hosted demo", () => {
  it("uses localhost addresses when no host is set", async () => {
    const { DEMO_APPS, HOSTED_DEMO } = await load();
    expect(HOSTED_DEMO).toBe(false);
    expect(DEMO_APPS[0].url).toBe("localhost:4004");
  });

  it("points the demo apps at the public host, each on its own port", async () => {
    const { DEMO_APPS, HOSTED_DEMO } = await load("demo.example");
    expect(HOSTED_DEMO).toBe(true);
    expect(DEMO_APPS.map((a) => a.url)).toContain("demo.example:4006");
  });

  it("refuses to install anything but its own services", async () => {
    const { discover } = await load("demo.example");
    const fetchImpl = vi.fn() as unknown as typeof fetch;
    await expect(discover("other.example", fetchImpl)).rejects.toThrow(
      /only runs its own demo services/,
    );
    await expect(discover("demo.example:9999", fetchImpl)).rejects.toThrow(
      /only runs its own demo services/,
    );
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
