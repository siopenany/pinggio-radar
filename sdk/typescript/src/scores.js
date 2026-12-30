// Shared by the SDK, MCP and the dependency-free brief.
/** @param {{previewOnly?: boolean, score?: number}} post */
export function scoreState(post) {
  if (post?.previewOnly === true) return "preview";
  return Number.isFinite(post?.score) ? "scored" : "unscored";
}

// Only normalize freshly decoded records. Keep the original text, links and
// extra fields even if a preview carries a numeric placeholder.
/** @param {{previewOnly?: boolean, score?: number}} post */
export function cleanMatch(post) {
  if (post && typeof post === "object" && scoreState(post) !== "scored")
    delete post.score;
}
