// One walkthrough per checkout. Only the two operation UUIDs are saved.
import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import {
  creditGuidance,
  safeGuidance,
  workspaceKey,
} from "../sdk/typescript/src/guidance.js";
import { scoreState } from "../sdk/typescript/src/scores.js";

const topic = "Notion alternatives";
const platform = "Reddit";
const state = fileURLToPath(new URL("../.local/first-scan/", import.meta.url));
const statusCommand = "node examples/first-scan.mjs --live";

function saved(folder, name) {
  try {
    const id = readFileSync(join(folder, name), "utf8");
    if (
      !/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/.test(
        id,
      )
    )
      throw new Error("Check the local receipt file.");
    return id;
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
}

async function submit({ act }, folder, name, input, log) {
  const id = randomUUID();
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  // Exclusive creation also prevents two terminals from submitting the same step.
  writeFileSync(join(folder, name), id, {
    flag: "wx",
    mode: 0o600,
    flush: true,
  });
  log(`${name} · ${id} · Check status with ${statusCommand}`);
  return (await act(name, { ...input, idempotency_key: id })).data;
}

async function receipt(read, name, id) {
  const { data } = await read("get_run", { kind: "operation", id });
  if (data.action !== name || data.operation_id !== id)
    throw new Error("Receipt mismatch.");
  return data;
}

function finished(result, log) {
  if (result.status === "complete") return true;
  const hint = result.status === "failed" ? result.guidance : undefined;
  if (hint) log(hint.message);
  log(
    `Operation ${result.status}. Keep the same key and check ${statusCommand}. No automatic retry.`,
  );
  return false;
}

async function results(read, order, log) {
  if (!finished(order, log)) return;
  if (Number.isFinite(order.credits)) log(`Settled · ${order.credits} credits`);
  if (!order.run_id)
    return log("No scan ID yet. Check the same operation later.");
  const { data: run } = await read("get_run", { id: order.run_id });
  const monitor = order.monitor_id ?? run.monitor;
  if (
    run.id !== order.run_id ||
    run.platform !== platform ||
    (run.monitor && run.monitor !== monitor)
  )
    throw new Error("Unexpected run.");
  log(`Reddit · ${run.status} · ${run.fresh ?? "unknown"} new posts`);
  if (run.status === "complete" && run.fresh === 0 && !run.ids?.length)
    return log("No new posts in this scan.");
  if (/^[\da-f-]{36}$/i.test(monitor))
    log(
      `Review saved posts with node examples/brief.mjs --live --monitor ${monitor} --platform Reddit`,
    );
  // The radar's first page may include older posts or omit this run entirely.
  // Fetch the original by its run key instead of guessing by position.
  const id = run.ids?.[0];
  if (!id) return log("No post keys in this record. Check the same run later.");
  const { data: post } = await read("get_match", { id });
  if (
    post.key !== id ||
    post.platform !== platform ||
    (monitor && post.monitor !== monitor)
  )
    throw new Error("Unexpected post.");

  const score =
    scoreState(post) === "scored" ? `score ${post.score}` : scoreState(post);
  log(
    `First post · ${score} · ${JSON.stringify(post.title || post.body || "Untitled").slice(0, 180)}`,
  );
}

// Reads are always safe to repeat. The presence of a scan UUID makes this a
// status-only path, even if the user supplies --allow-actions again.
export async function firstScan(
  session,
  { folder = state, approve, log = console.log } = {},
) {
  const { read, act } = session;
  const scan = saved(folder, "run_scan");
  if (scan) return results(read, await receipt(read, "run_scan", scan), log);

  const creation = saved(folder, "create_radar");
  let monitor;
  if (creation) {
    const result = await receipt(read, "create_radar", creation);
    if (!finished(result, log)) return;
    monitor = result.monitor_id;
    if (!monitor) return log("Check the original radar before continuing.");
  }

  const { data: balance } = await read("get_balance");
  log(`Available · ${balance.available} credits`);
  const page = await read("list_monitors", { limit: 100 });
  if (page.nextOffset != null || page.total > page.data.length)
    return log(
      "Review all existing radars in Pinggio first. No action submitted.",
    );
  const matches = page.data.filter(
    (r) =>
      (monitor && r.id === monitor) ||
      [r.name, r.query].some(
        (s) => s?.trim().toLowerCase() === topic.toLowerCase(),
      ),
  );
  const radar = matches[0];
  if (
    matches.length > 1 ||
    (monitor && radar?.id !== monitor) ||
    (radar &&
      (radar.query !== topic ||
        !radar.sources?.some((s) => s.platform === platform)))
  )
    return log("Check the existing radar in Pinggio. No new action submitted.");

  log(`${topic} · ${platform} · one-time scan only`);
  if (radar) {
    monitor = radar.id;
    log(`Using saved radar ${monitor}. Schedules stay unchanged.`);
  } else {
    if (!act)
      return log(
        "No matching radar. See examples/README.md to save a paused radar with Radar actions.",
      );
    if ((await approve("Save this paused radar for free", "SAVE")) !== true)
      return log("Nothing saved or scanned.");
    const result = await submit(
      session,
      folder,
      "create_radar",
      {
        name: topic,
        query: topic,
        platforms: [platform],
        goal: "Find buyers",
      },
      log,
    );
    if (!finished(result, log)) return;
    monitor = result.monitor_id;
    if (!monitor) return log("Check the original radar before continuing.");
  }

  const { data: quote } = await read("estimate_scan", {
    monitor_id: monitor,
    platform,
  });
  const price = quote.max_credits;
  if (
    quote.monitor_id !== monitor ||
    quote.platform !== platform ||
    (radar?.version != null && quote.version !== radar.version) ||
    typeof price !== "number" ||
    !Number.isSafeInteger(price * 2) ||
    price < 0 ||
    price > 100000 ||
    !Number.isFinite(balance.available) ||
    balance.available < 0
  )
    return log("Check the radar, quote and balance. No scan submitted.");
  log(`One Reddit scan · ${price} credits`);
  const shortfall = creditGuidance(price, balance.available);
  if (shortfall) return log(shortfall.message);
  if (
    !act ||
    (await approve(
      `Scan ${topic} on Reddit once for ${price} credits`,
      `SCAN Reddit ${price}`,
    )) !== true
  )
    return log("No scan submitted. The quote reserves no credits.");
  const order = await submit(
    session,
    folder,
    "run_scan",
    {
      monitor_id: monitor,
      platform,
      version: quote.version,
      fund: quote.fund,
      max_credits: price,
      confirm: true,
    },
    log,
  );
  return results(read, order, log);
}

async function main() {
  const { values } = parseArgs({
    options: {
      live: { type: "boolean" },
      "allow-actions": { type: "boolean" },
    },
  });
  if (!values.live) {
    if (values["allow-actions"]) {
      console.error(
        "--allow-actions requires --live and explicit confirmation.",
      );
      process.exitCode = 1;
      return;
    }
    const demo = JSON.parse(
      readFileSync(new URL("workspace.json", import.meta.url)),
    );
    console.log("Offline · fictional data · no workspace access or spending");
    console.log(
      `Save a paused radar for free → quote ${demo.estimates[0].max_credits} credits → wait for approval.`,
    );
    console.log(
      `Example receipt · ${demo.runs[0].fresh} new posts · ${demo.runs[0].cost} credits. See examples/README.md for the live walkthrough.`,
    );
    return;
  }
  workspaceKey(process.env.PINGGIO_WORKSPACE_KEY);
  const { withRadar, actionSetup } = await import("../mcp/client.mjs");
  const allowActions =
    values["allow-actions"] === true && !saved(state, "run_scan");
  let prompt;
  try {
    await withRadar(
      (session) =>
        firstScan(session, {
          async approve(label, phrase) {
            if (!process.stdin.isTTY || !process.stdout.isTTY) return false;
            prompt ??= createInterface({
              input: process.stdin,
              output: process.stdout,
            });
            return (
              (await prompt.question(
                `${label}? Type "${phrase}" or press Enter to stop. `,
              )) === phrase
            );
          },
        }),
      { live: true, allowActions },
    );
  } catch (error) {
    if (error.message !== actionSetup) throw error;
    console.error(actionSetup);
    process.exitCode = 1;
  } finally {
    prompt?.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main().catch((error) => {
    console.error(
      safeGuidance(error.guidance)?.message ??
        "Check your setup and any saved operation with " +
          statusCommand +
          ". Never repeat a submission. See examples/README.md.",
    );
    process.exitCode = 1;
  });
