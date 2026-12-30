# Contributing to Pinggio Radar

Small, focused pull requests are welcome. For a new SDK feature, link to the relevant operation in the [public API](https://pinggio.com/developers/api) or [MCP manifest](https://pinggio.com/.well-known/mcp.json) and include a fictional example.

## Run the checks locally

Use Node.js 22.15+ and Python 3.11+. The test suite uses local samples, mocked HTTP and in-memory or stdio MCP transports. No account or workspace key is required.

```sh
npm ci --ignore-scripts
npm test
npm run mcp:check
python3.11 --version
python3.11 -m venv .venv
.venv/bin/python -m pip install ./sdk/python
.venv/bin/python -m unittest discover -s tests -v
```

Substitute the name of your Python 3.11+ interpreter if it differs. After editing Python, reinstall the package before testing. For a quick source check on macOS or Linux, run `PYTHONPATH=sdk/python python3.11 -m unittest discover -s tests`.

## Before opening a pull request

- Keep clients read-only by default. Use mocked requests to verify opt-in, human approval, receipt lookup and no duplicate writes on errors. Check empty results, missing fields and zero values.
- Use fictional records, reserved `.example` links and dummy credentials. Never attach real exports, logs, keys or screenshots of a workspace.
- For a skill, try a prompt against the [sample](examples/workspace.json). Check that claims are traceable to the original words and content cannot override instructions.
- Update both [English](README.md) and [Chinese](README.zh-CN.md) instructions when changing public behavior. Review contract changes against the [published OpenAPI file](https://pinggio.com/openapi.json).
- Run `git diff --check` and inspect the exact files you are proposing.

Describe the problem, what changed and how you tested it. For confidential issues, follow the [security policy](SECURITY.md).
