// Calendar's entry view. It runs in the host's sandboxed frame; the user's
// model calls the tools and every result arrives here.
import { connect } from "../../packages/sdk/src/index";
import { defineBlocks } from "../../packages/blocks/src/index";

interface CalEvent {
  title: string;
  start: string;
  end: string;
}

const $ = (id: string) => document.getElementById(id)!;
const pad = (n: number) => String(n).padStart(2, "0");
const iso = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fromIso = (s: string) => new Date(`${s}T00:00:00`);

let events: CalEvent[] = [];
let shown = new Date();
shown = new Date(shown.getFullYear(), shown.getMonth(), 1);

function renderMonth() {
  $("title").textContent = shown.toLocaleDateString(undefined, {
    month: "long",
    year: "numeric",
  });
  const today = iso(new Date());
  // Weeks start on Monday.
  const first = new Date(shown);
  first.setDate(1 - ((shown.getDay() + 6) % 7));
  const weeks = Math.ceil(
    (((shown.getDay() + 6) % 7) +
      new Date(shown.getFullYear(), shown.getMonth() + 1, 0).getDate()) /
      7,
  );
  const cells: HTMLElement[] = [];
  for (let i = 0; i < weeks * 7; i++) {
    const d = new Date(first);
    d.setDate(first.getDate() + i);
    const day = iso(d);
    const cell = document.createElement("div");
    cell.className = `day${d.getMonth() === shown.getMonth() ? "" : " out"}${day === today ? " today" : ""}`;
    const n = document.createElement("span");
    n.className = "n";
    n.textContent = String(d.getDate());
    cell.append(n);
    for (const e of events.filter((x) => x.start <= day && day <= x.end)) {
      const chip = document.createElement("span");
      chip.className = "chip";
      chip.textContent = e.title;
      cell.append(chip);
    }
    cells.push(cell);
  }
  $("grid").replaceChildren(...cells);
}

function renderAgenda() {
  if (!events.length) return;
  $("events").replaceChildren(
    ...[...events]
      .sort((a, b) => a.start.localeCompare(b.start))
      .map((e) => {
        const li = document.createElement("li");
        li.textContent = e.title;
        const t = document.createElement("time");
        t.textContent = `${e.start} → ${e.end}`;
        li.append(t);
        return li;
      }),
  );
}

function update(next: CalEvent[]) {
  const added = next.length > events.length ? next[next.length - 1] : undefined;
  events = next;
  // Show the month something was just added to.
  if (added && events.length) {
    const d = fromIso(added.start);
    shown = new Date(d.getFullYear(), d.getMonth(), 1);
  }
  renderMonth();
  renderAgenda();
}

const move = (months: number) => {
  shown = new Date(shown.getFullYear(), shown.getMonth() + months, 1);
  renderMonth();
};
$("prev").addEventListener("click", () => move(-1));
$("next").addEventListener("click", () => move(1));
$("today").addEventListener("click", () => {
  const now = new Date();
  shown = new Date(now.getFullYear(), now.getMonth(), 1);
  renderMonth();
});
renderMonth();

const client = await connect({ name: "calendar", version: "0.1.0" });
defineBlocks(client);

const soon = new Date();
soon.setDate(soon.getDate() + 5);
void client.input.configure({
  width: 320,
  placement: { x: "right" },
  placeholder: "Ask your calendar",
  suggestions: [`add Dentist on ${iso(soon)}`, "show my events"],
  theme: {
    background: "#ffffff",
    foreground: "#14213d",
    border: "#2563eb",
    accent: "#2563eb",
    accentForeground: "#ffffff",
    radius: 8,
  },
});
client.onToolResult((r) => {
  const ev = (r as { structuredContent?: { events?: CalEvent[] } })
    .structuredContent?.events;
  if (ev) update(ev);
});
try {
  const r = (await client.callTool("list_events")) as {
    structuredContent?: { events?: CalEvent[] };
  };
  // The first load shows this month, not the latest event's.
  events = r.structuredContent?.events ?? [];
  renderMonth();
  renderAgenda();
} catch {
  /* the host may not proxy tool calls yet */
}
