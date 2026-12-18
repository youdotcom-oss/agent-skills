# Qoder marketplace submission

Candidate for [DX-1241](https://linear.app/you/issue/DX-1241/agent-stack-qoder-alibaba-ship-youcom-plugin-to-the-qoder-marketplace). **Hold upload and submission** until the [exact-version self-test](qoder-self-test.md), host attribution, publisher access, and approval gates below are complete. Qoder [publishes automatically on approval](https://open.qoder.com/).

## Package and assets

- **ID/version:** `youdotcom` / `1.0.0`. Run `bun scripts/package-qoder.ts` from the repository root (requires Bun and `zip`). Take `dist/youdotcom-qoder-1.0.0.zip` as built. `bun test scripts/tests/package-qoder.test.ts` builds and verifies the archive with `unzip`. The build pins file mtimes, so the archive SHA-256 is stable across rebuilds; record it and use those exact bytes for client tests and upload.
- **Extension icon:** [`assets/you-icon.svg`](../assets/you-icon.svg), the existing You.com brand mark. Qoder accepts SVG up to 1 MB. This is separate from the [publisher profile](https://docs.qoder.com/developers/publishing/publisher-profile), which requires a JPG or PNG up to 100 KB.
- **Screenshots pending client access:** Capture the clean import and sign-in choice, a free Search → Extract answer with citations, a direct PDF result, and the authorized managed Research result. Use actual Qoder screens, 16:9 at 640×360 through 3840×2160, up to six at 1 MB each. Redact account details, credentials, tokens, private workspace names, and private paths.
- **Release notes:** Initial Qoder release with free Search and Extract plus optional OAuth for the six paid You.com MCP tools, including managed Research and Finance. / 首次发布 Qoder 插件，支持免登录搜索和提取，可选 OAuth 授权以使用六项付费 You.com MCP 工具，包括托管研究和金融研究服务。

## Listing copy (English)

**Name:** You.com  
**Summary:** Search the web, read public pages and PDFs, and get cited answers without signing in to You.com.

Check current library docs and changelogs while you code. You.com Search finds candidate sources, and Extract reads the pages before the agent cites them. If you already have a public URL or PDF, the agent can read it directly.

Install the plugin once in Qoder. Free Search, Extract, and Discover need an internet connection but no You.com account, local runtime, API key, or pasted configuration. For advanced Search or Extract options, managed You.com Research, finance, or the other paid tools, authorize the bundled paid connection in Qoder with your You.com account. You can skip or decline sign-in and keep using the free tools. Paid skills such as `you-research` and `you-finance` require the paid connection.

Try:

- “Find and read the official TypeScript release notes. Summarize the latest stable release with citations.”
- “Read https://arxiv.org/pdf/1706.03762 with You.com. Explain what the paper uses instead of recurrence and cite the PDF.”
- “Use paid You.com managed Research to compare Bun and Node.js compatibility for an existing Node project. Include sources.”

Free use is rate limited. Some sites block retrieval, and some PDFs may not yield usable text. Paid account and usage limits apply. The plugin does not replace Qoder's built-in `WebSearch` or `WebFetch`.

## 商店文案（简体中文）

**名称：** You.com  
**简介：** 无需登录 You.com，即可搜索网页、读取公开网页和 PDF，并获得附有来源的回答。

编写代码时，查找最新的库文档和更新日志。You.com 先搜索相关来源，再读取网页正文，帮助代理依据原文给出引用。如果已有公开网页或 PDF 的链接，可以直接读取。

在 Qoder 中安装一次即可使用。免费搜索、提取和发现功能需要联网，无需 You.com 账号、本地运行环境或 API 密钥，也无需粘贴配置。如需高级搜索、提取选项、You.com 托管研究、金融研究或其他付费工具，请在 Qoder 中使用 You.com 账号授权插件自带的付费连接。可以跳过或拒绝登录，继续使用免费工具。`you-research`、`you-finance` 等付费技能需要该付费连接。

示例：

- “查找并阅读 TypeScript 官方发布说明，概括最新稳定版本的变化，并附上来源。”
- “请用 You.com 阅读 https://arxiv.org/pdf/1706.03762，解释论文如何替代循环结构，并引用该 PDF。”
- “使用 You.com 付费托管研究，比较 Bun 和 Node.js 对现有 Node 项目的兼容性，并列出来源。”

免费工具有调用频率限制。部分网站会阻止抓取，部分 PDF 可能无法提取可用文本。付费功能受账号权限和用量限制约束。此插件不会替换 Qoder 内置的 `WebSearch` 或 `WebFetch`。

**Links / 链接:** [Website / 官网](https://you.com) · [Documentation / 文档](https://you.com/docs/agents/mcp-server) · [Privacy / 隐私政策](https://you.com/privacy) · [Terms / 服务条款](https://you.com/terms) · [Support / 支持](https://github.com/youdotcom-oss/agent-skills/issues)

## Reviewer materials for both connections

| Connection | Authentication | Steps to reproduce |
| --- | --- | --- |
| `youdotcom-free` | None. No account, credentials, or review key. | Import the ZIP in a clean client, skip paid sign-in, and run the Free Search → Extract, direct PDF, and inaccessible URL cases in the [self-test](qoder-self-test.md#qoder-client-cases). Confirm calls use the free connection. |
| `youdotcom` | OAuth with an approved You.com test account entitled to the standard You.com MCP tools. The connection sends `X-Allowed-Tools` listing the six paid tools (`you-search,you-extract,you-research,you-finance,you-balance,you-discover`). | In Qoder, select the paid connection and complete authorization. Run the paid Search, Extract, and managed Research cases in the [self-test](qoder-self-test.md#qoder-client-cases), and confirm `tools/list` exposes those six tools. Then confirm the free prompts still work with both connections active and record which connection the agent picks. |

## Release gates

1. **Client:** The CLI package validator passed. Complete the Desktop and CLI prompt cases, save the redacted screenshots, and finish the self-test report.
2. **Attribution:** Trace one real free Search and one real paid Search from Qoder to the You.com usage report. Record UTC time, tool, version, connection, and redacted correlation IDs where available; confirm the downstream report distinguishes both calls as **Qoder**. Host identity is not marketplace-install attribution. Do not rely on direct HTTP tests or anonymous MCP counters for this check. If either real call cannot be separated from non-Qoder traffic, retain the observed report rows and pause submission. Do not add a custom header, attribution tag, or shared telemetry change.
3. **Publisher and deadline:** Confirm the verified You.com organization publisher and operator access in the [Publishing Center](https://open.qoder.com/extensions). [ITSYS-3386](https://linear.app/you/issue/ITSYS-3386/alibaba-qoder-self-serve-org-account-plus-dollar50k-credit-purchase) tracks the Qoder org account, not verified publisher access. [DX-1241](https://linear.app/you/issue/DX-1241/agent-stack-qoder-alibaba-ship-youcom-plugin-to-the-qoder-marketplace) has no due date; the launch channel mentions a sponsorship lock, not a confirmed plugin submission or featuring cutoff. Confirm the exact cutoff and time zone with the launch contact before promising a launch date.
4. **OAuth callback:** [Qoder documents](https://docs.qoder.com/developers/connectors/oauth) `https://mcp.qoder.com/api/mcp/oauth_callback` for production and the current test publishing page. The dedicated test pipeline uses `https://mcp-test.qoder.ai/api/mcp/oauth_callback`. Have the OAuth owner verify the applicable allowlist and compare the exact `redirect_uri` presented by the portal. The public OAuth challenge does not prove the callback is allowed.
5. **Approval before upload:** Show the final ZIP (with SHA-256), listing, screenshots, and report for approval. After explicit approval to upload, verify the portal parses the ID, version, all four skills, and both connections. Select no credentials for free. In the paid connection's private Review Test Materials, select **OAuth Authorization → Go to OAuth Sign-In**. Sign in with the approved You.com test account, review scopes, and wait for **Authorization Successful**. Confirm that the fetched connection metadata is correct. If either connector is misdetected or OAuth fails, stop. Do not put account details in the ZIP, public listing, or report.
6. **Submit and follow up:** Verify the final preview and submit only with explicit submission approval. With approval to notify, tell the launch contact once the submission is recorded. After approval, verify marketplace visibility and a fresh install of `youdotcom` `1.0.0`; confirm a free call works without You.com sign-in.
