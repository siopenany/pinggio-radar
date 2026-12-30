import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  Client,
  StreamableHTTPClientTransport,
} from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";

const manifest = JSON.parse(
  readFileSync(new URL("../spec/mcp.json", import.meta.url), "utf8"),
);
const allowed = new Set([
  "list_monitors",
  "list_matches",
  "get_match",
  "get_insights",
  "get_run",
  "get_usage",
]);

function connectTransport(live) {
  if (!live) {
    return new StdioClientTransport({
      command: process.execPath,
      args: [fileURLToPath(new URL("stdio.mjs", import.meta.url))],
      env: {},
    });
  }

  const key = process.env.PINGGIO_WORKSPACE_KEY;
  if (!key || !/^[\x21-\x7e]+$/.test(key)) {
    throw new Error("Set PINGGIO_WORKSPACE_KEY for --live.");
  }
  return new StreamableHTTPClientTransport(new URL("https://pinggio.com/mcp"), {
    authProvider: { token: async () => key },
    requestInit: { redirect: "error", credentials: "omit" },
  });
}

/** The callback only receives the six documented reads. The connection closes on return. */
export async function withRadar(callback, { live = false } = {}) {
  if (typeof live !== "boolean") throw new TypeError("live must be a boolean");
  const transport = connectTransport(live);
  const client = new Client(
    { name: "pinggio-radar", version: "0.1.0" },
    { versionNegotiation: { mode: { pin: manifest.protocolVersions[0] } } },
  );
  try {
    await client.connect(transport);
    const { tools } = await client.listTools();
    const safe = new Set(
      tools
        .filter(
          (t) =>
            allowed.has(t.name) &&
            t.annotations?.readOnlyHint === true &&
            t.annotations?.destructiveHint === false,
        )
        .map((t) => t.name),
    );
    if (safe.size !== allowed.size)
      throw new Error("Missing read-only Pinggio tools.");
    return await callback({
      names: [...safe],
      async read(name, args = {}) {
        if (!safe.has(name)) throw new Error("Unknown Pinggio read.");
        const result = await client.callTool({ name, arguments: args });
        if (result.isError)
          throw new Error("Pinggio could not read the requested record.");
        const payload = result.structuredContent;
        if (!payload || !Object.hasOwn(payload, "data"))
          throw new Error("Missing Pinggio result.");
        return payload;
      },
    });
  } finally {
    await client.close();
  }
}
