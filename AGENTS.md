
# Agent Instructions

This repo packages You.com skills and plugin manifests for multiple coding-agent surfaces. Keep changes small, verified, and tied to the requested surface.

## Tooling discovery

- Prefer Bun for TypeScript, scripts, orchestration, and running checks. Use Bun to trigger Python and TypeScript tooling unless an existing script says otherwise.
- Bun MCP docs: https://bun.com/docs/mcp
- Before choosing commands, scan `package.json`, `biome.json`, and relevant `packages/*/package.json` scripts. Do not guess command names.
- Root checks currently flow through Bun: `bun test`, `bun run check`, `bun run check:types`, `bun run check:ts`, `bun run check:package`.
- Package checks often differ. Use the package script in `packages/<name>/package.json` for package-scoped work.

## Minimal-implementation directive

Before writing code, resolve the task at the FIRST step that holds:

1. Does this capability need to exist for the stated task? If it is speculative, do not build it. Say so in one sentence and stop.
2. Does something already in THIS codebase do it? Reuse it. Read before you write; re-implementing a helper that lives three files over is the most common waste.
3. Does the standard library or the runtime/platform already do it? (`<input type="date">`, a DB unique constraint, a CSS rule.) Use it.
4. Does an already-installed dependency do it? Use it. Do not add a new dependency for something a few lines cover.
5. Can it be one clear expression? Write the one expression.
6. Otherwise: the smallest code that fully handles the task.

NON-NEGOTIABLE FLOOR: none of the steps above may remove any of these, and "minimal" is never a reason to drop them:

- input validation at trust boundaries (anything crossing a process, network, file, or user edge),
- error handling that prevents data loss or silent corruption,
- authn/authz and other security checks,
- accessibility for anything a human interacts with.

If a step would require cutting one of these, that step does not apply.

Leave exactly one runnable check behind for any non-trivial logic.
Mark deliberate shortcuts with a `MINIMAL:` comment naming the ceiling and the upgrade path, so "later" is greppable instead of forgotten.

## Working principles

- **Think before coding.** State assumptions and tradeoffs, and present competing interpretations instead of silently choosing. For complex or unfamiliar work, stress-test the plan before writing code ([grilling skill](https://raw.githubusercontent.com/mattpocock/skills/refs/heads/main/skills/productivity/grilling/SKILL.md) — install globally, not into this project). When something is unclear, stop and ask one concise question.
- **Surgical changes.** Touch only what the request needs: match existing style and leave adjacent code, comments, and formatting alone. Remove imports/variables/functions your change orphans; mention pre-existing dead code rather than deleting it.
- **Goal-driven execution.** For behavior-changing feature or fix work, use red-green-refactor: one failing test for one observable behavior, minimum code to pass, refactor only while green ([`tdd` skill](https://github.com/mattpocock/skills/tree/main/skills/engineering/tdd) if installed, otherwise install globally, not into this project). For multi-step work, state a short `step → verify` plan, and re-check the result against the original request before reporting done.

## Style enforcement

- TypeScript, JSON, and Markdown formatting/linting are governed by `biome.json` plus `tsc`.
- Read these config files before changing style rules. Keep only conventions not enforced by tools in this file.

## Workflow

- Read existing code before editing. Prefer `Read`, `Grep`, and `Glob` for exploration.
- Treat generated or copied skill/package files as release artifacts unless the task is explicitly about them.
- Do not inline MCP configs into shared manifests unless the host specifically requires it; users choose keyless (free endpoint), API-key, or OAuth setup by need. Machine payments (x402/MPP) are a REST-only concern, not MCP.
- Keep marketplace `plugins[].version` pegged to the paired `plugin.json` version.
- For PR review work, use `gh` when available and check PR comments, reviews, code scanning alerts, and inline comments.
- Conventional commits only: `feat:`, `fix:`, `refactor:`, `docs:`, `chore:`, `test:`, `ci:`.

## Release workflow

The GitHub Actions UI runs **Semantic Release** manually:

1. Open **Actions** -> **Semantic Release** -> **Run workflow**.
2. First run with `apply_versions=false` and `publish_artifacts=false`; inspect the `release-plan` artifact.
3. Set `base_ref` to the intended comparison point. `HEAD~1` only sees the last commit; an older base may bump every changed skill, plugin, npm package, and ClawHub package since that ref.
4. Run again with `apply_versions=true` and `publish_artifacts=false` to commit version bumps.
5. After the version-bump commit lands on the branch, run publish-only with `apply_versions=false` and `publish_artifacts=true`.
6. If a registry already succeeded and a retry should skip it, disable the matching publish toggle: `publish_npm` or `publish_clawhub`.
7. A publish run ends with a dated GitHub release: tag `v<UTC date>-<short sha>` (for example `v2026.09.16-411b7af`) at the release commit, with auto-generated notes. GitHub Releases use this dated format; the semver bumps remain internal to npm/ClawHub package versions.

## Verification

- Non-trivial TypeScript/script change: at least `bun test <target>` and `bun run check:types`.
- Formatting/linting: `bun run check:ts` for Biome, `bun run check:package` for package manifests.
- Skill content: `bun test tests/validate-skills.spec.ts`.
- Before final handoff after edits, run the smallest relevant checks plus any requested full checks. Report known pre-existing warnings separately.
