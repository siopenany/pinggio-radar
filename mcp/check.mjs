import { parseArgs } from "node:util";
import { actionSetup, withRadar } from "./client.mjs";
import { safeGuidance } from "../sdk/typescript/src/guidance.js";

const {
  values: { live },
} = parseArgs({ options: { live: { type: "boolean", default: false } } });
try {
  await withRadar(
    async ({ names, grantedActions, canEnableActions, read }) => {
      console.log(
        (live ? "Hosted" : "Offline") +
          " · " +
          names.length +
          " read-only tools",
      );
      console.log(names.join(" · "));
      // The online check stops after discovery. Never print workspace records.
      if (live) {
        console.log(
          `Key grants ${grantedActions.length} Radar actions` +
            (grantedActions.length ? " · " + grantedActions.join(" · ") : ""),
        );
        if (!canEnableActions) console.log(actionSetup);
        console.log(
          "Discovery only. Actions are disabled locally until you opt in. No workspace records read or credits spent.",
        );
        return;
      }
      const {
        data: [radar],
      } = await read("list_monitors");
      const {
        data: [first],
      } = await read("list_matches", { monitor: radar.id, limit: 1 });
      const { data: match } = await read("get_match", { id: first.key });
      const { data: insights } = await read("get_insights");
      const { data: run } = await read("get_run", { id: "sample-run-1" });
      const { data: balance } = await read("get_balance");
      const { data: quote } = await read("estimate_scan", {
        monitor_id: radar.id,
        platform: radar.sources[0].platform,
      });
      const { data: usage } = await read("get_usage");
      console.log("Fictional workspace · " + radar.name + " / " + match.title);
      console.log(
        insights.total +
          " posts · example scan " +
          run.status +
          " · " +
          usage.available +
          " available credits · example quote " +
          quote.max_credits +
          " · " +
          balance.held +
          " held",
      );
    },
    { live },
  );
} catch (error) {
  console.error(
    live
      ? (safeGuidance(error?.guidance)?.message ??
          "Check your workspace key and connection.")
      : "Local MCP check failed. Run npm ci and npm test.",
  );
  process.exitCode = 1;
}
