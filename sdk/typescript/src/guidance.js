// Also imported by the dependency-free examples and MCP startup paths.
// Construct messages locally. A response body or a post cannot supply a URL.
const keys = "https://pinggio.com/#integrations";
const usage = "https://pinggio.com/#usage";

/** @param {"missing_key" | "invalid_key"} code */
export function keyGuidance(code) {
  return {
    code,
    url: keys,
    message:
      code === "missing_key"
        ? `Create a Pinggio API key at ${keys}\nNew workspaces get 50 free credits. Set PINGGIO_WORKSPACE_KEY privately in your client.`
        : `Pinggio could not verify this key. Check the active key or replace an expired or revoked key at ${keys}\nUpdate PINGGIO_WORKSPACE_KEY in your client. Keep keys out of chat.`,
  };
}

export class PinggioKeyError extends TypeError {
  /** @param {"missing_key" | "invalid_key"} code */
  constructor(code) {
    const hint = keyGuidance(code);
    super(hint.message);
    this.name = "PinggioKeyError";
    this.guidance = hint;
  }
}

/** @param {unknown} key
 * @returns {string} */
export function workspaceKey(key) {
  if (key == null || key === "") throw new PinggioKeyError("missing_key");
  if (typeof key !== "string" || !/^[\x21-\x7e]+$/.test(key))
    throw new PinggioKeyError("invalid_key");
  return key;
}

/** Compare a known charge to the available balance, already net of holds.
 * @param {unknown} required
 * @param {unknown} available */
export function creditGuidance(required, available) {
  if (
    typeof required !== "number" ||
    !Number.isSafeInteger(required * 2) ||
    required > 100000 ||
    typeof available !== "number" ||
    !Number.isFinite(available) ||
    available < 0 ||
    available >= required
  )
    return;
  return {
    code: /** @type {const} */ ("insufficient_credits"),
    required_credits: required,
    available_credits: available,
    url: usage,
    message: `This action needs ${required} credits. You have ${available} available. Buy credits at ${usage}\nCheck the original operation before approving any new action. Never resubmit automatically.`,
  };
}

/** @param {unknown} hint
 * @param {unknown} [approved] */
export function shortfall(hint, approved) {
  if (
    !hint ||
    typeof hint !== "object" ||
    !("code" in hint) ||
    hint.code !== "insufficient_credits" ||
    !("available_credits" in hint) ||
    !("required_credits" in hint) ||
    (approved !== undefined && approved !== hint.required_credits)
  )
    return;
  return creditGuidance(hint.required_credits, hint.available_credits);
}

/** Rebuild a trusted hint for CLI and MCP output. Never forward raw errors.
 * @param {unknown} hint
 * @param {unknown} [approved] */
export function safeGuidance(hint, approved) {
  if (!hint || typeof hint !== "object" || !("code" in hint)) return;
  if (hint.code === "invalid_key" || hint.code === "missing_key")
    return keyGuidance(hint.code);
  if (typeof approved === "number") return shortfall(hint, approved);
}

/** An action may have a terminal receipt even when the request returned 200.
 * @param {{guidance?: unknown, action?: unknown, status?: unknown, credits?: unknown}} receipt
 * @param {unknown} [approved] */
export function cleanReceipt(receipt, approved) {
  if (!Object.hasOwn(receipt, "guidance")) return;
  const hint =
    receipt.status === "failed" &&
    receipt.credits === 0 &&
    receipt.action === "run_scan"
      ? shortfall(receipt.guidance, approved)
      : undefined;
  if (hint) receipt.guidance = hint;
  else delete receipt.guidance;
}
