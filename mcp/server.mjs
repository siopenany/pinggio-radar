import { readFileSync } from "node:fs";
import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { cleanReceipt, safeGuidance } from "../sdk/typescript/src/guidance.js";
import { cleanMatch } from "../sdk/typescript/src/scores.js";

const json = (file) =>
  JSON.parse(readFileSync(new URL(file, import.meta.url), "utf8"));
const { tools, actionTools } = json("../spec/mcp.json");

function page(rows, { offset = 0, limit = 25 }) {
  const data = rows.slice(offset, offset + limit);
  const end = offset + data.length;
  return {
    data,
    total: rows.length,
    ...(end < rows.length ? { nextOffset: end } : {}),
  };
}

function failure(text, guidance) {
  return {
    isError: true,
    content: [{ type: "text", text }],
    ...(guidance && { structuredContent: { guidance } }),
  };
}

// Capability names are pinned here, independent of the discovery document.
// One invocation maps to one SDK call, including operation status reads.
function createServer(client, sample, allowActions = false) {
  const handlers = {
    list_monitors: async (args) => page(await client.listMonitors(), args),
    list_matches: async ({ monitor, platform, ...args }) =>
      page(await client.listMatches({ monitor, platform }), args),
    get_match: async ({ id }) => ({ data: await client.getMatch(id) }),
    get_insights: async () => ({ data: await client.getInsights() }),
    get_run: async ({ id, kind }) => ({
      data:
        kind === "operation"
          ? await client.getOperation(id)
          : await client.getRun(id),
    }),
    get_balance: async () => ({ data: await client.getBalance() }),
    estimate_scan: async ({ monitor_id, platform }) => ({
      data: await client.estimateScan(monitor_id, platform),
    }),
    get_usage: async () => ({ data: await client.getUsage() }),
  };
  const writes = {
    create_radar: (args) => client.createRadar(args),
    run_scan: (args) => client.runScan(args),
    analyze_post: (args) => client.analyzePost(args),
    draft_reply: (args) => client.draftReply(args),
  };
  const server = new McpServer(
    {
      name: sample ? "pinggio-radar-sample" : "pinggio-radar",
      version: "0.3.0",
    },
    { capabilities: { tools: {} } },
  );
  const catalog = allowActions ? [...tools, ...actionTools] : tools;
  for (const {
    name,
    title,
    description,
    inputSchema,
    annotations,
  } of catalog) {
    const action = Object.hasOwn(writes, name);
    if (
      action
        ? !allowActions || annotations?.readOnlyHint !== false
        : !Object.hasOwn(handlers, name) ||
          annotations?.readOnlyHint !== true ||
          annotations.destructiveHint !== false
    ) {
      throw new Error("Unsupported tool in the Pinggio manifest.");
    }
    server.registerTool(
      name,
      {
        title,
        description: (sample ? "Fictional data. " : "") + description,
        annotations,
        inputSchema: z.fromJSONSchema(inputSchema),
      },
      async (args) => {
        try {
          const result = action
            ? { data: await writes[name](args) }
            : await handlers[name](args);
          if (result.data === undefined)
            return failure("No record in the fictional workspace.");
          if (name === "list_matches") result.data.forEach(cleanMatch);
          if (name === "get_match") cleanMatch(result.data);
          if (action || (name === "get_run" && args.kind === "operation"))
            cleanReceipt(result.data, args.max_credits);
          const structuredContent = sample
            ? { ...result, sample: true }
            : result;
          return {
            structuredContent,
            content: [
              { type: "text", text: JSON.stringify(structuredContent) },
            ],
          };
        } catch (error) {
          const hint = safeGuidance(
            error?.guidance,
            action ? args.max_credits : undefined,
          );
          if (hint) {
            const check =
              action && hint.code !== "insufficient_credits"
                ? "\nCheck the original UUID with get_run (kind=operation). Do not submit again."
                : "";
            return failure(hint.message + check, hint);
          }
          return failure(
            action
              ? "Action not confirmed. Check the original UUID with get_run (kind=operation). Do not submit again."
              : "Could not read the saved record. Check the key and identifier.",
          );
        }
      },
    );
  }
  return server;
}

export function createSampleServer() {
  const data = json("../examples/workspace.json");
  return createServer(
    {
      listMonitors: () => data.monitors,
      listMatches: ({ monitor, platform }) =>
        data.matches.filter(
          (post) =>
            (!monitor || post.monitor === monitor) &&
            (!platform || post.platform === platform),
        ),
      getMatch: (key) => data.matches.find((post) => post.key === key),
      getInsights: () => data.insights,
      getRun: (id) => data.runs.find((run) => run.id === id),
      getUsage: () => data.usage,
      getBalance: () => data.balance,
      getOperation: () => undefined,
      estimateScan: (id, platform) =>
        data.estimates.find(
          (q) => q.monitor_id === id && q.platform === platform,
        ),
    },
    true,
  );
}

export function createWorkspaceServer(client, { allowActions = false } = {}) {
  if (
    typeof allowActions !== "boolean" ||
    (allowActions && client.actionsEnabled !== true)
  )
    throw new TypeError("An action-enabled client is required.");
  return createServer(client, false, allowActions);
}
