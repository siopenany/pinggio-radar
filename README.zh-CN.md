<p align="center">
  <a href="https://pinggio.com/"><img src="assets/pinggio.svg" width="58" height="58" alt="Pinggio"></a>
</p>
<h1 align="center">Pinggio Radar</h1>
<p align="center"><strong>发现正在寻找你这类产品的客户。</strong></p>
<p align="center">
  <a href="README.md">English</a> · <b>简体中文</b>
</p>
<p align="center">
  ⭐ <strong>社区约定</strong> · 使用 Pinggio Radar 前，请先到<a href="https://github.com/siopenany/pinggio-radar">仓库主页</a>点击右上角的 <strong>Star</strong>。
</p>
<p align="center">
  <a href="https://pinggio.com/">官网</a> ·
  <a href="https://pinggio.com/#pricing">定价</a> ·
  <a href="https://pinggio.com/developers">开发者中心</a> ·
  <a href="https://pinggio.com/developers/api">REST API</a> ·
  <a href="https://pinggio.com/developers/mcp">MCP</a>
</p>
<p align="center">
  <a href="https://pinggio.com/#integrations"><strong>创建 API Key</strong></a> ·
  新工作区送 50 Credits ·
  <a href="https://pinggio.com/#usage">购买 Credits</a>
</p>

[Pinggio](https://pinggio.com/) 是一个 AI 驱动的潜在客户发现平台。它帮助创业者和增长团队从 Reddit、X、Hacker News 等平台的公开讨论中，找到正在征求推荐、比较产品或考虑更换工具的人。

**Pinggio Radar 是 Pinggio 的开源工具包。** 你可以把讨论接入自己的产品，也可以让 AI 助手整理潜在客户清单。授权后，助手还能扫描指定平台、分析单篇帖子和起草回复。跟进之前，先回到原帖，核对对方究竟需要什么。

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

简报会展示两篇 Reddit 帖子的评分、原文证据和虚构链接。运行 `node examples/brief.mjs` 还可以看到预览帖。使用 Python 3.11 或更高版本也可以[导出 CSV](examples/README.md)。

## 连接自己的工作区

### 先选用途，再创建 Key

| 你想做什么 | 在 [API Keys & MCP](https://pinggio.com/#integrations) 如何选择 |
| --- | --- |
| 体验示例 | 跳过创建。各示例默认使用本地虚构数据。 |
| 查看已有结果 | 两项权限都不勾选。读取帖子、查看余额和获取报价都免费。 |
| 主动寻找客户 | 勾选 **Allow Radar actions through REST and MCP** 并设置每日消费上限。只勾选 REST 单次扫描无法创建监控，也无法通过 MCP 执行操作。 |

**每个工作区同时只有一把有效 Key。** 已有合适的 Key 可以直接复用。轮换前，先用原 Key 查清未完成的订单，确认哪些客户端需要更新。确认 **Rotate key** 后旧 Key 立刻失效。**Revoke** 会断开使用该 Key 的所有客户端。Key 有效期为 90 天。

1. 用邮箱、GitHub 或 Google 登录，在左侧打开 [**API Keys & MCP**](https://pinggio.com/#integrations)，按上表选择权限后点击 **Create key**。页面可能要求邮箱验证。
2. 离开页面前点击 **Copy key**，在客户端的密钥管理器中设置 `PINGGIO_WORKSPACE_KEY`。不要把 Key 放进聊天、代码或截图。
3. [**MCP** 标签页](https://pinggio.com/#integrations/mcp)里的 **Test connection** 可以验证读取权限。要确认这把 Key 具体授权了哪些操作，在仓库根目录运行下面两条命令。

```sh
npm ci --ignore-scripts
npm run mcp:check -- --live
```

在线检查只查询工具目录，列出 8 个只读工具和已获授权的操作，不会启动扫描或开启消费。省略 `--live` 时使用本地虚构数据。

### 工作区里还没有监控

可以把这段话交给已连接 Pinggio 且支持操作确认的助手。

> 先查可用余额和已有监控。我要在 Reddit 寻找正在比较 Notion 替代品的人。如果已有同主题监控，先告诉我。如果没有，保存一个暂停的监控，只选 Reddit。给我一次扫描的报价，然后停下来等我确认。

也可以在完成上面的设置后，运行[终端示例](examples/first-scan.mjs)。**同一次扫描只选一种方式操作。**

```sh
node examples/first-scan.mjs --live --allow-actions
```

输入 `SAVE` 免费保存暂停的监控，已有匹配监控会直接复用。核对平台和价格后，按回车停止，或输入屏幕显示的确认文字，只扫描一次。全程不开启定时任务。之后在同一份仓库中用原 Key 运行 `node examples/first-scan.mjs --live` 查看状态。详见[如何查看回执和原帖](examples/README.md)。

### 选择接入方式

| 接入方式 | 可以做什么 |
| --- | --- |
| [TypeScript](sdk/typescript/README.md) · [Python](sdk/python/README.md) | 查询已保存的结果、查看费用，也可以按需授权两种 SDK 执行操作。 |
| [MCP](mcp/README.md) · [客户端配置](mcp/config/) | 通过 HTTP 或 stdio 接入 Codex、Claude Code 或 Cursor。默认提供 8 个只读工具，授权后可用 4 个额外操作。 |
| [Agent Skills](skills/README.md) | [筛选商机](skills/pinggio-lead-review/SKILL.md)、[研究客户需求](skills/pinggio-customer-research/SKILL.md)或[复核历史扫描](skills/pinggio-scan-review/SKILL.md)。 |
| [OpenAPI](spec/openapi.json) · [MCP 工具清单](spec/mcp.json) | 导入只读 REST 接口定义，或分别查看 MCP 只读工具和可选操作。 |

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

先确认 Python 版本至少为 3.11。请按实际版本替换命令中的解释器名称。Windows 下请使用 `.venv\Scripts\python.exe`。

```sh
python3.11 --version
python3.11 -m venv .venv
.venv/bin/python -m pip install ./sdk/python
.venv/bin/python examples/export_matches.py --live --platform Reddit --with-status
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

在本地使用虚构数据运行全部 8 个只读工具。

```sh
npm ci --ignore-scripts
npm run mcp:check
```

连接[示例 MCP 服务](mcp/README.md)，安装[商机筛选技能](skills/README.md)，然后试试这样提问。

> 用 $pinggio-lead-review 查看 Release notes 里的帖子。谁正在考虑换工具？请引用对方的具体要求，附上原帖链接，把技术求助单独列出来。

</details>

## 从搜索需求到回复草稿

拿到结果后，先读原帖，再决定是否授权单篇分析或生成私人回复草稿。[商机筛选等技能](skills/README.md)只读取已有记录。

| 功能 | TypeScript | Python 和 MCP | Credits |
| --- | --- | --- | --- |
| 查看可用余额、预留和 AI 价格 | `getBalance` | `get_balance` | 免费 |
| 保存暂停的监控 | `createRadar` | `create_radar` | 免费，需要写入权限 |
| 查询一个监控在指定平台的价格 | `estimateScan` | `estimate_scan` | 免费 |
| 在该平台扫描一次 | `runScan` | `run_scan` | 交付新帖时按报价扣费 |
| 分析工作区中的单篇帖子 | `analyzePost` | `analyze_post` | 按分析报价，复用已有结果免费 |
| 生成私人回复草稿 | `draftReply` | `draft_reply` | 按草稿报价，不会自动发布 |

### 先看余额和报价

下方示例使用只读密钥即可运行。它只读取第一条监控的首个平台报价。授权扫描前，请核对实际目标。

```python
from pinggio_radar import Pinggio, credit_guidance

client = Pinggio.from_env()
balance = client.get_balance()
print(balance["available"], balance["held"], balance["prices"])
radars = client.list_monitors()
if radars and radars[0]["sources"]:
    radar = radars[0]
    platform = radar["sources"][0]["platform"]
    quote = client.estimate_scan(radar["id"], platform)
    print(radar["name"], platform, quote["max_credits"])
    hint = credit_guidance(quote["max_credits"], balance["available"])
    if hint:
        print("购买 Credits", hint["url"])
else:
    print("暂时没有可报价的监控。查看 examples/README.md，免费保存一个暂停的监控。")
```

运行 `node examples/quote.mjs --low-balance` 可以离线体验。示例中的扫描需要 10 Credits，可用余额为 3 Credits，程序会显示充值链接，全程不会发起扫描。

### 按需授权操作

1. 核对当前 Key 是否已授权目标操作。能读取已有帖子，只能说明读取权限有效。
2. [TypeScript](sdk/typescript/README.md) 还需设置 `allowActions: true`，[Python](sdk/python/README.md) 设置 `allow_actions=True`，[本地 MCP](mcp/README.md) 使用 `--live --allow-actions`。HTTP 直连 MCP 按密钥权限开放工具，请在客户端要求每笔付费操作都由用户确认。
3. 向用户展示操作对象和准确价格。用户确认后才传入 `confirm: true` 和批准的 `max_credits`。扫描传完整报价，分析和草稿使用 `get_balance` 返回的对应单价。API 不会另弹确认框。每日限额包含尚未结算的预留。
4. **每个新操作在提交前保存一个 UUID**，跨客户端共用同一个 `idempotency_key`。若超时或收到 `pending`，用原 UUID 调用 `getOperation`、`get_operation`，或在 MCP 中调用 `get_run` 并传入 `kind: "operation"` 和 `id`。不要重新下单来查询进度。

## 额度和交付

**仓库不内置密钥。** 连接真实工作区使用自己的 Pinggio 密钥，网站、SDK 和 MCP 共用余额，无需开通供应商账号。新工作区一次性获得 **50 Credits**，余额不足时可以[在 Pinggio 购买 Credits](https://pinggio.com/#usage)，最低 10 美元可获得 1,000 Credits。查询和估价免费。

扫描完成后，把回执里的 `run_id` 传给 `get_run`。调用 `list_matches` 时将监控的 `monitor_id` 传给 `monitor`，同时指定 `platform`。将帖子的 `key` 传给 `get_match` 的 `id` 即可查看详情。`fresh` 是当次新增数，列表里还可能有历史结果和预览帖。

TypeScript 用 `scoreState(post)`，Python 用 `score_state(post)`。两者都优先识别 `previewOnly: true`，忽略预览中的占位分数。真实的 `0` 分计入已评分。缺少分数的帖子保留为未评分。

各平台先交付原帖，再补充 AI 评分和原文证据。自动评分已包含在扫描费用中。空结果、全部重复或扫描失败不收费。查看[当前价格](https://pinggio.com/#pricing)，实际扣费以最终回执为准。

### 遇到提示怎么办

| 提示 | 下一步 |
| --- | --- |
| 尚未配置 Key | [创建 API Key](https://pinggio.com/#integrations)，在客户端的密钥管理器中设置 `PINGGIO_WORKSPACE_KEY`。离线示例无需 Key。 |
| Key 无效或过期（401） | 前往 [API Keys & MCP](https://pinggio.com/#integrations) 核对当前有效的 Key。需要时再轮换，更新所有相关客户端并重新连接。请勿将 Key 发到聊天或 Issue 中。 |
| Credits 不足 | 对照本次所需与当前可用额度，按需[购买 Credits](https://pinggio.com/#usage)。余额为零仍可查看已有结果。 |
| 权限不足、达到消费上限或请求超时 | 检查授权和限额。若订单状态不明，使用原 UUID 查询。查不到回执时也不要直接重发。 |

扫描失败时可查看回执中的 `guidance`，SDK 异常也可能带有这个字段，提供官方入口和相关额度。充值后先核实原操作状态，重新获取报价。只有用户再次确认，才能发起新的付费操作。客户端不会自动打开支付页面或重试扣费。

## 开源范围

本仓库的客户端代码、技能、示例和文档采用 [MIT 协议](LICENSE)。数据采集、评分和计费由 Pinggio 托管服务提供，访问工作区数据需要相应授权。

[参与贡献和测试](CONTRIBUTING.md) · [提交问题](https://github.com/siopenany/pinggio-radar/issues) · [安全反馈](SECURITY.md) · [联系 Pinggio](https://pinggio.com/contact)
