# Standards versions (checked 2026-12-08)

Per spec §4.1. Each entry was checked against the installed package's own types and a local probe, not secondary sources.

| Standard | Package | Protocol version | Notes checked |
|---|---|---|---|
| **AG-UI** | `@ag-ui/core`, `@ag-ui/client`, `@ag-ui/encoder` 1.0.5 | `PROTOCOL_VERSION = "1.0"` | Interrupts end a run with `RUN_FINISHED.outcome = { type: "interrupt", interrupts: Interrupt[] }`. The next run answers them with `RunAgentInput.resume: ResumeEntry[]` (`{ interruptId, status: "resolved" \| "cancelled", payload? }`). `RunAgentInput.context: { description, value }[]`. Audio input is `AudioPart` (`{ type: "audio", source: { type: "data", value, mimeType } }`). |
| **A2A** | `@a2a-js/sdk` 1.3.0 | `A2A_PROTOCOL_VERSION = "1.0"` (v0.3 compat available) | Agent Card at `.well-known/agent-card.json`. v1.0 card uses `supportedInterfaces: [{ url, protocolBinding: "JSONRPC" \| "HTTP+JSON", protocolVersion }]` instead of `url`. Extensions: `capabilities.extensions[]` (`{ uri, description, required, params }`). **Card signatures:** `signatures: [{ protected, signature, header? }]` (JWS). JSON-RPC streaming method: `SendStreamingMessage`. Each SSE `result` is a `StreamResponse`: one of `task`, `message`, `statusUpdate`, `artifactUpdate`. Parts: `{ text }` / `{ data }` / `{ url }` / `{ raw }` plus `mediaType`. Roles: `ROLE_USER` / `ROLE_AGENT`. Task states: `TASK_STATE_*`, interrupt = `TASK_STATE_INPUT_REQUIRED`. Header: `A2A-Version: 1.0`. |
| **MCP** | `@modelcontextprotocol/client`, `/server`, `/core` 2.5.0 | (SDK negotiates) | Streamable HTTP via `WebStandardStreamableHTTPServerTransport.handleRequest(Request)`. Probe passed: tools, structured content, resources. |
| **MCP Apps** | `@modelcontextprotocol/ext-apps` 2.0.4 | `LATEST_PROTOCOL_VERSION = "2026-01-26"` | `App` / `AppBridge` / `PostMessageTransport`. Resource MIME type `text/html;profile=mcp-app`. Tool link: `_meta.ui.resourceUri`. **Custom `bf/*` requests and notifications work in both directions** through `setRequestHandler(method, { params }, handler)` / `request()` / `notification()`. Probe passed. The `bf` extensions are advertised under `appCapabilities.experimental.bf` / host `experimental.bf`. |
| **A2UI** | `@a2ui/react` 0.17.0 + `@a2ui/web_core` | Renders v0.9, v0.9.1 and **v1.0** | v1.0 messages: `{ version: "1.0", createSurface \| updateComponents \| updateDataModel }`. Basic catalog: `@a2ui/web_core/catalogs/basic/v1`. |
| **OIDC** | `jose` 6.3.1 | n/a | Mock OP: ES256 keys, JWKS, pairwise `sub`. |

The MCP v1 SDK (`@modelcontextprotocol/sdk`) is **not** used: `ext-apps` 2.x requires the v2 split packages.
