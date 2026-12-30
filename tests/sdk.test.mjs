import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Pinggio, PinggioError, scoreState } from "@pinggio/radar";

const load = (path) =>
  JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
const data = load("../examples/workspace.json");
const spec = load("../spec/openapi.json");
const fake = "local-fixture-only";
const api = new Pinggio(fake);

test("an opaque preview is never a numeric lead, even with a high placeholder score", async (t) => {
  const id = data.monitors[0].id;
  const preview = { ...data.matches.at(-1), score: 99, body: "Original text" };
  const unscored = { key: "other", title: "No saved score" };
  const rows = [preview, { ...preview, score: 0 }, data.matches[3], unscored];
  assert.deepEqual(rows.map(scoreState), [
    "preview",
    "preview",
    "scored",
    "unscored",
  ]);
  for (const value of [null, false, "0", NaN, Infinity])
    assert.equal(scoreState({ score: value }), "unscored");
  const replies = [
    rows,
    preview,
    { operation_id: id, status: "complete", match: preview },
  ];
  const http = t.mock.method(globalThis, "fetch", async () =>
    Response.json({ data: replies.shift() }),
  );
  const list = await api.listMatches();
  assert.equal(list[2].score, 0);
  assert.deepEqual(list[3], unscored);
  for (const post of [
    list[0],
    list[1],
    await api.getMatch(preview.key),
    (await api.getOperation(id)).match,
  ]) {
    assert(!Object.hasOwn(post, "score"));
    assert.equal(post.body, preview.body);
    assert.equal(post.url, preview.url);
    assert.equal(scoreState(post), "preview");
  }
  assert.equal(http.mock.callCount(), 3);
});

test("SDK reads each published operation exactly once and preserves the envelope's data", async (t) => {
  const cases = [
    ["list_monitors", () => api.listMonitors(), data.monitors, "/v1/monitors"],
    [
      "list_matches",
      () =>
        api.listMatches({ monitor: "team & tools", platform: "Hacker News" }),
      data.matches,
      "/v1/matches?monitor=team+%26+tools&platform=Hacker+News",
    ],
    [
      "get_match",
      () => api.getMatch("a/文?#%"),
      data.matches[0],
      "/v1/matches/a%2F%E6%96%87%3F%23%25",
    ],
    ["get_insights", () => api.getInsights(), data.insights, "/v1/insights"],
    ["list_runs", () => api.listRuns(), data.runs, "/v1/runs"],
    ["get_run", () => api.getRun("r/3"), data.runs[0], "/v1/runs/r%2F3"],
    ["get_usage", () => api.getUsage(), data.usage, "/v1/usage"],
    ["get_balance", () => api.getBalance(), data.balance, "/v1/balance"],
    [
      "estimate_scan",
      () => api.estimateScan(data.monitors[0].id, "Hacker News"),
      data.estimates[1],
      "/v1/quotes?monitor_id=" + data.monitors[0].id + "&platform=Hacker+News",
    ],
    [
      "get_operation",
      () => api.getOperation("35182ca9-f982-46c3-b122-7e9107217f36"),
      {
        operation_id: "35182ca9-f982-46c3-b122-7e9107217f36",
        status: "pending",
      },
      "/v1/operations/35182ca9-f982-46c3-b122-7e9107217f36",
    ],
  ];
  assert.deepEqual(
    Object.values(spec.paths)
      .map((p) => {
        assert.deepEqual(Object.keys(p), ["get"]);
        return p.get.operationId;
      })
      .sort(),
    cases.map((c) => c[0]).sort(),
  );

  let i = 0;
  const request = t.mock.method(globalThis, "fetch", async (url, init) => {
    const [, , value, path] = cases[i++];
    assert.equal(url, "https://pinggio.com" + path);
    assert.equal(init.method, "GET");
    assert.equal(init.redirect, "error");
    assert.equal(init.credentials, "omit");
    assert.equal(init.headers.Authorization, "Bearer " + fake);
    assert.equal(init.body, undefined);
    assert.equal(init.headers["Cache-Control"], "no-store");
    return Response.json({ data: value });
  });
  for (const [, run, expected] of cases)
    assert.deepEqual(await run(), expected);
  assert.equal(request.mock.callCount(), cases.length);
});

test("reads an empty list without trying another endpoint", async (t) => {
  const f = t.mock.method(globalThis, "fetch", async () =>
    Response.json({ data: [] }),
  );
  assert.deepEqual(await api.listMatches(), []);
  assert.equal(f.mock.callCount(), 1);
});

test("unscored, zero scores and optional attributes are distinct", async (t) => {
  const hits = [
    { ...data.matches[3], extra: "forward compatible" },
    data.matches[4],
  ];
  t.mock.method(globalThis, "fetch", async () => Response.json({ data: hits }));
  const [zero, preview] = await api.listMatches();
  assert.equal(zero.score, 0);
  assert.equal(zero.extra, "forward compatible");
  assert.equal(preview.score, undefined);
});

test("key and identifier checks happen before any network call", (t) => {
  const f = t.mock.method(globalThis, "fetch", () => {
    throw Error("Unexpected call");
  });
  assert.equal(JSON.stringify(api), "{}");
  for (const key of ["", " ", "a b", "a\nb"])
    assert.throws(() => new Pinggio(key), TypeError);
  for (const id of [".", "..", " "])
    assert.throws(() => api.getMatch(id), TypeError);
  assert.throws(() => api.listMatches({ monitor: "" }), TypeError);
  assert.throws(() => new Pinggio(fake, { timeoutMs: 0 }), RangeError);
  assert.equal(f.mock.callCount(), 0);
});

test("environment use is explicit", () => {
  delete process.env.PINGGIO_WORKSPACE_KEY;
  assert.throws(() => Pinggio.fromEnv(), /PINGGIO_WORKSPACE_KEY/);
  process.env.PINGGIO_WORKSPACE_KEY = fake;
  assert.ok(Pinggio.fromEnv() instanceof Pinggio);
  delete process.env.PINGGIO_WORKSPACE_KEY;
});

for (const status of [401, 403, 404, 429, 503]) {
  test("sanitizes HTTP " + status + " and never retries", async (t) => {
    const f = t.mock.method(
      globalThis,
      "fetch",
      async () =>
        new Response(fake, { status, headers: { "Retry-After": "20" } }),
    );
    await assert.rejects(
      api.listRuns(),
      (e) =>
        e instanceof PinggioError &&
        e.status === status &&
        e.retryAfter === "20" &&
        !String(e).includes(fake),
    );
    assert.equal(f.mock.callCount(), 1);
  });
}

test("does not echo transport or malformed response data", async (t) => {
  const responses = [
    null,
    new Response(fake),
    Response.json({ key: fake }),
    Response.json({ data: {} }),
  ];
  t.mock.method(globalThis, "fetch", async () => {
    const r = responses.shift();
    if (!r) throw new Error(fake);
    return r;
  });
  for (let i = 0; i < 4; i++)
    await assert.rejects(
      api.listMatches(),
      (e) => e instanceof PinggioError && !String(e).includes(fake),
    );
});

test("deadline covers reading a slow body", async (t) => {
  t.mock.method(globalThis, "fetch", async (_, init) => ({
    ok: true,
    status: 200,
    json: () =>
      new Promise((_, fail) => {
        const timer = setTimeout(() => fail(Error("slow")), 2000);
        init.signal.addEventListener(
          "abort",
          () => {
            clearTimeout(timer);
            fail(Error("cancelled"));
          },
          { once: true },
        );
      }),
  }));
  await assert.rejects(
    new Pinggio(fake, { timeoutMs: 10 }).getUsage(),
    /timed out/,
  );
});
