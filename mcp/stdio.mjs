import { parseArgs } from "node:util";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { createSampleServer, createWorkspaceServer } from "./server.mjs";
import { actionSetup, withRadar } from "./client.mjs";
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
    // An opt-in flag on its own is insufficient. Discover permissions without
    // sending a write or requesting the contents of the workspace.
    if (allowActions)
      await withRadar(() => {}, { live: true, allowActions: true });
    serveStdio(() => createWorkspaceServer(client, { allowActions }));
  } catch (error) {
    console.error(
      safeGuidance(error?.guidance)?.message ??
        (error?.message === actionSetup
          ? actionSetup
          : error?.code === "ERR_MODULE_NOT_FOUND"
            ? "Build the TypeScript SDK before using --live."
            : "Could not confirm access. Check the workspace key and connection."),
    );
    process.exitCode = 1;
  }
} else {
  serveStdio(createSampleServer);
}
