![Pinggio Radar — 开源客户发现工具](assets/radar.svg)

<p align="center">
  <a href="README.md">English</a> · <strong>简体中文</strong> &nbsp; / &nbsp;
  <a href="https://pinggio.com/developers/api">API</a> · <a href="https://pinggio.com/developers/mcp">MCP</a> · <a href="LICENSE">MIT</a>
</p>

# Pinggio Radar

**从公开讨论里，找出正在寻找你这类产品的人。** 你可以把 [Pinggio](https://pinggio.com/) 工作区已经保存的帖子整理成商机清单，逐条核对用户的原话和原帖链接。

开发者可以用 TypeScript 或 Python 接入自己的应用，也可以通过 MCP 让 AI 助手筛选商机、归纳需求、复核扫描记录。示例默认使用虚构数据，离线即可体验。

## 一分钟跑通示例

安装 Node.js 22.15 或更高版本后，运行下面三行命令。这个示例不需要注册账号、配置密钥或安装依赖。

```sh
git clone https://github.com/siopenany/pinggio-radar.git
cd pinggio-radar
node examples/brief.mjs
```

第一条结果保留了作者想换工具的具体原因。

```text
Pinggio · fictional workspace
5 posts · 4 scored · 1 unscored

94  Reddit / Moving off our changelog tool
    “We need a changelog with private updates for beta users.”
    https://posts.example/reddit/41
```

再试试 `node examples/brief.mjs --platform Reddit`。两篇帖子都提到了更新日志。第一位作者在选型，需要给测试用户单独发布更新。另一位只想修复页面上的失效链接。查看原话就能分清这两类需求。

如果你常用 Python，安装 Python 3.11 或更高版本后，可直接运行 `python3 examples/export_matches.py --platform Reddit` 查看 CSV。[示例数据](examples/workspace.json)包含零分、暂无评分和仅有预览的帖子。`.example` 链接均为虚构地址。

## 从你要做的事情开始

| 使用场景 | 入口 |
| --- | --- |
| 在自己的产品中展示商机 | [TypeScript SDK](sdk/typescript/README.md) |
| 导出帖子做用户研究 | [Python SDK](sdk/python/README.md) · [CSV 示例](examples/export_matches.py) |
| 连接 Codex、Claude Code 或 Cursor | [MCP 接入](mcp/README.md) · [客户端配置](mcp/config/) |
| 让助手筛选商机、归纳客户需求 | [三项 Agent Skills](skills/README.md) |
| 复核某次扫描交付了什么、消耗了多少 Credits | [扫描复核](skills/pinggio-scan-review/SKILL.md) |
| 开发其他语言的客户端 | [OpenAPI](spec/openapi.json) · [MCP 工具清单](spec/mcp.json) |

## 用 AI 助手查看原帖

先在本地验证 6 个 MCP 工具。以下命令会启动临时的 stdio 服务，读完示例数据后自动退出。

```sh
npm ci --ignore-scripts
npm run mcp:check
```

按 [MCP 指南](mcp/README.md)连接本地示例或自己的工作区，再按 [Skills 指南](skills/README.md)安装需要的技能。使用示例数据时，可以这样提问。

> 用 $pinggio-lead-review 查看 Release notes 里的帖子。谁正在考虑换工具？引用对方的具体要求，附上原帖链接，把技术求助单独列出来。

这些工具只读取已有结果。它们无法发起新扫描、消耗 Pinggio Credits 或替你发布回复。

## 连接自己的工作区

1. 在 [Pinggio → API & MCP](https://pinggio.com/#integrations/mcp) 创建只读工作区密钥。
2. 通过本地密钥管理工具，把 `PINGGIO_WORKSPACE_KEY` 注入需要使用它的进程。密钥不要写进代码、浏览器前端或聊天记录。
3. 从下面选择一套 SDK。两个客户端都通过本仓库源码安装，命令均在仓库根目录执行。

### TypeScript 和 Node.js

```sh
npm ci --ignore-scripts
npm run build
node examples/brief.mjs --live --platform Reddit
```

```ts
import { Pinggio } from "@pinggio/radar";

const client = Pinggio.fromEnv();
const posts = await client.listMatches({ platform: "Reddit" });
const scored = posts.filter(post => post.score !== undefined);
console.log(scored.length, "scored posts");
```

### Python

```sh
python3 -m venv .venv
.venv/bin/python -m pip install ./sdk/python
.venv/bin/python examples/export_matches.py --live --platform Reddit
```

```python
from pinggio_radar import Pinggio

client = Pinggio.from_env()
posts = client.list_matches(platform="Reddit")
scored = [post for post in posts if "score" in post]
print(len(scored), "scored posts")
```

Windows 下请使用 `.venv\Scripts\python.exe`。查询指定监控时，把监控的 `id` 传给 `monitor`。获取单帖时传入原始 `key`。分数为 `0` 表示已有评分，缺少 `score` 字段表示暂无评分。

## 开源范围

Pinggio Radar 提供访问托管服务的开源工具。两套 SDK 都覆盖 7 个只读 REST 接口，MCP 提供 6 个只读工具。查询扫描历史列表可使用 REST 接口。

[MIT 协议](LICENSE)适用于本仓库的代码和文档。Pinggio 托管应用、数据采集、评分和计费服务保留在服务端。访问真实工作区需要相应授权，第三方帖子权利归原作者所有。

[更多示例](examples/README.md) · [参与贡献和测试](CONTRIBUTING.md) · [安全反馈](SECURITY.md) · [提交问题](https://github.com/siopenany/pinggio-radar/issues)
