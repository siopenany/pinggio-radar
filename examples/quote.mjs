// Offline unless --live is explicit. This example can only read a quote and balance.
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import {
  creditGuidance,
  safeGuidance,
  workspaceKey,
} from "../sdk/typescript/src/guidance.js";

const { values } = parseArgs({
  options: {
    live: { type: "boolean" },
    monitor: { type: "string" },
    platform: { type: "string" },
    "low-balance": { type: "boolean" },
  },
});

async function preview() {
  if (!values.live) {
    const sample = JSON.parse(
      readFileSync(new URL("workspace.json", import.meta.url), "utf8"),
    );
    return {
      quote: sample.estimates[0],
      available: values["low-balance"] ? 3 : sample.balance.available,
    };
  }
  workspaceKey(process.env.PINGGIO_WORKSPACE_KEY);
  if (!values.monitor || !values.platform || values["low-balance"]) {
    console.error(
      "Use --live with --monitor and --platform. Leave out --low-balance.",
    );
    process.exitCode = 1;
    return;
  }
  const { Pinggio } = await import("@pinggio/radar");
  const api = Pinggio.fromEnv();
  const quote = await api.estimateScan(values.monitor, values.platform);
  const { available } = await api.getBalance();
  return { quote, available };
}

try {
  const result = await preview();
  if (result) {
    const { quote, available } = result;
    const amount = quote.max_credits;
    console.log(
      values.live
        ? "Pinggio · read-only quote"
        : "Pinggio · fictional workspace",
    );
    if (
      typeof amount !== "number" ||
      !Number.isFinite(amount) ||
      typeof available !== "number" ||
      !Number.isFinite(available)
    ) {
      console.log("No current quote. Check the radar and platform.");
    } else {
      console.log(
        `One scan costs ${amount} credits. You have ${available} available.`,
      );
      const hint = creditGuidance(amount, available);
      if (hint) console.log(`Buy credits at ${hint.url}`);
    }
    console.log("No scan requested. No credits spent.");
  }
} catch (error) {
  const hint = safeGuidance(error?.guidance);
  if (hint) console.error(hint.message);
  else if (error?.code === "ERR_MODULE_NOT_FOUND")
    console.error("Install and build the TypeScript SDK before using --live.");
  else console.error("Could not read the quote. Check the radar and platform.");
  process.exitCode = 1;
}
