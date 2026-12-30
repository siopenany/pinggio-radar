// Use offline data unless the user explicitly asks for their own saved results.
import { readFileSync } from "node:fs";
import { parseArgs, stripVTControlCharacters } from "node:util";
import { safeGuidance, workspaceKey } from "../sdk/typescript/src/guidance.js";
import { scoreState } from "../sdk/typescript/src/scores.js";

const { values } = parseArgs({
  options: {
    live: { type: "boolean" },
    monitor: { type: "string" },
    platform: { type: "string" },
  },
});

async function posts() {
  if (values.live) {
    workspaceKey(process.env.PINGGIO_WORKSPACE_KEY);
    const { Pinggio } = await import("@pinggio/radar");
    return Pinggio.fromEnv().listMatches({
      monitor: values.monitor,
      platform: values.platform,
    });
  }
  const sample = JSON.parse(
    readFileSync(new URL("workspace.json", import.meta.url), "utf8"),
  );
  return sample.matches.filter(
    (m) =>
      (values.monitor === undefined || m.monitor === values.monitor) &&
      (values.platform === undefined || m.platform === values.platform),
  );
}

const line = (text) =>
  stripVTControlCharacters(String(text))
    .replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/gu, " ")
    .trim();
function source(url) {
  try {
    const link = new URL(url);
    return link.protocol === "https:" && !link.username && !link.password
      ? link.href
      : undefined;
  } catch {
    return undefined;
  }
}

try {
  const rows = await posts();
  const ranked = rows
    .filter((m) => scoreState(m) === "scored")
    .sort((a, b) => b.score - a.score);
  const previews = rows.filter((m) => scoreState(m) === "preview").length;
  const unscored = rows.length - ranked.length - previews;
  console.log(
    values.live ? "Pinggio · saved results" : "Pinggio · fictional workspace",
  );
  console.log(
    `${rows.length} posts · ${ranked.length} scored · ${previews} preview${previews === 1 ? "" : "s"} · ${unscored} unscored`,
  );
  for (const m of ranked.slice(0, 3)) {
    console.log(
      "\n" +
        m.score +
        "  " +
        line(m.platform) +
        " / " +
        line(m.title || "Untitled"),
    );
    if (m.evidence && m.body?.includes(m.evidence))
      console.log("    “" + line(m.evidence) + "”");
    else if (m.body) console.log("    " + line(m.body).slice(0, 140));
    const url = source(m.url);
    if (url) console.log("    " + url);
  }
  if (previews || unscored) {
    console.log("\nOther saved posts");
    for (const post of rows
      .filter((m) => scoreState(m) !== "scored")
      .slice(0, 3)) {
      const label = scoreState(post) === "preview" ? "Preview" : "No score yet";
      console.log(
        `${label} · ${line(post.title || post.body || "Untitled").slice(0, 140)}`,
      );
      const url = source(post.url);
      if (url) console.log("    " + url);
    }
  }
  if (!rows.length) {
    console.log("No saved posts match those filters.");
    if (values.live)
      console.log(
        "No scan started. See the first-scan guide in examples/README.md.",
      );
  }
} catch (error) {
  const hint = safeGuidance(error?.guidance);
  if (hint) console.error(hint.message);
  else if (error?.code === "ERR_MODULE_NOT_FOUND")
    console.error("Install and build the TypeScript SDK before using --live.");
  else
    console.error(
      "Could not read the workspace. Check your connection and filters.",
    );
  process.exitCode = 1;
}
