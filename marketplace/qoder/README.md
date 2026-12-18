# You.com for Qoder

Search current documentation and changelogs, read public pages or PDFs, and get answers with links to the sources read. The plugin bundles the shared `you-web`, `you-research`, `you-finance`, and `you-discover` skills. It needs network access but installs no local server or dependencies.

Installing the plugin adds only these two MCP connections:

- **Free (`youdotcom-free`):** Use `you-search`, `you-extract`, and `you-discover` right away, without signing in to You.com or entering an API key. Extract reads one public URL at a time. Free usage is rate limited; sites may block retrieval, and some PDFs may not yield usable text.
- **Optional paid (`youdotcom`):** Adds paid `you-search`, `you-extract`, `you-research`, `you-finance`, `you-balance`, and `you-discover` after you authorize the connection and sign in to your You.com account. The connection sends `X-Allowed-Tools` with that list, so all six tools are available once authorized. Paid skills such as `you-research` and `you-finance` require this connection; `you-web` works on either. Account access and usage limits apply. No config or API key is required. Skip or decline paid sign-in to keep using the free tools.

Try asking:

- “Use You.com to find and read the official TypeScript release notes. Summarize the most recent stable release with citations.”
- “Read https://arxiv.org/pdf/1706.03762 with You.com. Summarize what the paper uses instead of recurrence and cite the PDF.”
- “Use paid You.com managed Research to compare Bun and Node.js compatibility for existing Node projects. Include sources.”

Qoder's built-in `WebSearch` and `WebFetch` remain available. Queries, public URLs, and research prompts sent through this plugin are processed under the [You.com Privacy Policy](https://you.com/privacy). If you uninstall the plugin, revoke any remaining OAuth grant on the provider side if you no longer want it active.
