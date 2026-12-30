import test from "node:test";
import assert from "node:assert/strict";
import {
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
} from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { createWorkspaceServer } from "../mcp/server.mjs";
import { withRadar } from "../mcp/client.mjs";
import { firstScan } from "../examples/first-scan.mjs";

const demo = JSON.parse(
  readFileSync(new URL("../examples/workspace.json", import.meta.url)),
);
const quote = demo.estimates[0];
const radar = {
  ...demo.monitors[0],
  query: "Notion alternatives",
  name: "Notion alternatives",
  version: quote.version,
};
const oldKey = "only-a-fixture";
const post = { ...demo.matches[0], score: 0 };

function walkthrough(t) {
  const folder = mkdtempSync(join(tmpdir(), "radar-first-"));
  const logs = [],
    confirmations = [],
    writes = [],
    reads = [];
  const operations = new Map();
  const remote = {
    actionsEnabled: true,
    monitors: [],
    listMonitors() {
      return remote.monitors;
    },
    getBalance: () => demo.balance,
    createRadar(input) {
      remote.monitors.push(radar);
      return record("create_radar", input, {
        status: "complete",
        monitor_id: radar.id,
        credits: 0,
      });
    },
    runScan(input) {
      return record("run_scan", input, {
        status: "pending",
        monitor_id: radar.id,
      });
    },
    estimateScan: () => quote,
    getOperation: (id) => operations.get(id),
    getRun: (id) => demo.runs.find((r) => r.id === id),
    listMatches: () => [demo.matches[2], post],
    getMatch: (id) => (id === post.key ? post : undefined),
  };
  function record(action, input, order) {
    const id = input.idempotency_key;
    assert.equal(readFileSync(join(folder, action), "utf8"), id);
    assert.equal(statSync(join(folder, action)).mode & 0o077, 0);
    assert(!operations.has(id));
    writes.push({ action, input });
    const result = { action, operation_id: id, ...order };
    operations.set(id, result);
    return result;
  }
  const handler = createMcpHandler(() =>
    createWorkspaceServer(remote, { allowActions: true }),
  );
  process.env.PINGGIO_WORKSPACE_KEY = oldKey;
  t.after(() => {
    delete process.env.PINGGIO_WORKSPACE_KEY;
    rmSync(folder, { recursive: true, force: true });
  });
  t.mock.method(globalThis, "fetch", async (input, options) => {
    const req = new Request(input, options);
    const msg = await req.clone().json();
    if (msg.method === "tools/call") reads.push(msg.params);
    return handler.fetch(req);
  });
  const run = (accept = () => true, allowActions = true) =>
    withRadar(
      (client) =>
        firstScan(client, {
          folder,
          log: (s) => logs.push(s),
          approve: (label, phrase) => {
            confirmations.push(phrase);
            return accept(phrase);
          },
        }),
      { live: true, allowActions },
    );
  return {
    folder,
    logs,
    confirmations,
    writes,
    reads,
    remote,
    operations,
    run,
  };
}

test("first-scan is fictional by default and rejects --allow-actions alone", () => {
  for (const args of [[], ["--allow-actions"]]) {
    const p = spawnSync(
      process.execPath,
      ["examples/first-scan.mjs", ...args],
      {
        env: { PINGGIO_WORKSPACE_KEY: oldKey },
        encoding: "utf8",
      },
    );
    assert.equal(p.status, args.length);
    assert.match(
      p.stdout + p.stderr,
      args.length ? /requires --live/ : /Offline · fictional/,
    );
    assert.doesNotMatch(p.stdout + p.stderr, /only-a-fixture/);
  }
});

test("empty workspace to one approved scan, pending receipt and exact original result", async (t) => {
  const {
    run,
    folder,
    reads,
    remote,
    writes,
    logs,
    confirmations,
    operations,
  } = walkthrough(t);
  await run(undefined, false);
  assert.deepEqual(writes, []);
  assert.deepEqual(confirmations, []);
  assert.match(logs.join(" "), /No matching radar/);
  await run();
  assert.deepEqual(confirmations, ["SAVE", "SCAN Reddit 10"]);
  assert.deepEqual(
    writes.map((e) => e.action),
    ["create_radar", "run_scan"],
  );
  const id = writes[1].input.idempotency_key;
  assert.deepEqual(writes[1].input, {
    ...quote,
    idempotency_key: id,
    confirm: true,
  });
  assert.deepEqual(writes[0].input.platforms, ["Reddit"]);
  assert.equal(remote.monitors.length, 1);
  assert.deepEqual(readdirSync(folder).sort(), ["create_radar", "run_scan"]);
  reads.length = 0;
  await run();
  assert.deepEqual(
    reads.map((x) => [x.name, x.arguments]),
    [["get_run", { kind: "operation", id }]],
  );
  Object.assign(operations.get(id), {
    status: "complete",
    run_id: demo.runs[0].id,
    credits: 10,
  });
  reads.length = 0;
  await run(undefined, false);
  assert.deepEqual(
    reads.map((x) => x.name),
    ["get_run", "get_run", "get_match"],
  );
  assert.equal(reads[2].arguments.id, post.key);
  assert.match(logs.join("\n"), /Settled · 10 credits/);
  assert.match(logs.join("\n"), /score 0 · "Moving off/);
  assert.equal(writes.length, 2);
  assert.equal(confirmations.length, 2);
  assert(!logs.join("\n").includes(oldKey));
});

test("cancel, save for free, resume with a new quote and check a shortfall before scanning", async (t) => {
  const { run, remote, writes, logs, confirmations } = walkthrough(t);
  await run(() => false);
  assert.equal(writes.length, 0);
  await run((p) => p === "SAVE");
  assert.equal(writes.length, 1);
  remote.getBalance = () => ({ available: 3, held: 37 });
  await run();
  assert.equal(writes.length, 1);
  assert.match(
    logs.join(" "),
    /10 credits.*3 available.*https:\/\/pinggio.com\/#usage/,
  );
  remote.getBalance = () => demo.balance;
  for (const override of [
    { max_credits: null },
    { monitor_id: demo.monitors[1].id },
    { version: 2 },
    { platform: "X" },
  ]) {
    remote.estimateScan = () => ({ ...quote, ...override });
    await run();
  }
  assert.deepEqual(confirmations, ["SAVE", "SAVE", "SCAN Reddit 10"]);
  remote.estimateScan = () => ({ ...quote, max_credits: 12.5 });
  await run((p) => p === "SCAN Reddit 12.5");
  assert.equal(writes.length, 2);
  assert.equal(writes[1].input.max_credits, 12.5);
});

test("reuse a matching radar, refuse ambiguous targets, and never resubmit after a lost response", async (t) => {
  const { run, remote, writes, reads, confirmations } = walkthrough(t);
  for (const monitors of [
    [radar, radar],
    [{ ...radar, query: "other" }],
    Array(101).fill(radar),
  ]) {
    remote.monitors = monitors;
    await run();
  }
  assert.equal(confirmations.length, 0);
  remote.monitors = [radar];
  const accept = remote.runScan;
  remote.runScan = (input) => {
    accept(input);
    throw new Error("private response body");
  };
  await assert.rejects(run(), /original UUID/);
  assert.equal(writes.length, 1);
  assert.equal(writes[0].action, "run_scan");
  reads.length = 0;
  await run();
  assert.equal(reads.length, 1);
  assert.equal(reads[0].arguments.id, writes[0].input.idempotency_key);
  assert.equal(writes.length, 1);
});

test("an empty scan stays empty even when the radar has older matches", async (t) => {
  const { run, remote, reads, writes, operations, logs } = walkthrough(t);
  remote.monitors = [radar];
  await run();
  const id = writes[0].input.idempotency_key;
  Object.assign(operations.get(id), {
    status: "complete",
    run_id: demo.runs[0].id,
    credits: 0,
  });
  remote.getRun = () => ({ ...demo.runs[0], fresh: 0, ids: [], cost: 0 });
  reads.length = 0;
  await run();
  assert.deepEqual(
    reads.map((entry) => entry.name),
    ["get_run", "get_run"],
  );
  assert.match(logs.join(" "), /Settled · 0 credits.*No new posts/);
  assert.equal(writes.length, 1);
});

test("two simultaneous approvals cannot submit the same scan twice", async (t) => {
  const { run, remote, writes } = walkthrough(t);
  remote.monitors = [radar];
  const approvals = [];
  function approve() {
    return new Promise((resolve) => {
      approvals.push(resolve);
      if (approvals.length === 2) approvals.forEach((accept) => accept(true));
    });
  }
  const submitted = await Promise.allSettled([run(approve), run(approve)]);
  assert.equal(writes.length, 1);
  assert.equal(submitted.filter((x) => x.status === "fulfilled").length, 1);
  assert.equal(
    submitted.find((x) => x.status === "rejected").reason.code,
    "EEXIST",
  );
});
