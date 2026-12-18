// Runs inside the widget's sandboxed frame. A standard MCP Apps view.
// #region widget-script
import { App } from "@modelcontextprotocol/ext-apps";

const list = document.getElementById("list")!;
const app = new App(
  { name: "todo-list", version: "1.0.0" },
  {},
  { autoResize: true },
);

app.ontoolresult = (result) => {
  const { todos = [] } = (result.structuredContent ?? {}) as {
    todos?: { text: string }[];
  };
  list.replaceChildren(
    ...todos.map((t) =>
      Object.assign(document.createElement("li"), { textContent: t.text }),
    ),
  );
};

await app.connect();
// #endregion widget-script
