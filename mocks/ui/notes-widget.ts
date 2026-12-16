// The Notes MCP Apps widget: a plain App, no BlankFrame SDK needed.
import { App } from "@modelcontextprotocol/ext-apps";

const list = document.getElementById("list")!;
const app = new App(
  { name: "notes-widget", version: "0.1.0" },
  {},
  { autoResize: true },
);
app.ontoolresult = (r) => {
  const notes =
    (r as { structuredContent?: { notes?: { text: string }[] } })
      .structuredContent?.notes ?? [];
  document.getElementById("count")!.textContent =
    `${notes.length} note${notes.length === 1 ? "" : "s"}`;
  list.replaceChildren(
    ...(notes.length ? notes : [{ text: "No notes yet" }]).map((n) => {
      const li = document.createElement("li");
      li.textContent = n.text;
      return li;
    }),
  );
};
void app.connect();
