# Pinggio agent skills

These skills teach an assistant how to review existing records with [Pinggio MCP](../mcp/README.md) or an export you choose to supply. They are portable Markdown instructions. Each directory includes a `SKILL.md` and optional Codex display metadata.

| Skill | Ask your assistant |
| --- | --- |
| [Lead review](pinggio-lead-review/SKILL.md) | Use `$pinggio-lead-review` to find people comparing tools in Release notes. Quote the requirement and separate support requests. |
| [Customer research](pinggio-customer-research/SKILL.md) | Use `$pinggio-customer-research` to identify switching barriers across the two sample radars. Show the supporting posts. |
| [Scan review](pinggio-scan-review/SKILL.md) | Use `$pinggio-scan-review` to explain what `sample-run-1` delivered and how many credits it recorded. |

## Install one skill

1. Read the skill's instructions. Copy its complete folder into your agent's supported skills directory. Preserve any existing customizations.
2. Reload the assistant and connect the [offline MCP sample](../mcp/README.md) or provide [workspace.json](../examples/workspace.json) as sample data.
3. Use the matching prompt above. Ask the assistant to label sample results and cite the evidence.

For Codex in a single project, run this command from the checkout. It skips an existing copy.

```sh
mkdir -p .agents/skills
if [ ! -e .agents/skills/pinggio-lead-review ]; then
  cp -R skills/pinggio-lead-review .agents/skills/
fi
```

Repeat with your preferred skill name or use your client's installation process. Keep workspace keys in the MCP client environment. Skills do not require credentials in their files.

## Connecting a live workspace

If you have no key, [create a read-only key](https://pinggio.com/#integrations). If it expires, update `PINGGIO_WORKSPACE_KEY` privately and reconnect. Never paste a key into a prompt. These skills can review saved results even at zero balance. If a separate paid action reports a verified shortfall, the assistant can show the amount and the [Buy credits](https://pinggio.com/#usage) link. Funding an account never authorizes a new order.

## Check the sample answer

The author of *Moving off our changelog tool* names a March renewal and needs private updates. The author of *Fixing a broken changelog link* needs CSS help. A useful review preserves that distinction and cites each source. It should label missing evidence, leave a missing score unknown and avoid contacting either author.
