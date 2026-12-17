"use client";
// The demo layer: labels and suggestions that explain the proof of concept while
// people try it. It's read from each service's card, so it can't drift from what
// the service really is, and it can be turned off in the menu.

import { DEMO_APPS, demoAppId } from "@/lib/host/demo-apps";
import { useHost, useHostState } from "./use-host";

const LEVELS: Record<number, string> = {
  0: "BlankFrame draws the chat. The service sends text.",
  1: "BlankFrame draws the chat. The service adds its own cards.",
  2: "The service draws the whole screen.",
};

const ANNOTATION = "bg-amber-300 text-black";

function useActive() {
  const { apps, activeAppId } = useHostState();
  return apps.find((a) => a.id === activeAppId);
}

/** Top right, and always there, so the demo layer can be turned back on. */
export function DemoToggle() {
  const host = useHost();
  const { settings } = useHostState();
  const on = settings.demoGuides;
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label="Demo"
      data-demo="toggle"
      className={`absolute top-4 right-4 z-20 flex items-center gap-2 rounded-full py-1 pr-1.5 pl-3 text-[13px] leading-tight font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black ${ANNOTATION}`}
      onClick={() => void host.setSettings({ demoGuides: !on })}
    >
      Demo
      <span
        aria-hidden
        className={`relative h-4 w-7 rounded-full ${on ? "bg-black" : "bg-black/30"}`}
      >
        <span
          className={`absolute top-0.5 size-3 rounded-full bg-amber-300 transition-[left] ${on ? "left-3.5" : "left-0.5"}`}
        />
      </span>
    </button>
  );
}

/** Top of the screen: what level of service this is. */
export function LevelBadge() {
  const active = useActive();
  const { settings } = useHostState();
  if (!settings.demoGuides || !active) return null;
  const level = active.descriptor.level;
  return (
    <p
      data-demo="level"
      className={`absolute top-4 left-1/2 z-20 max-w-[calc(100%-13rem)] -translate-x-1/2 rounded-full px-3 py-1 text-center text-[13px] leading-tight ${ANNOTATION}`}
    >
      <strong className="font-semibold">Level {level}.</strong>{" "}
      <span className="hidden sm:inline">{LEVELS[level]}</span>
    </p>
  );
}

/** Pointing at the input bar: whose AI gets the message. */
export function AiPointer({ pointsDown }: { pointsDown: boolean }) {
  const active = useActive();
  const { settings } = useHostState();
  if (!settings.demoGuides) return null;
  const agent =
    settings.assistantModel === "mock:scripted"
      ? "your agent (scripted demo)"
      : `your agent (${settings.assistantModel})`;
  const model = active?.descriptor.models[0]?.model;
  const text = !active
    ? `Messages go to ${agent}.`
    : active.descriptor.mode === "app-hosted"
      ? `Messages go to ${active.descriptor.name}'s own AI${model ? ` (${model})` : ""}, not your agent.`
      : `Messages go to ${agent}, with tools from ${active.descriptor.name}.`;
  return (
    <p
      data-demo="ai"
      className={`relative ml-5 self-start rounded-lg px-2.5 py-1 text-[13px] leading-tight ${ANNOTATION}`}
    >
      {text}
      {pointsDown && (
        <span
          aria-hidden
          className="absolute -bottom-1.5 left-4 size-3 rotate-45 bg-amber-300"
        />
      )}
    </p>
  );
}

export interface Suggestion {
  label: string;
  text: string;
}

export interface SuggestionGroup {
  label: string;
  items: Suggestion[];
}

/**
 * Things to try, narrowed by what's been typed. Part of the input bar, not the
 * demo layer: they show with Demo off too. Every demo app is always listed.
 */
export function useSuggestions(typed: string): SuggestionGroup[] {
  const host = useHost();
  const { apps, activeAppId } = useHostState();
  const active = useActive();

  const others = apps
    .filter((a) => a.id !== activeAppId)
    .map((a) => ({
      label: `Open ${a.descriptor.name}`,
      text: `open ${a.descriptor.name}`,
    }));
  const toAdd = DEMO_APPS.filter(
    (d) => !apps.some((a) => a.id === demoAppId(d)),
  ).map((d) => ({ label: `Add ${d.name}`, text: d.url }));
  const forService = (host.inputConfigFor(activeAppId).suggestions ?? []).map(
    (s) => ({ label: s, text: s }),
  );
  const groups = [
    { label: `To ${active?.descriptor.name}`, items: active ? forService : [] },
    { label: "Switch app", items: [...others, ...toAdd] },
    {
      label: "To BlankFrame",
      items: active
        ? [
            {
              label: `What can ${active.descriptor.name} see?`,
              text: `what can ${active.descriptor.name} see`,
            },
          ]
        : [],
    },
  ];

  const query = typed.trim().toLowerCase();
  return groups
    .map((g) => ({
      ...g,
      items: g.items.filter(
        (i) =>
          !query ||
          i.label.toLowerCase().includes(query) ||
          i.text.toLowerCase().includes(query),
      ),
    }))
    .filter((g) => g.items.length > 0);
}

/** Opens from the input bar. Picking one goes through the real router, like anything typed. */
export function SuggestionList({
  groups,
  highlighted,
  opensDown,
  onPick,
}: {
  groups: SuggestionGroup[];
  highlighted?: Suggestion;
  opensDown: boolean;
  onPick: (text: string) => void;
}) {
  return (
    <div
      id="bf-suggestions"
      role="listbox"
      aria-label="Suggestions"
      data-demo="suggestions"
      // Keeps focus in the input, which closes this list when it's lost.
      onMouseDown={(e) => e.preventDefault()}
      className={`absolute inset-x-0 z-10 max-h-[min(62vh,420px)] overflow-auto rounded-2xl border border-black/10 bg-white p-1.5 text-black shadow-xl ${opensDown ? "top-full mt-2" : "bottom-full mb-2"}`}
    >
      {groups.map((g) => (
        <div key={g.label} role="group" aria-label={g.label}>
          <p
            aria-hidden
            className="px-2.5 pt-2 pb-0.5 text-xs font-medium text-neutral-600"
          >
            {g.label}
          </p>
          {g.items.map((s) => (
            <button
              key={s.label}
              type="button"
              role="option"
              aria-selected={s === highlighted}
              tabIndex={-1}
              className={`block min-h-9 w-full rounded-lg px-2.5 py-1.5 text-left text-sm hover:bg-neutral-100 ${s === highlighted ? "bg-neutral-200" : ""}`}
              onClick={() => onPick(s.text)}
            >
              {s.label}
            </button>
          ))}
        </div>
      ))}
    </div>
  );
}
