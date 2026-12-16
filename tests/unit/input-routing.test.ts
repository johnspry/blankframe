import { describe, expect, it } from "vitest";
import { contrast, sanitiseInputConfig } from "@/lib/bf/input-config";
import { routeInput } from "@/lib/host/router";

const ctx = {
  activeAppId: "http://localhost:4004",
  activeName: "Night Deck",
  appNames: ["Night Deck", "Calendar", "Trip planner", "Notes"],
};

describe("routeInput", () => {
  it.each([
    "faster",
    "play something",
    "delete everything",
    "start 15 minutes",
    "show my notes",
    "note: buy milk",
    "/list_todos",
    "open the second deck",
    "close the curtains",
  ])("sends %j to the service on screen", (text) => {
    expect(routeInput(text, ctx)).toEqual({
      to: "service",
      appId: ctx.activeAppId,
      text,
    });
  });

  it.each([
    ["open calendar", "open calendar"],
    ["switch to trip planner", "open trip planner"],
    ["go back to the deck", "open deck"],
    ["open notes and show my notes", "open notes and show my notes"],
    ["close", "close Night Deck"],
    ["close this", "close Night Deck"],
    ["what can this app see", "what can Night Deck see"],
    ["make the browser pink", "make the browser pink"],
    ["send this to my calendar", "send this to my calendar"],
    ["trips.example", "install trips.example"],
    ["add localhost:4001", "install localhost:4001"],
  ])("sends %j to the agent", (text, expected) => {
    expect(routeInput(text, ctx)).toEqual({ to: "agent", text: expected });
  });

  it("sends everything to the agent when nothing is open", () => {
    expect(routeInput("hello", { appNames: ctx.appNames })).toEqual({
      to: "agent",
      text: "hello",
    });
  });

  it("doesn't hand a service's own name back to the agent as a transfer", () => {
    expect(routeInput("send this to night deck", ctx).to).toBe("service");
  });
});

describe("sanitiseInputConfig", () => {
  it("keeps valid placement, width, placeholder and theme", () => {
    const config = {
      placement: { x: "right", y: "top" },
      width: 420,
      placeholder: "Ask",
      theme: {
        background: "#ffffff",
        foreground: "#111111",
        accent: "#2563eb",
        accentForeground: "#ffffff",
        radius: 8,
      },
    };
    expect(sanitiseInputConfig(config)).toEqual(config);
  });

  it("can't make the bar too small or too wide", () => {
    expect(sanitiseInputConfig({ width: 0 }).width).toBe(320);
    expect(sanitiseInputConfig({ width: 99999 }).width).toBe(960);
  });

  it("refuses colours that would make the bar unreadable", () => {
    expect(
      sanitiseInputConfig({
        theme: { background: "#ffffff", foreground: "#fefefe" },
      }).theme,
    ).toBeUndefined();
    expect(
      sanitiseInputConfig({
        theme: { background: "transparent", foreground: "#000000" },
      }).theme,
    ).toBeUndefined();
    expect(contrast("#000000", "#ffffff")).toBeCloseTo(21);
  });

  it("ignores anything that could hide the bar", () => {
    expect(
      sanitiseInputConfig({
        hidden: true,
        placement: { x: "offscreen", y: "nowhere" },
        opacity: 0,
      }),
    ).toEqual({});
    expect(sanitiseInputConfig(null)).toEqual({});
  });
});
