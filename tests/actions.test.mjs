import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { Pinggio, PinggioError } from "@pinggio/radar";
import { createWorkspaceServer, createSampleServer } from "../mcp/server.mjs";
import { withRadar } from "../mcp/client.mjs";

const sample = JSON.parse(
  readFileSync(new URL("../examples/workspace.json", import.meta.url), "utf8"),
);
const key = "fictional-actions-only";
const live = () => new Pinggio(key, { allowActions: true });
const post = { id: sample.matches[4].key, confirm: true };
const actions = [
  [
    "create_radar",
    "createRadar",
    "monitors",
    { name: "Release notes", query: "Need a changelog", platforms: ["Reddit"] },
  ],
  ["run_scan", "runScan", "checks", { ...sample.estimates[0], confirm: true }],
  [
    "analyze_post",
    "analyzePost",
    "analyses",
    { ...post, max_credits: sample.balance.prices.analyze_post },
  ],
  [
    "draft_reply",
    "draftReply",
    "replies",
    {
      ...post,
      max_credits: sample.balance.prices.draft_reply,
      tone: "Helpful",
      length: "Short",
    },
  ],
];
const receipt = (id, action) => ({
  operation_id: id,
  action,
  status: action === "create_radar" ? "complete" : "pending",
});
test("no write before local opt-in, a saved UUID and exact approval", async (t) => {
  const f = t.mock.method(globalThis, "fetch", async () => {
    throw Error("Unexpected network");
  });
  assert.throws(() => new Pinggio(key, { allowActions: "true" }), TypeError);
  const readonly = new Pinggio(key);
  assert(!readonly.actionsEnabled);
  const client = live();
  for (const [name, fn, , body] of actions) {
    await assert.rejects(
      readonly[fn]({ ...body, idempotency_key: randomUUID() }),
      /disabled/,
    );
    for (const id of ["invalid", "", undefined])
      await assert.rejects(
        client[fn]({ ...body, idempotency_key: id }),
        /UUID/,
      );
    if (name === "create_radar") continue;
    for (const override of [
      { confirm: false },
      { confirm: "true" },
      { confirm: undefined },
      { max_credits: null },
      { max_credits: -1 },
      { max_credits: 100001 },
      { max_credits: 0.25 },
      { max_credits: NaN },
      { max_credits: "10" },
    ])
      await assert.rejects(
        client[fn]({ ...body, idempotency_key: randomUUID(), ...override }),
        /Confirm/,
      );
  }
  assert.equal(f.mock.callCount(), 0);
});
test("each approved call sends exactly one POST and status only sends a GET", async (t) => {
  const client = live();
  for (const [name, fn, path, body] of actions) {
    const id = randomUUID();
    const requests = [];
    const f = t.mock.method(globalThis, "fetch", async (url, options) => {
      requests.push([url, options]);
      return Response.json(
        { data: receipt(id, name) },
        { status: options.method === "POST" ? 202 : 200 },
      );
    });
    const got = await client[fn]({ ...body, idempotency_key: id });
    assert.deepEqual(got, receipt(id, name));
    assert.deepEqual(await client.getOperation(id), got);
    f.mock.restore();
    assert.equal(requests.length, 2);
    const [[url, request], [status, read]] = requests;
    assert.equal(url, "https://pinggio.com/v1/" + path);
    assert.equal(request.method, "POST");
    assert.equal(request.redirect, "error");
    assert.equal(request.credentials, "omit");
    assert.equal(request.headers.Authorization, "Bearer " + key);
    assert.equal(request.headers["Idempotency-Key"], id);
    assert.deepEqual(JSON.parse(request.body), body);
    assert.equal(status, "https://pinggio.com/v1/operations/" + id);
    assert.equal(read.method, "GET");
    assert.equal(read.body, undefined);
    assert(!read.headers["Idempotency-Key"]);
  }
});
test("connection loss, inconsistent receipt and HTTP failures retain the original UUID and never retry", async (t) => {
  for (const reply of [
    () => {
      throw new Error(key);
    },
    () => new Response(key, { status: 409 }),
    () => new Response(key, { status: 429 }),
    () => new Response(key, { status: 503 }),
    () => new Response(key),
    () => Response.json({ data: receipt(randomUUID(), "run_scan") }),
  ]) {
    const f = t.mock.method(globalThis, "fetch", async () => reply());
    const id = randomUUID();
    await assert.rejects(
      live().runScan({ ...actions[1][3], idempotency_key: id }),
      (e) =>
        e instanceof PinggioError &&
        e.operationId === id &&
        !e.message.includes(key),
    );
    assert.equal(f.mock.callCount(), 1);
    f.mock.restore();
  }
});
test("reject a swapped receipt on submit and status lookup without resubmitting", async (t) => {
  const id = randomUUID();
  const client = live();
  const methods = [];
  t.mock.method(globalThis, "fetch", async (_, { method }) => {
    methods.push(method);
    return Response.json({
      data:
        method === "POST"
          ? receipt(id, "draft_reply")
          : receipt(randomUUID(), "run_scan"),
    });
  });
  const check = (e) => e instanceof PinggioError && e.operationId === id;
  await assert.rejects(
    client.runScan({ ...actions[1][3], idempotency_key: id }),
    check,
  );
  await assert.rejects(client.getOperation(id.toUpperCase()), check);
  assert.deepEqual(methods, ["POST", "GET"]);
});
async function connect(t, allow = false) {
  const server = createWorkspaceServer(live(), { allowActions: allow });
  const client = new Client({ name: "fixture", version: "1.0" });
  const [a, b] = InMemoryTransport.createLinkedPair();
  t.after(async () => {
    await client.close();
    await server.close();
  });
  await server.connect(a);
  await client.connect(b);
  return client;
}
test("stdio actions are opt-in even with an action-enabled SDK and they preserve the order UUID", async (t) => {
  const read = await connect(t);
  assert.equal((await read.listTools()).tools.length, 8);
  const calls = [];
  const f = t.mock.method(globalThis, "fetch", async (url, init) => {
    calls.push([url, init]);
    const header = init.headers["Idempotency-Key"];
    return Response.json({
      data: receipt(
        header ?? url.split("/").at(-1),
        actions.find((row) => url.endsWith("/" + row[2]))?.[0] ?? "run_scan",
      ),
    });
  });
  const client = await connect(t, true);
  const catalog = (await client.listTools()).tools;
  assert.equal(catalog.length, 12);
  assert.deepEqual(
    catalog
      .filter((x) => !x.annotations.readOnlyHint)
      .map((x) => x.name)
      .sort(),
    actions.map((x) => x[0]).sort(),
  );
  for (const [name, , , body] of actions) {
    if (name !== "create_radar") {
      const denied = await client.callTool({
        name,
        arguments: { ...body, idempotency_key: randomUUID(), confirm: false },
      });
      assert.equal(denied.isError, true);
    }
    const id = randomUUID();
    const out = await client.callTool({
      name,
      arguments: { ...body, idempotency_key: id },
    });
    assert.deepEqual(out.structuredContent?.data, receipt(id, name));
    assert.equal(calls.at(-1)[1].headers["Idempotency-Key"], id);
    const result = await client.callTool({
      name: "get_run",
      arguments: { kind: "operation", id },
    });
    assert.equal(result.structuredContent?.data.operation_id, id);
    assert.equal(calls.at(-1)[1].method, "GET");
  }
  assert.equal(f.mock.callCount(), 8);
});
test("a hosted action needs both an explicitly privileged catalog and opt-in, with no automatic resubmission", async (t) => {
  process.env.PINGGIO_WORKSPACE_KEY = key;
  t.after(() => {
    delete process.env.PINGGIO_WORKSPACE_KEY;
  });
  const orders = [];
  let hosted = createMcpHandler(createSampleServer);
  const remote = {
    actionsEnabled: true,
    runScan(a) {
      orders.push(a);
      return receipt(a.idempotency_key, "run_scan");
    },
  };
  t.mock.method(globalThis, "fetch", async (input, init) =>
    hosted.fetch(new Request(input, init)),
  );
  await assert.rejects(
    withRadar(() => {}, { allowActions: true }),
    /requires/,
  );
  await assert.rejects(
    withRadar(() => {}, { live: true, allowActions: true }),
    /needs Radar/,
  );
  hosted = createMcpHandler(() =>
    createWorkspaceServer(remote, { allowActions: true }),
  );
  await withRadar(
    async (session) => {
      assert.equal(session.act, undefined);
      assert.equal(session.actionNames, undefined);
      assert.equal(session.canEnableActions, true);
      assert.deepEqual(
        session.grantedActions.slice().sort(),
        actions.map(([name]) => name).sort(),
      );
      await assert.rejects(session.read("run_scan", {}), /Unknown/);
    },
    { live: true },
  );
  const args = { ...actions[1][3], idempotency_key: randomUUID() };
  await withRadar(
    async ({ act, actionNames }) => {
      assert.equal(actionNames.length, 4);
      await assert.rejects(
        act("run_scan", { ...args, confirm: false }),
        /Invalid action/,
      );
      await assert.rejects(act("other", args), /Invalid action/);
      assert.equal(orders.length, 0);
      const reply = await act("run_scan", args);
      assert.deepEqual(reply.data, receipt(args.idempotency_key, "run_scan"));
    },
    { live: true, allowActions: true },
  );
  assert.deepEqual(orders, [args]);
});

test("hosted MCP never resubmits an accepted scan when its response is lost or rejected", async (t) => {
  const previous = process.env.PINGGIO_WORKSPACE_KEY;
  process.env.PINGGIO_WORKSPACE_KEY = key;
  t.after(() => {
    if (previous === undefined) delete process.env.PINGGIO_WORKSPACE_KEY;
    else process.env.PINGGIO_WORKSPACE_KEY = previous;
  });
  for (const status of [0, 307, 401, 403, 404, 409, 429, 500, 503]) {
    const order = { ...actions[1][3], idempotency_key: randomUUID() };
    const received = [];
    const workspace = {
      actionsEnabled: true,
      runScan(input) {
        received.push(input);
        return receipt(input.idempotency_key, "run_scan");
      },
    };
    const hosted = createMcpHandler(() =>
      createWorkspaceServer(workspace, { allowActions: true }),
    );
    const mock = t.mock.method(globalThis, "fetch", async (input, init) => {
      const request = new Request(input, init);
      assert.equal(request.url, "https://pinggio.com/mcp");
      const result = await hosted.fetch(request);
      if (request.headers.get("mcp-name") !== "run_scan") return result;
      if (status === 0) throw new Error("Lost response");
      return new Response(key, { status });
    });
    await withRadar(
      async ({ act }) => {
        await assert.rejects(
          act("run_scan", order),
          (e) =>
            e.message.includes("original UUID") && !e.message.includes(key),
        );
      },
      { live: true, allowActions: true },
    );
    mock.mock.restore();
    assert.deepEqual(received, [order]);
  }
});
