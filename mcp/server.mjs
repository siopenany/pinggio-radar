import { readFileSync } from "node:fs";
import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";

const json = (file) =>
  JSON.parse(readFileSync(new URL(file, import.meta.url), "utf8"));
const { tools } = json("../spec/mcp.json");

function page(rows, { offset = 0, limit = 25 }) {
  const data = rows.slice(offset, offset + limit);
  const end = offset + data.length;
  return {
    data,
    total: rows.length,
    ...(end < rows.length ? { nextOffset: end } : {}),
  };
}

function failure(text) {
  return { isError: true, content: [{ type: "text", text }] };
}

// This local adapter only maps the six published tools to SDK reads.
// One tool invocation performs at most one GET. Pagination happens locally.
function createServer(client, sample) {
  const handlers = {
    list_monitors: async (args) => page(await client.listMonitors(), args),
    list_matches: async ({ monitor, platform, ...args }) =>
      page(await client.listMatches({ monitor, platform }), args),
    get_match: async ({ id }) => ({ data: await client.getMatch(id) }),
    get_insights: async () => ({ data: await client.getInsights() }),
    get_run: async ({ id }) => ({ data: await client.getRun(id) }),
    get_usage: async () => ({ data: await client.getUsage() }),
  };
  const server = new McpServer(
    {
      name: sample ? "pinggio-radar-sample" : "pinggio-radar",
      version: "0.1.0",
    },
    { capabilities: { tools: {} } },
  );
  for (const { name, title, description, inputSchema, annotations } of tools) {
    if (
      !Object.hasOwn(handlers, name) ||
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
          const result = await handlers[name](args);
          if (result.data === undefined)
            return failure("No record in the fictional workspace.");
          const structuredContent = sample
            ? { ...result, sample: true }
            : result;
          return {
            structuredContent,
            content: [
              { type: "text", text: JSON.stringify(structuredContent) },
            ],
          };
        } catch {
          return failure(
            "Could not read the saved record. Check the key and identifier.",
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
    },
    true,
  );
}

export function createWorkspaceServer(client) {
  return createServer(client, false);
}
