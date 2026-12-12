# Contributing

This repository packages You.com skills and plugin manifests for multiple
coding-agent surfaces. It ships the shared `skills/` plus per-host packages
(Pi, OpenCode, OpenClaw, DeepSeek Harness, Strands Agents) and the Claude,
Codex, Cursor, Kimi, Grok, Antigravity, and GitHub Copilot plugin manifests.

## Pull requests

We **do not accept pull requests from outside contributors.** All files require
review from the You.com DX team (see `.github/CODEOWNERS`), and pull requests
opened by non-maintainers will be closed without review.

If you spot a problem, please **file an issue** instead.

## Issues

Issues are welcome. Before filing:

1. Search [existing issues](https://github.com/youdotcom-oss/agent-skills/issues)
   to avoid duplicates.
2. Use an issue template (**Bug report**, **Feature request**, or **Agent plugin request**).
3. Name the affected surface: the skill (for example `you-web`), the host or
   plugin (`pi`, `opencode`, `openclaw`, `strands-agents`, Claude Code, Codex,
   Cursor, ...), and versions.
4. For MCP problems, include the endpoint you used
   (`https://api.you.com/mcp`, `/finance`, `/research`, or `/free`), your MCP
   client and version, and any relevant logs. Redact API keys and personal data.

For account, billing, or API-key help, contact
[support@you.com](mailto:support@you.com) instead of opening an issue.

## For maintainers

- Canonical sources: root `skills/` and root `mcp.json`. `packages/pi/main.ts`
  and the `plugin.json` manifests are hand-maintained.
- Generated artifacts (host skill copies, package `lib/`, and `dist/`) come from
  `bun run build` and `bun scripts/package-openai.ts`. Do not hand-edit them.
- Checks: `bun run check`, `bun test`, and `bun test tests/validate-skills.spec.ts`
  (plus `bun run test:python` when the Python package changes).
- Use conventional commits only: `feat:`, `fix:`, `refactor:`, `docs:`,
  `chore:`, `test:`, `ci:`.
- Releases run through the **Semantic Release** GitHub Actions workflow
  (`workflow_dispatch`); see `AGENTS.md` for the ordered steps.
