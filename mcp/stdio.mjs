import { parseArgs } from "node:util";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { createSampleServer, createWorkspaceServer } from "./server.mjs";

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
    const { Pinggio } = await import("@pinggio/radar");
    const client = Pinggio.fromEnv({ allowActions });
    serveStdio(() => createWorkspaceServer(client, { allowActions }));
  } catch {
    console.error(
      "Build the SDK and set PINGGIO_WORKSPACE_KEY before using --live.",
    );
    process.exitCode = 1;
  }
} else {
  serveStdio(createSampleServer);
}
