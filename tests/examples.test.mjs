import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";

function run(...args) {
  return execFileSync(process.execPath, args, {
    encoding: "utf8",
    env: {
      PATH: process.env.PATH,
      PINGGIO_WORKSPACE_KEY: "example-key-should-stay-unused",
    },
  });
}

test("default brief needs no credentials and shows the quoted request with its source", () => {
  const text = run("examples/brief.mjs");
  assert.match(text, /fictional workspace/);
  assert.match(text, /5 posts · 4 scored · 1 preview · 0 unscored/);
  assert.match(text, /Preview · Comparing documentation search/);
  assert.match(text, /https:\/\/posts.example\/x\/59/);
  assert.match(text, /We need a changelog with private updates/);
  assert.match(text, /https:\/\/posts.example\/reddit\/41/);
  assert.doesNotMatch(text, /example-key/);
});

test("filters recognize an empty result and a zero score", () => {
  const reddit = run(
    "examples/brief.mjs",
    "--monitor",
    "7085fc01-5c27-4604-ad4f-b8d51b8694af",
    "--platform",
    "Reddit",
  );
  assert.match(reddit, /2 posts · 2 scored/);
  assert.match(reddit, /\n0  Reddit/);
  const empty = run(
    "examples/brief.mjs",
    "--monitor",
    "4ef62e68-dc28-46ae-81aa-f4bf607a8762",
    "--platform",
    "Reddit",
  );
  assert.match(empty, /No saved posts/);
});

test("MCP setup templates use environment references", () => {
  const read = (name) => readFileSync(join("mcp/config", name), "utf8");
  for (const [file, variable] of [
    ["cursor.json", "env:PINGGIO_WORKSPACE_KEY"],
    ["claude-code.json", "PINGGIO_WORKSPACE_KEY"],
  ]) {
    const { pinggio: cfg } = JSON.parse(read(file)).mcpServers;
    assert.equal(cfg.url, "https://pinggio.com/mcp");
    assert.equal(cfg.headers.Authorization, "Bearer $" + "{" + variable + "}");
  }
  assert.match(
    read("codex.toml"),
    /bearer_token_env_var = "PINGGIO_WORKSPACE_KEY"/,
  );
});

test("all fixture quotes are grounded and all sources are fictional", () => {
  const { matches, monitors } = JSON.parse(
    readFileSync("examples/workspace.json", "utf8"),
  );
  for (const match of matches) {
    assert.equal(new URL(match.url).hostname, "posts.example");
    assert.ok(
      monitors.some(
        (m) =>
          m.id === match.monitor &&
          m.sources.some((s) => s.platform === match.platform),
      ),
    );
    if (match.evidence) assert.ok(match.body.includes(match.evidence));
  }
});
