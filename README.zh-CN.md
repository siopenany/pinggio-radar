<p align="center">
  <a href="https://pinggio.com/"><img src="assets/pinggio.svg" width="58" height="58" alt="Pinggio"></a>
</p>
<h1 align="center">Pinggio Radar</h1>
<p align="center"><strong>发现正在寻找你这类产品的客户。</strong></p>
<p align="center">
  <a href="README.md">English</a> · <b>简体中文</b>
</p>
<p align="center">
  <a href="https://pinggio.com/">官网</a> ·
  <a href="https://pinggio.com/#pricing">定价</a> ·
  <a href="https://pinggio.com/developers">开发者中心</a> ·
  <a href="https://pinggio.com/developers/api">REST API</a> ·
  <a href="https://pinggio.com/developers/mcp">MCP</a>
</p>

[Pinggio](https://pinggio.com/) 是一个 AI 驱动的潜在客户发现平台。它帮助创业者和增长团队从 Reddit、X、Hacker News 等平台的公开讨论中，找到正在征求推荐、比较产品或考虑更换工具的人。

**Pinggio Radar 是 Pinggio 的开源工具包。** 你可以把已保存的讨论接入自己的产品，导出帖子做用户研究，或让 AI 助手整理潜在客户清单。跟进之前，先回到原帖，核对对方究竟需要什么。

## 用 Pinggio 发现客户

| 目标 | 操作 |
| --- | --- |
| 找到第一批客户 | [描述你的产品](https://pinggio.com/find-your-first-10-users)或输入产品网址，选择平台，搜索已有讨论。 |
| 持续发现新需求 | [选择平台](https://pinggio.com/tools)，创建定时监控，跟踪新出现的讨论。 |
| 判断谁值得跟进 | 阅读高亮原文，打开原帖，查看 **Related posts** 补充上下文。 |
| 把商机接入自己的产品 | 用 [TypeScript SDK](sdk/typescript/README.md) 读取已保存的帖子，或用 [Python 导出 CSV](examples/export_matches.py)。 |
| 让 AI 助手筛选商机 | 连接 [MCP](mcp/README.md)，用[商机筛选技能](skills/pinggio-lead-review/SKILL.md)对比不同用户的需求。 |

### 这两个人，谁更值得跟进？

两篇帖子都提到更新日志，只有一位作者在选新工具。下面是[示例工作区](examples/workspace.json)中两篇虚构帖子的中文译文。

| 用户原话 | 如何跟进 |
| --- | --- |
| “我们 3 月就要续费了。我们希望能把部分更新日志只发给测试用户。” | 对方有明确的时间和需求。可以先问问他们现在如何管理测试用户的访问权限。 |
| “更新日志页面的链接在手机上打不开，CSS 该怎么改？” | 对方在排查现有页面的问题。可以提供技术帮助，无需列入销售跟进清单。 |

## 本地体验 Pinggio Radar

安装 Node.js 22.15 或更高版本，运行下面的命令就能看到这两篇帖子。示例全程离线，不需要注册账号、配置密钥或安装依赖。

```sh
git clone https://github.com/siopenany/pinggio-radar.git
cd pinggio-radar
node examples/brief.mjs --platform Reddit
```

输出包含两篇帖子的已有评分、原文证据和虚构的来源链接。使用 Python 3.11 或更高版本时，也可以运行 `python3 examples/export_matches.py --platform Reddit` 查看 CSV。[更多示例](examples/README.md)还涵盖暂无评分和搜索结果为空的情况。

## 连接自己的工作区

1. 用邮箱验证码、GitHub 或 Google 登录 Pinggio，在工作台左侧选择 [**API Keys & MCP**](https://pinggio.com/#integrations)。
2. 在页面顶部的 **Pinggio API key** 卡片点击 **Create key**。保持默认只读即可。如果已保存这个工作区的密钥，可以直接复用。
3. 离开页面前点击 **Copy key**，将密钥保存在密钥管理工具中，通过环境变量 `PINGGIO_WORKSPACE_KEY` 提供给客户端。不要将密钥写入代码或聊天记录。
4. 如需连接 MCP，切换到 [**MCP** 标签页](https://pinggio.com/#integrations/mcp)，点击 **Test connection**。这一步只验证读取权限，不会启动扫描。

每个工作区同时只有一把有效密钥，REST 和 MCP 共用，有效期 90 天。确认 **Rotate key** 后旧密钥立即失效，请同步更新客户端。确认 **Revoke** 后，使用该密钥的所有客户端都会失去访问权限。

| 接入方式 | 可以做什么 |
| --- | --- |
| [TypeScript](sdk/typescript/README.md) · [Python](sdk/python/README.md) | 通过 7 个只读 REST 接口查询监控、帖子、洞察、扫描历史和额度使用情况。 |
| [MCP](mcp/README.md) · [客户端配置](mcp/config/) | 在 Codex、Claude Code 或 Cursor 中使用 6 个只读工具。支持通过 HTTP 直连，也可以使用本地 stdio 适配器。 |
| [Agent Skills](skills/README.md) | [筛选商机](skills/pinggio-lead-review/SKILL.md)、[研究客户需求](skills/pinggio-customer-research/SKILL.md)或[复核历史扫描](skills/pinggio-scan-review/SKILL.md)。 |
| [OpenAPI](spec/openapi.json) · [MCP 工具清单](spec/mcp.json) | 查看公开接口定义，开发其他语言的客户端。 |

<details>
<summary><strong>TypeScript 和 Node.js</strong> · 读取已保存的 Reddit 帖子</summary>

在仓库根目录安装并构建。添加 `--live` 参数即可读取自己的工作区。

```sh
npm ci --ignore-scripts
npm run build
node examples/brief.mjs --live --platform Reddit
```

```ts
import { Pinggio } from "@pinggio/radar";

const client = Pinggio.fromEnv();
const posts = await client.listMatches({ platform: "Reddit" });
const quoted = posts.filter(
  post => post.evidence && post.body?.includes(post.evidence)
);
console.log(quoted.length, "posts with a matching quote");
```

</details>

<details>
<summary><strong>Python</strong> · 导出已保存的 Reddit 帖子</summary>

在仓库根目录安装。Windows 下请使用 `.venv\Scripts\python.exe`。

```sh
python3 -m venv .venv
.venv/bin/python -m pip install ./sdk/python
.venv/bin/python examples/export_matches.py --live --platform Reddit
```

```python
from pinggio_radar import Pinggio

client = Pinggio.from_env()
posts = client.list_matches(platform="Reddit")
quoted = [
    p for p in posts
    if p.get("evidence") and p["evidence"] in p.get("body", "")
]
print(len(quoted), "posts with a matching quote")
```

</details>

<details>
<summary><strong>MCP 和 Skills</strong> · 用 AI 助手查看示例工作区</summary>

在本地使用虚构数据运行全部 6 个工具。

```sh
npm ci --ignore-scripts
npm run mcp:check
```

连接[示例 MCP 服务](mcp/README.md)，安装[商机筛选技能](skills/README.md)，然后试试这样提问。

> 用 $pinggio-lead-review 查看 Release notes 里的帖子。谁正在考虑换工具？请引用对方的具体要求，附上原帖链接，把技术求助单独列出来。

</details>

## 额度和交付

**读取已保存的结果免费。** 本仓库的 SDK 和 MCP 工具无法发起扫描、消耗 Pinggio Credits 或代你发布回复。

新工作区一次性获得 **50 Credits**。在 Pinggio 工作台中，各平台独立交付结果，先展示原帖，随后补充 AI 评分和原文证据。扫描价格已包含自动评分，没有新帖时不收费。各平台价格可查看[费用计算器](https://pinggio.com/#pricing)。

## 开源范围

本仓库的客户端代码、技能、示例和文档采用 [MIT 协议](LICENSE)。数据采集、评分和计费由 Pinggio 托管服务提供，访问工作区数据需要相应授权。

[参与贡献和测试](CONTRIBUTING.md) · [提交问题](https://github.com/siopenany/pinggio-radar/issues) · [安全反馈](SECURITY.md) · [联系 Pinggio](https://pinggio.com/contact)
