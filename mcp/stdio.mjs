import { parseArgs } from "node:util";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { createSampleServer, createWorkspaceServer } from "./server.mjs";

const {
  values: { live },
} = parseArgs({ options: { live: { type: "boolean", default: false } } });
if (live) {
  try {
    const { Pinggio } = await import("@pinggio/radar");
    const client = Pinggio.fromEnv();
    serveStdio(() => createWorkspaceServer(client));
  } catch {
    console.error(
      "Build the SDK and set PINGGIO_WORKSPACE_KEY before using --live.",
    );
    process.exitCode = 1;
  }
} else {
  serveStdio(createSampleServer);
}
