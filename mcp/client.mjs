import { z } from "zod";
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
  "get_balance",
  "estimate_scan",
]);
const actions = ["create_radar", "run_scan", "analyze_post", "draft_reply"];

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

/** Live writes require both explicit local opt-in and an authorized remote catalog. */
export async function withRadar(
  callback,
  { live = false, allowActions = false } = {},
) {
  if (typeof allowActions !== "boolean" || (allowActions && live !== true))
    throw new TypeError(
      "allowActions requires live: true and explicit boolean authorization.",
    );
  if (typeof live !== "boolean") throw new TypeError("live must be a boolean");
  const transport = connectTransport(live);
  const client = new Client(
    { name: "pinggio-radar", version: "0.2.0" },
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
    const schemas = new Map();
    if (allowActions) {
      for (const name of actions) {
        const definition = manifest.actionTools.find((t) => t.name === name);
        if (
          !definition ||
          !tools.some(
            (t) => t.name === name && t.annotations?.readOnlyHint === false,
          )
        )
          throw new Error("This workspace key needs Radar actions.");
        schemas.set(name, z.fromJSONSchema(definition.inputSchema));
      }
    }
    return await callback({
      names: [...safe],
      ...(allowActions && {
        actionNames: [...actions],
        async act(name, args) {
          const validated = schemas.get(name)?.safeParse(args);
          if (!validated?.success)
            throw new TypeError("Invalid action, approval or UUID.");
          // A dropped connection may follow a successful commit. Never submit twice.
          try {
            const result = await client.callTool({
              name,
              arguments: validated.data,
            });
            const payload = result.structuredContent;
            if (
              result.isError ||
              payload?.data?.action !== name ||
              !payload.data.status ||
              payload.data.operation_id !==
                validated.data.idempotency_key.toLowerCase()
            )
              throw new Error();
            return payload;
          } catch {
            throw new Error(
              "Action not confirmed. Check the original UUID with get_run (kind=operation). Do not submit again.",
            );
          }
        },
      }),
      async read(name, args = {}) {
        if (!safe.has(name)) throw new Error("Unknown Pinggio read.");
        const result = await client.callTool({ name, arguments: args });
        if (result.isError)
          throw new Error("Pinggio could not read the requested record.");
        const payload = result.structuredContent;
        if (!payload || !Object.hasOwn(payload, "data"))
          throw new Error("Missing Pinggio result.");
        if (
          name === "get_run" &&
          args.kind === "operation" &&
          (payload.data?.operation_id !== args.id?.toLowerCase() ||
            !payload.data?.status)
        )
          throw new Error(
            "Unexpected Pinggio receipt. Check the original UUID.",
          );
        return payload;
      },
    });
  } finally {
    await client.close();
  }
}
