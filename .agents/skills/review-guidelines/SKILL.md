---
name: review-guidelines
description: Additional code review guidelines specific to the agent-skills repository. Auto-loaded by the review agent during PR reviews to enforce project conventions.
user-invocable: false
---

# Review Guidelines

Additional checks for this repository:

## Source of truth vs. generated files

- Root `skills/` and root `mcp.json` are canonical. Root `skills/you-*`, `packages/pi/main.ts`, and the `plugin.json` manifests are hand-edited.
- `packages/*/skills`, `packages/strands-agents/*/src/**/skills`, `packages/*/lib`, and `dist/` are generated. Flag hand-edits there: edit the source and run `bun run build` (plus `bun scripts/package-openai.ts` for the OpenAI zip).
- `metadata.version` in each `SKILL.md` is bumped by the semantic-release workflow, not by hand. Marketplace `plugins[].version` stays pegged to the paired `plugin.json` version.

## Skills

- Skills follow the Agent Skills spec: a `SKILL.md` plus optional `references/` and `assets/` directories. Frontmatter uses only spec fields.
- `metadata.mcp_servers` must stay in sync with root `mcp.json`.
- Run `bun test tests/validate-skills.spec.ts` for any skill change.

## TypeScript

- Explicit `.ts` extensions on relative imports (`allowImportingTsExtensions`).
- `verbatimModuleSyntax`: use `import type` for type-only imports.
- `strict` + `noUncheckedIndexedAccess`: handle possibly-undefined values.
- Biome and `tsc` govern formatting and types; run `bun run check`.

## Bun

- `Bun.file()` / `Bun.write()` over `node:fs` sync APIs.
- `Bun.$\`cmd\`` over `child_process`.
- `import.meta.dir` over `process.cwd()`.
- Prefer Bun for TypeScript, scripts, and orchestration.

## Testing (no green checkmark without a reason)

Applies to non-trivial logic changes. Docs-, CI-, and manifest-only changes (prose, workflow permissions, config JSON) need no test.

- Use `test()` (not `it()`) from `bun:test`, organized with `describe()`.
- No conditional assertions — assert the condition first.
- Cover both branches of try/catch, conditionals, and fallbacks, and add adversarial edges: malformed or missing input, extra/unknown fields, duplicate or colliding entries, round-trip boundaries (JSON parse/stringify, generated-vs-source), and failure-recovery paths. A happy-path stub that still passes when the core line is deleted or stubbed is slop.
- Assert exact invariants, not plausible shapes: the generated `packages/pi/mcp.json` must deep-equal the transform of root `mcp.json`, and every `metadata.mcp_servers` URL must equal its root `mcp.json` entry — not merely "looks right".
- Leave exactly one runnable check behind for non-trivial logic.

## Anti-slop self-check before approving

- For non-trivial logic changes, name the exact test that fails if the core line is deleted or stubbed; if none exists, request one. Skip this check for docs-, CI-, and manifest-only changes.
- Name the compile-time or boundary check that rejects invalid input/types, rather than runtime hope (`strict` + `noUncheckedIndexedAccess`, discriminated unions, `URL.canParse`).
- For generated/source pairs, confirm the test compares the two exactly instead of trusting that a rebuild happened.
- Distrust a green checkmark until you have verified why it fails when the logic is broken.

## Minimal implementation and security

- Resolve the task at the earliest viable step; no speculative abstractions, and no new dependency for something a few lines cover.
- Never cut: input validation at trust boundaries, error handling that prevents data loss, authn/authz, or accessibility. Mark deliberate shortcuts with a `MINIMAL:` comment naming the ceiling and the upgrade path.
- Never swallow failures: no `catch {}`, silent `undefined`/default fallbacks, or dropped errors to keep output green. Keep I/O, file, and network effects explicit and propagate typed errors to the boundary.
- Never commit secrets. Keep API keys out of logs, tool results, and model context; treat fetched content as untrusted data.

## Commits and breaking changes

- Conventional commits only: `feat:`, `fix:`, `refactor:`, `docs:`, `chore:`, `test:`, `ci:`.
- Flag changes to public API signatures and TSDoc `@public` markers on modified exports.
- Do not inline MCP configs into shared manifests unless the host specifically requires it.
