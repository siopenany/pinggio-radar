import { parseArgs } from "node:util";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { createSampleServer, createWorkspaceServer } from "./server.mjs";
import { safeGuidance, workspaceKey } from "../sdk/typescript/src/guidance.js";

const {
  values: { live, "allow-actions": allowActions },
} = parseArgs({
  options: {
    live: { type: "boolean", default: false },
    "allow-actions": { type: "boolean", default: false },
  },
});
if (allowActions && !live) {
  console.error(
    "--allow-actions requires --live and explicit workspace permission.",
  );
  process.exitCode = 1;
} else if (live) {
  try {
    workspaceKey(process.env.PINGGIO_WORKSPACE_KEY);
    const { Pinggio } = await import("@pinggio/radar");
    const client = Pinggio.fromEnv({ allowActions });
    serveStdio(() => createWorkspaceServer(client, { allowActions }));
  } catch (error) {
    console.error(
      safeGuidance(error?.guidance)?.message ??
        "Build the TypeScript SDK before using --live.",
    );
    process.exitCode = 1;
  }
} else {
  serveStdio(createSampleServer);
}
