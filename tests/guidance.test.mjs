import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { createMcpHandler } from "@modelcontextprotocol/server";
import {
  Pinggio,
  PinggioError,
  PinggioKeyError,
  creditGuidance,
} from "@pinggio/radar";
import { createWorkspaceServer } from "../mcp/server.mjs";
import { withRadar } from "../mcp/client.mjs";

const keys = "https://pinggio.com/#integrations";
const usage = "https://pinggio.com/#usage";
const fake = "fixture-only-key";
const untrusted = "https://example.invalid/" + fake;
const fixture = JSON.parse(
  readFileSync(new URL("../examples/workspace.json", import.meta.url)),
);
const quote = fixture.estimates[0];
const required = quote.max_credits;
const short = (amount = required) => ({
  code: "insufficient_credits",
  required_credits: amount,
  available_credits: 3,
  url: untrusted,
  message: fake,
});
const forbidden = /fixture-only-key|example\.invalid/;
const sdk = () => new Pinggio(fake, { allowActions: true });
const scan = () => ({ ...quote, confirm: true, idempotency_key: randomUUID() });
const live = { live: true, allowActions: true };

test("live entry points explain setup without a key, network, or stack trace", () => {
  for (const file of [
    "examples/brief.mjs",
    "examples/first-scan.mjs",
    "examples/quote.mjs",
    "mcp/check.mjs",
    "mcp/stdio.mjs",
  ]) {
    const p = spawnSync(process.execPath, [file, "--live"], {
      env: {},
      encoding: "utf8",
      timeout: 10000,
    });
    assert.equal(p.status, 1, file);
    assert(p.stderr.includes(keys), file);
    assert.match(p.stderr, /PINGGIO_WORKSPACE_KEY/);
    assert.doesNotMatch(p.stderr, /at file:|#usage/);
    assert.equal(p.stdout, "");
  }
});

test("offline quote explains the shortfall only when relevant", () => {
  for (const low of [false, true]) {
    const p = spawnSync(
      process.execPath,
      ["examples/quote.mjs", ...(low ? ["--low-balance"] : [])],
      {
        env: {},
        encoding: "utf8",
        timeout: 10000,
      },
    );
    assert.equal(p.status, 0);
    assert.match(p.stdout, /No scan requested\. No credits spent\./);
    assert.equal(p.stdout.includes(usage), low);
    assert(!p.stdout.includes(keys));
    if (low)
      assert(p.stdout.includes(required + " credits. You have 3 available"));
  }
});

test("quote example reads only the price and spendable balance, stopping on a rejected key", async (t) => {
  const argv = process.argv,
    status = process.exitCode;
  const env = process.env.PINGGIO_WORKSPACE_KEY;
  t.after(() => {
    process.argv = argv;
    process.exitCode = status;
    if (env === undefined) delete process.env.PINGGIO_WORKSPACE_KEY;
    else process.env.PINGGIO_WORKSPACE_KEY = env;
  });
  process.env.PINGGIO_WORKSPACE_KEY = fake;
  process.argv = [
    process.execPath,
    "quote.mjs",
    "--live",
    "--monitor",
    quote.monitor_id,
    "--platform",
    quote.platform,
  ];
  const calls = [],
    lines = [];
  let unauthorized = false;
  for (const method of ["log", "error"])
    t.mock.method(console, method, (s) => lines.push(s));
  t.mock.method(globalThis, "fetch", async (input, options) => {
    const url = new URL(input);
    calls.push([options.method, url.pathname]);
    if (unauthorized) return new Response(fake, { status: 401 });
    return Response.json({
      data: url.pathname === "/v1/quotes" ? quote : { available: 3, held: 2 },
    });
  });
  await import("../examples/quote.mjs?low");
  assert.deepEqual(calls, [
    ["GET", "/v1/quotes"],
    ["GET", "/v1/balance"],
  ]);
  assert(lines.join("\n").includes(usage));
  assert.match(lines.join("\n"), /3 available/);
  calls.length = 0;
  lines.length = 0;
  unauthorized = true;
  await import("../examples/quote.mjs?unauthorized");
  assert.equal(process.exitCode, 1);
  assert.deepEqual(calls, [["GET", "/v1/quotes"]]);
  assert(lines.join("\n").includes(keys));
  assert.doesNotMatch(lines.join("\n"), forbidden);
});

test("each standalone skill and guide includes the two first-party destinations", () => {
  const skills = readdirSync("skills", { withFileTypes: true }).filter((d) =>
    d.isDirectory(),
  );
  assert(skills.length >= 3);
  for (const file of [
    "README.md",
    "README.zh-CN.md",
    "examples/README.md",
    "mcp/README.md",
    "sdk/python/README.md",
    "sdk/typescript/README.md",
    ...skills.map((d) => "skills/" + d.name + "/SKILL.md"),
  ]) {
    const content = readFileSync(file, "utf8");
    for (const url of [keys, usage])
      assert(content.includes(url), file + " is missing " + url);
  }
});

test("configuration and authorization errors never echo keys or suggest buying credits", async (t) => {
  const network = t.mock.method(globalThis, "fetch", async () =>
    Response.json(
      { error: fake, guidance: short() },
      { status: 401, headers: { "Retry-After": fake } },
    ),
  );
  for (const [key, code] of [
    ["", "missing_key"],
    [fake + "\n", "invalid_key"],
  ]) {
    assert.throws(
      () => new Pinggio(key),
      (e) => {
        assert(e instanceof PinggioKeyError);
        assert.equal(e.guidance.code, code);
        assert.equal(e.guidance.url, keys);
        assert.doesNotMatch(e.message, forbidden);
        return true;
      },
    );
  }
  assert.equal(network.mock.callCount(), 0);
  const input = scan();
  await assert.rejects(sdk().runScan(input), (e) => {
    assert(e instanceof PinggioError);
    assert.equal(e.status, 401);
    assert.equal(e.guidance.code, "invalid_key");
    assert.equal(e.guidance.url, keys);
    assert.equal(e.operationId, input.idempotency_key);
    assert.doesNotMatch(e.message + JSON.stringify(e), forbidden);
    return true;
  });
  assert.equal(network.mock.callCount(), 1);
});

test("a shortfall must match the authorized price and be strictly below it", async (t) => {
  for (const pair of [
    [0, 0],
    [5, 5],
    [10, 11],
    [10, NaN],
    [Infinity, 0],
    [10, -1],
    [5.25, 1],
    [5, "0"],
    [true, 0],
  ]) {
    assert.equal(creditGuidance(...pair), undefined);
  }
  assert.equal(creditGuidance(5.5, 0).url, usage);
  const requests = [];
  let code, hint;
  t.mock.method(globalThis, "fetch", async (_, { method }) => {
    requests.push(method);
    return Response.json({ error: fake, guidance: hint }, { status: code });
  });
  for (const [status, proposed, prompt] of [
    [400, short(), true],
    [402, short(), true],
    [400, short(required + 1), false],
    [400, { ...short(), code: "daily_limit" }, false],
    [400, undefined, false],
    [403, short(), false],
    [429, short(), false],
    [409, short(), false],
    [503, short(), false],
  ]) {
    code = status;
    hint = proposed;
    const id = randomUUID();
    await assert.rejects(
      sdk().analyzePost({
        id: fixture.matches[0].key,
        idempotency_key: id,
        confirm: true,
        max_credits: required,
      }),
      (e) => {
        assert.equal(e.operationId, id);
        assert.equal(e.message.includes(usage), prompt);
        if (status === 403) assert(e.message.includes(keys));
        assert.deepEqual(
          e.guidance,
          prompt ? creditGuidance(required, 3) : undefined,
        );
        assert.doesNotMatch(e.message + JSON.stringify(e), forbidden);
        return true;
      },
    );
  }
  code = 402;
  hint = short();
  await assert.rejects(sdk().getBalance(), (e) => !e.guidance);
  assert.deepEqual(requests, [...Array(9).fill("POST"), "GET"]);
});

test("terminal scan receipts carry a safe link, subsequent status reads never submit", async (t) => {
  const input = scan();
  const calls = [];
  const data = {
    operation_id: input.idempotency_key,
    action: "run_scan",
    status: "failed",
    credits: 0,
    guidance: short(),
  };
  t.mock.method(globalThis, "fetch", async (_, { method }) => {
    calls.push(method);
    return Response.json({ data });
  });
  const client = sdk();
  const result = await client.runScan(input);
  assert.deepEqual(result.guidance, creditGuidance(required, 3));
  assert.deepEqual(await client.getOperation(input.idempotency_key), result);
  for (const [status, credits] of [
    ["pending", 0],
    ["failed", required],
    ["complete", 0],
  ]) {
    Object.assign(data, { status, credits });
    assert.equal(
      (await client.getOperation(input.idempotency_key)).guidance,
      undefined,
    );
  }
  assert.deepEqual(calls, ["POST", "GET", "GET", "GET", "GET"]);
});

test("MCP rejects an expired key at connection without retry or callback", async (t) => {
  process.env.PINGGIO_WORKSPACE_KEY = fake;
  t.after(() => {
    delete process.env.PINGGIO_WORKSPACE_KEY;
  });
  const net = t.mock.method(
    globalThis,
    "fetch",
    async () => new Response(fake, { status: 401 }),
  );
  await assert.rejects(
    withRadar(() => assert.fail("unauthorized"), live),
    (e) => {
      assert.equal(e.guidance.code, "invalid_key");
      assert(e.message.includes(keys));
      assert.doesNotMatch(e.message, forbidden);
      return true;
    },
  );
  assert.equal(net.mock.callCount(), 1);
});

test("a key revoked after MCP discovery never causes a second submission", async (t) => {
  process.env.PINGGIO_WORKSPACE_KEY = fake;
  t.after(() => {
    delete process.env.PINGGIO_WORKSPACE_KEY;
  });
  const hosted = createMcpHandler(() =>
    createWorkspaceServer(sdk(), { allowActions: true }),
  );
  const input = scan();
  let attempted = 0;
  t.mock.method(globalThis, "fetch", async (url, opts) => {
    const request = new Request(url, opts);
    if (request.headers.get("mcp-name") === "run_scan") {
      attempted++;
      return new Response(fake, {
        status: 401,
        headers: { "WWW-Authenticate": "Bearer" },
      });
    }
    assert.equal(new URL(request.url).pathname, "/mcp");
    return hosted.fetch(request);
  });
  await assert.rejects(
    withRadar(({ act }) => act("run_scan", input), live),
    (e) => {
      assert.equal(e.operationId, input.idempotency_key);
      assert.equal(e.guidance?.code, "invalid_key");
      assert(e.message.includes(keys));
      assert.match(e.message, /Do not submit again/);
      assert.doesNotMatch(e.message, forbidden);
      return true;
    },
  );
  assert.equal(attempted, 1);
});

test("MCP adapter and client propagate shortfalls and retain the authorized UUID", async (t) => {
  process.env.PINGGIO_WORKSPACE_KEY = fake;
  t.after(() => {
    delete process.env.PINGGIO_WORKSPACE_KEY;
  });
  const calls = [];
  const remote = {
    actionsEnabled: true,
    runScan(a) {
      calls.push(a.idempotency_key);
      return {
        operation_id: a.idempotency_key,
        action: "run_scan",
        status: "failed",
        credits: 0,
        guidance: short(),
      };
    },
    analyzePost(a) {
      calls.push(a.idempotency_key);
      throw Object.assign(new Error(fake), { guidance: short() });
    },
  };
  const hosted = createMcpHandler(() =>
    createWorkspaceServer(remote, { allowActions: true }),
  );
  t.mock.method(globalThis, "fetch", async (input, init) =>
    hosted.fetch(new Request(input, init)),
  );
  const order = scan(),
    id = randomUUID();
  await withRadar(async ({ act }) => {
    const answer = await act("run_scan", order);
    assert.deepEqual(answer.data.guidance, creditGuidance(required, 3));
    await assert.rejects(
      act("analyze_post", {
        id: fixture.matches[0].key,
        max_credits: required,
        confirm: true,
        idempotency_key: id,
      }),
      (e) => {
        assert.deepEqual(e.guidance, creditGuidance(required, 3));
        assert.equal(e.operationId, id);
        assert.doesNotMatch(e.message, forbidden);
        return true;
      },
    );
  }, live);
  assert.deepEqual(calls, [order.idempotency_key, id]);
});
