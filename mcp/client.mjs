import { z } from "zod";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  Client,
  StreamableHTTPClientTransport,
  UnauthorizedError,
} from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import {
  cleanReceipt,
  keyGuidance,
  safeGuidance,
  workspaceKey,
} from "../sdk/typescript/src/guidance.js";
import { cleanMatch } from "../sdk/typescript/src/scores.js";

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

export const actionSetup =
  "This workspace key needs Radar actions. Check Allow Radar actions through REST and MCP and the daily limit at https://pinggio.com/#integrations. Check pending operations before rotating your key.";

// Discovery describes the key. Only an explicit local opt-in enables act().
function grantedTools(tools) {
  return actions.filter((name) => {
    const entries = tools.filter((t) => t.name === name);
    return (
      entries.length === 1 && entries[0].annotations?.readOnlyHint === false
    );
  });
}

function connectTransport(live) {
  if (!live) {
    return new StdioClientTransport({
      command: process.execPath,
      args: [fileURLToPath(new URL("stdio.mjs", import.meta.url))],
      env: {},
    });
  }

  const key = workspaceKey(process.env.PINGGIO_WORKSPACE_KEY);
  return new StreamableHTTPClientTransport(new URL("https://pinggio.com/mcp"), {
    authProvider: { token: async () => key },
    requestInit: { redirect: "error", credentials: "omit" },
  });
}

function clientError(error, action) {
  const hint =
    error instanceof UnauthorizedError || error?.status === 401
      ? keyGuidance("invalid_key")
      : safeGuidance(error?.guidance, action?.max_credits);
  const fallback = action
    ? "Check the original UUID with get_run (kind=operation). Do not submit again."
    : "Could not read Pinggio. Check your connection and workspace permissions.";
  const message = hint
    ? hint.message +
      (action && hint.code !== "insufficient_credits" ? "\n" + fallback : "")
    : action
      ? "Action not confirmed. " + fallback
      : fallback;
  return Object.assign(new Error(message), {
    ...(hint && { guidance: hint }),
    ...(action && { operationId: action.idempotency_key }),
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
    { name: "pinggio-radar", version: "0.3.0" },
    { versionNegotiation: { mode: { pin: manifest.protocolVersions[0] } } },
  );
  try {
    let tools;
    try {
      await client.connect(transport);
      ({ tools } = await client.listTools());
    } catch (error) {
      throw clientError(error);
    }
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
    const grantedActions = grantedTools(tools);
    const schemas = new Map();
    if (allowActions) {
      for (const name of actions) {
        const definition = manifest.actionTools.find((t) => t.name === name);
        if (!definition || !grantedActions.includes(name))
          throw new Error(actionSetup);
        schemas.set(name, z.fromJSONSchema(definition.inputSchema));
      }
    }
    return await callback({
      names: [...safe],
      grantedActions,
      canEnableActions: grantedActions.length === actions.length,
      ...(allowActions && {
        actionNames: [...actions],
        async act(name, args) {
          const validated = schemas.get(name)?.safeParse(args);
          if (!validated?.success)
            throw new TypeError("Invalid action, approval or UUID.");
          // A dropped connection may follow a successful commit. Never submit twice.
          let result;
          try {
            result = await client.callTool({
              name,
              arguments: validated.data,
            });
          } catch (error) {
            throw clientError(error, validated.data);
          }
          const payload = result.structuredContent;
          if (result.isError) throw clientError(payload, validated.data);
          if (
            payload?.data?.action !== name ||
            !payload.data.status ||
            payload.data.operation_id !==
              validated.data.idempotency_key.toLowerCase()
          )
            throw clientError(undefined, validated.data);
          cleanReceipt(payload.data, validated.data.max_credits);
          return payload;
        },
      }),
      async read(name, args = {}) {
        if (!safe.has(name)) throw new Error("Unknown Pinggio read.");
        let result;
        try {
          result = await client.callTool({ name, arguments: args });
        } catch (error) {
          throw clientError(error);
        }
        if (result.isError) throw clientError(result.structuredContent);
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
        if (name === "get_run" && args.kind === "operation")
          cleanReceipt(payload.data);
        if (name === "list_matches") payload.data.forEach(cleanMatch);
        if (name === "get_match") cleanMatch(payload.data);
        return payload;
      },
    });
  } finally {
    await client.close();
  }
}
