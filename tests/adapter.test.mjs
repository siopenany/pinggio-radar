import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import test from "node:test";
import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import { Pinggio } from "@pinggio/radar";
import { createWorkspaceServer } from "../mcp/server.mjs";

const data = JSON.parse(
  readFileSync(new URL("../examples/workspace.json", import.meta.url), "utf8"),
);
const fake = "adapter-fixture-only";
async function connected(t) {
  const server = createWorkspaceServer(new Pinggio(fake));
  const client = new Client({
    name: "offline-adapter-tests",
    version: "1.0.0",
  });
  const [a, b] = InMemoryTransport.createLinkedPair();
  t.after(async () => {
    await client.close();
    await server.close();
  });
  await server.connect(a);
  await client.connect(b);
  return client;
}

test("the local adapter maps all eight read tools to an explicit single SDK GET each", async (t) => {
  const cases = [
    [
      "list_monitors",
      { limit: 1 },
      "monitors",
      data.monitors,
      { data: data.monitors.slice(0, 1), total: 2, nextOffset: 1 },
    ],
    [
      "list_matches",
      { monitor: data.monitors[0].id, platform: "Reddit", offset: 1 },
      "matches?monitor=" + data.monitors[0].id + "&platform=Reddit",
      [data.matches[0], data.matches[3]],
      { data: [data.matches[3]], total: 2 },
    ],
    [
      "get_match",
      { id: data.matches[0].key },
      "matches/launches%2Freddit%3A41",
      data.matches[0],
    ],
    ["get_insights", {}, "insights", data.insights],
    ["get_run", { id: "sample-run-1" }, "runs/sample-run-1", data.runs[0]],
    ["get_usage", {}, "usage", data.usage],
    ["get_balance", {}, "balance", data.balance],
    [
      "estimate_scan",
      { monitor_id: data.monitors[0].id, platform: "Reddit" },
      "quotes?monitor_id=" + data.monitors[0].id + "&platform=Reddit",
      data.estimates[0],
    ],
  ];
  const requests = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    const row = cases[requests.length];
    requests.push([url, init.method, init.headers.Authorization]);
    return Response.json({ data: row[3] });
  });
  const client = await connected(t);
  assert.equal((await client.listTools()).tools.length, 8);
  assert.equal(requests.length, 0);
  for (const [name, args, path, response, expected] of cases) {
    const result = await client.callTool({ name, arguments: args });
    assert.deepEqual(requests.at(-1), [
      "https://pinggio.com/v1/" + path,
      "GET",
      "Bearer " + fake,
    ]);
    assert.deepEqual(result.structuredContent, expected ?? { data: response });
    assert.equal(JSON.stringify(result).includes(fake), false);
  }
  assert.equal(requests.length, 8);
});

test("the local adapter rejects extra inputs before a read and hides failed response content", async (t) => {
  const f = t.mock.method(
    globalThis,
    "fetch",
    async () => new Response(fake, { status: 401 }),
  );
  const client = await connected(t);
  const invalid = await client.callTool({
    name: "get_usage",
    arguments: { surprise: 1 },
  });
  assert.equal(invalid.isError, true);
  assert.equal(f.mock.callCount(), 0);
  const failed = await client.callTool({ name: "get_usage", arguments: {} });
  assert.equal(failed.isError, true);
  assert.equal(JSON.stringify(failed).includes(fake), false);
  assert.equal(f.mock.callCount(), 1);
});

test("live stdio without credentials stops instead of returning sample data", () => {
  const child = spawnSync(process.execPath, ["mcp/stdio.mjs", "--live"], {
    env: { PATH: process.env.PATH },
    encoding: "utf8",
    timeout: 5000,
  });
  assert.equal(child.status, 1);
  assert.match(child.stderr, /PINGGIO_WORKSPACE_KEY/);
  assert.equal(child.stdout, "");
});
