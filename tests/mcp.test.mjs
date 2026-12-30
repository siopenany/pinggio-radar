import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { withRadar } from "../mcp/client.mjs";
import { createSampleServer } from "../mcp/server.mjs";

const load = (path) =>
  JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
const manifest = load("../spec/mcp.json");
const data = load("../examples/workspace.json");
const expected = manifest.tools.map((t) => t.name).sort();
delete process.env.PINGGIO_WORKSPACE_KEY;

test("offline stdio serves all eight read-only tools from the sample", async (t) => {
  process.env.PINGGIO_WORKSPACE_KEY = "offline-is-the-default";
  const f = t.mock.method(globalThis, "fetch", async () => {
    throw new Error("Unexpected network");
  });
  await withRadar(async ({ names, read }) => {
    assert.equal(names.length, 8);
    assert.deepEqual([...names].sort(), expected);
    assert.ok(
      manifest.readOnly &&
        manifest.tools.every(
          (t) =>
            t.annotations.readOnlyHint === true &&
            !t.annotations.destructiveHint,
        ),
    );
    assert.deepEqual((await read("list_monitors")).data, data.monitors);
    const page = await read("list_matches", { platform: "Reddit", limit: 1 });
    assert.equal(page.total, 2);
    assert.equal(page.sample, true);
    const last = await read("list_matches", {
      platform: "Reddit",
      limit: 1,
      offset: page.nextOffset,
    });
    assert.equal(last.data[0].score, 0);
    assert.equal(last.nextOffset, undefined);
    assert.equal(
      (
        await read("list_matches", {
          monitor: data.monitors[1].id,
          platform: "Reddit",
        })
      ).total,
      0,
    );
    assert.deepEqual(
      (await read("get_match", { id: page.data[0].key })).data,
      data.matches[0],
    );
    assert.deepEqual(
      (await read("get_run", { id: data.runs[0].id })).data,
      data.runs[0],
    );
    assert.deepEqual((await read("get_usage")).data, data.usage);
    assert.deepEqual((await read("get_balance")).data, data.balance);
    assert.deepEqual(
      (
        await read("estimate_scan", {
          monitor_id: data.monitors[0].id,
          platform: "Reddit",
        })
      ).data,
      data.estimates[0],
    );
    assert.deepEqual((await read("get_insights")).data, data.insights);
  });
  delete process.env.PINGGIO_WORKSPACE_KEY;
  assert.equal(f.mock.callCount(), 0);
});

test("rejects an unexpected tool, extra arguments, invalid pages and missing records", async () => {
  await withRadar(async ({ read }) => {
    await assert.rejects(read("create_scan"), /Unknown/);
    await assert.rejects(read("list_matches", { limit: 101 }));
    await assert.rejects(read("list_matches", { limit: 0 }));
    await assert.rejects(read("list_matches", { arbitrary: "value" }));
    await assert.rejects(read("get_run", { id: "absent" }));
    await assert.rejects(read("get_match", { id: "" }));
  });
});

test("an initialization-based MCP client can also open the local sample", async () => {
  const client = new Client({ name: "fixture-test", version: "1.0.0" });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: ["mcp/stdio.mjs"],
    env: {},
  });
  try {
    await client.connect(transport);
    assert.deepEqual(
      (await client.listTools()).tools.map((t) => t.name).sort(),
      expected,
    );
  } finally {
    await client.close();
  }
});

test("hosted mode requires an explicit boolean and a key", async () => {
  delete process.env.PINGGIO_WORKSPACE_KEY;
  await assert.rejects(
    withRadar(() => {}, { live: "false" }),
    /boolean/,
  );
  await assert.rejects(
    withRadar(() => {}, { live: true }),
    /PINGGIO_WORKSPACE_KEY/,
  );
});

test("Streamable HTTP stays on the published URL, with an in-memory MCP handler", async (t) => {
  const handler = createMcpHandler(createSampleServer);
  const requests = [];
  const fake = "workspace-fixture-only";
  process.env.PINGGIO_WORKSPACE_KEY = fake;
  t.after(() => {
    delete process.env.PINGGIO_WORKSPACE_KEY;
  });
  t.mock.method(globalThis, "fetch", async (input, init) => {
    const request = new Request(input, init);
    assert.equal(request.url, "https://pinggio.com/mcp");
    assert.equal(request.method, "POST");
    assert.equal(request.redirect, "error");
    assert.equal(request.headers.get("authorization"), "Bearer " + fake);
    assert.equal(
      request.headers.get("mcp-protocol-version"),
      manifest.protocolVersions[0],
    );
    const payload = await request.clone().json();
    assert.equal(JSON.stringify(payload).includes(fake), false);
    requests.push(payload.method);
    return handler.fetch(request);
  });
  await withRadar(
    async ({ read }) => {
      assert.deepEqual(requests, ["server/discover", "tools/list"]);
      const result = await read("list_matches", {
        monitor: data.monitors[1].id,
      });
      assert.equal(result.total, 2);
    },
    { live: true },
  );
  assert.deepEqual(requests, ["server/discover", "tools/list", "tools/call"]);
});
