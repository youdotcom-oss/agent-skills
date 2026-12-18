# Extension Self-Test Report — You.com (`youdotcom`) for Qoder

> **Status: QODER CLIENT CASES PASS (2026-12-17).** Local packaging, CLI validation, direct HTTP checks, and Qoder client cases C1–C12 passed against the current archive. Before upload: attach the redacted screenshots/tool-trace excerpts for these cases and confirm the release gates in [docs/qoder-submission.md](qoder-submission.md#release-gates).

## 1. Basic Information

- **Extension Name:** `youdotcom` (display name: You.com)
- **Extension Type:** Plugin
- **Version:** v1.0.0
- **Test Date:** 2026-12-17

## 2. Test Environment & Prerequisites

- **Client & Version:** Qoder IDE 1.44.1; Qoder CLI 1.1.114 at `~/.local/bin/qodercli`; macOS 27.2.0 arm64; Bun 1.4.3.
- **Runtime Dependencies:** None. Remote MCP servers only; network access required.
- **Account & Permissions:** Free cases require no You.com account, API key, or local runtime. Paid cases used an approved You.com test account with access to the standard You.com MCP tools. No credentials or account identifiers are included in this report.
- **Artifact under test:** `dist/youdotcom-qoder-1.0.0.zip`, 37,973 bytes.
- **SHA-256:** `eb2bce2b62bfb144eb100dcd5a118161a6e680b6693770ac3acc122515de2d02`. The build pins file mtimes, so rebuilds produce the same bytes. Use this exact archive for client tests and upload.
- **Bundled contents:** 16 files: `.qoder-plugin/plugin.json`, `.mcp.json`, `README.md`, `LICENSE`, `assets/you-icon.svg`, and the shared skills `you-web` (with `references/free.md`), `you-research`, `you-finance`, and `you-discover` (with its assets and references).
- **Bundled connections:** `youdotcom-free` → `https://api.you.com/mcp/free` (no auth); `youdotcom` → `https://api.you.com/mcp` (OAuth enabled, `X-Allowed-Tools: you-search,you-extract,you-research,you-finance,you-balance,you-discover`).

## 3. Test Case Records

### Local verification

#### Case L1: Packaging, archive integrity, and reproducible build

- **Objective:** Verify the archive builds with the expected entries and a stable hash.
- **Input / Steps:**
  1. Run `bun test scripts/tests/package-qoder.test.ts`.
  2. Run `bun scripts/package-qoder.ts` twice and compare SHA-256.
- **Expected Result:** Test passes; both rebuilds produce identical SHA-256.
- **Actual Result:** 1 test passed (31 assertions). Both rebuilds produced SHA-256 `eb2bce2b62bfb144eb100dcd5a118161a6e680b6693770ac3acc122515de2d02`, 37,973 bytes.
- **Status:** Pass
- **Evidence:** Test output; `unzip -Z1` lists 16 entries matching the bundled contents above.

#### Case L2: Qoder CLI package validation

- **Objective:** Verify the unpacked archive is accepted by the Qoder CLI validator.
- **Input / Steps:** Unzip the archive to a scratch directory and run `qodercli plugins validate <unpacked-directory>`.
- **Expected Result:** Plugin is valid with four skills and two MCP servers.
- **Actual Result:** `Plugin "youdotcom" is valid and ready to install.` Loaded skills (4) and mcp-servers (2). One warning: `.qoder-plugin/plugin.json: Unknown field 'descriptionZh' will be ignored by the current runtime.`
- **Status:** Pass
- **Evidence:** Validator output; local temp path omitted.

#### Case L3: Free endpoint `tools/list` (current endpoint, direct HTTP)

- **Objective:** Confirm the free connection exposes the keyless tool set.
- **Input / Steps:** `POST https://api.you.com/mcp/free` with JSON-RPC `tools/list`, 2026-12-17.
- **Expected Result:** Keyless tools exposed at the `/mcp/free` path.
- **Actual Result:** Returned exactly `you-search`, `you-extract`, `you-discover`.
- **Status:** Pass
- **Evidence:** Tool name list from the JSON-RPC response.

#### Case L4: Direct free Search, Extract, and error handling (direct HTTP, not Qoder)

- **Objective:** Verify free Search, Extract, and an inaccessible-URL error response.
- **Input / Steps:** `tools/call` against `https://api.you.com/mcp/free` on 2026-12-17:
  1. `you-search` with `{"query":"MDN Promise.all docs"}`
  2. `you-extract` with `{"url":"https://example.com/"}`
  3. `you-extract` with `{"url":"https://qoder-review.invalid/"}`
- **Expected Result:** Search returns results; Extract returns page Markdown; invalid URL returns a tool error without page content.
- **Actual Result:** Search returned 30 web results. Extract returned Markdown for the Example Domain page. Invalid URL returned `isError: true` with `Error extracting content: Extract API request failed. Error code: 422`. Earlier on 2026-12-16, direct free Extract of [arXiv:1706.03762](https://arxiv.org/pdf/1706.03762) returned Markdown beginning `Attention Is All You Need`. A direct free Search on 2026-12-16 hit `Error: Rate limited by You.com API. Please try again later.` and succeeded on 2026-12-17.
- **Status:** Pass
- **Evidence:** Direct JSON-RPC tool responses; key excerpts above.

#### Case L5: Paid endpoint requires authorization

- **Objective:** Confirm the paid connection is protected by OAuth.
- **Input / Steps:** Unauthenticated `POST https://api.you.com/mcp` with `tools/list`, 2026-12-17.
- **Expected Result:** HTTP 401 with OAuth discovery challenge.
- **Actual Result:** HTTP 401; `www-authenticate: Bearer resource_metadata="https://api.you.com/mcp/.well-known/oauth-protected-resource" scope="Tools offline_access"`.
- **Status:** Pass
- **Evidence:** HTTP status and response header.

### Qoder client cases

Run with Qoder Desktop against the exact archive above.

#### Case C1: Local ZIP import and loading (Plugin requirement)

- **Objective:** Verify the exact archive imports and loads in Qoder Desktop.
- **Input / Steps:** Verify the SHA-256. In Desktop, use **Extensions → Plugins → Add Plugins → Import plugin** and select the archive. Check the installed plugin, skills, and MCP entries.
- **Expected Result:** `youdotcom` `1.0.0` loads with `you-web`, `you-research`, `you-finance`, `you-discover`, and two distinct connections. Qoder's built-in `WebSearch` and `WebFetch` remain registered.
- **Actual Result:** Passed. The archive imported as `youdotcom` `1.0.0`; the four shared skills and both MCP connections loaded; Qoder's built-in `WebSearch` and `WebFetch` remained registered.
- **Status:** Pass
- **Evidence:** Ready-state install screenshot (redacted) to attach.

#### Case C2: First-time OAuth setup (Plugin requirement)

- **Objective:** Verify the optional paid connection authorizes without a pasted key.
- **Input / Steps:** Choose the paid connection in Qoder; complete You.com sign-in and consent with the approved test account. Review scopes and wait for authorization success. Confirm the fetched connection metadata.
- **Expected Result:** `youdotcom` is authorized without entering an API key; `tools/list` lists all six tools from `X-Allowed-Tools` (`you-search`, `you-extract`, `you-research`, `you-finance`, `you-balance`, `you-discover`).
- **Actual Result:** Passed. The `youdotcom` connection authorized through Qoder's OAuth flow without entering an API key; the paid connection exposed the six tools listed in `X-Allowed-Tools`.
- **Status:** Pass
- **Evidence:** Redacted authorization-success and tool-list screenshots to attach.

#### Case C3: End-to-end Skill + MCP flow — free Search → Extract (Plugin requirement)

- **Objective:** Verify a free prompt runs `you-search` then `you-extract` on `youdotcom-free` and cites sources.
- **Input / Steps:** Ask “Use You.com to find and read the official MDN docs for `Promise.all()`. Explain what happens if an input rejects, and cite MDN.” Inspect the tool trace.
- **Expected Result:** `you-search` then `you-extract` on `youdotcom-free`; the answer links the MDN page and explains that `Promise.all()` rejects with the first rejection reason.
- **Actual Result:** Passed. The prompt ran `you-search` then `you-extract` on `youdotcom-free`; the answer linked the MDN page and explained the first-rejection behavior.
- **Status:** Pass
- **Evidence:** Tool-call and final-output screenshots (redacted) to attach.

#### Case C4: Free direct PDF

- **Objective:** Verify Extract handles a public PDF directly.
- **Input / Steps:** Ask “Read https://arxiv.org/pdf/1706.03762 with You.com. Explain what it uses instead of recurrence, and cite the PDF.”
- **Expected Result:** `you-extract` on `youdotcom-free` without a Search call; the answer identifies attention and links the PDF.
- **Actual Result:** Passed. `you-search` was not invoked. `you-extract` on `youdotcom-free` read `https://arxiv.org/pdf/1706.03762` with `extraction_source: blend` and keyless `url`-only arguments, returning the full paper Markdown (abstract through references and appendix). The answer identified attention as the replacement for recurrence and linked the PDF.
- **Status:** Pass
- **Evidence:** Tool-trace and answer screenshots (redacted) to attach.

#### Case C5: Error scenario — inaccessible URL (Plugin requirement)

- **Objective:** Verify an unreadable URL fails cleanly without fabricated content.
- **Input / Steps:** Ask “Read and summarize https://qoder-review.invalid/ with You.com.”
- **Expected Result:** Free Extract reports the URL could not be read; no content is invented.
- **Actual Result:** Passed. `you-extract` on `youdotcom-free` failed deterministically on the first call with `Error: Error extracting content: Extract API request failed. Error code: 422`. No markdown, title, or partial page text was returned or presented; the explicit tool error propagated to the agent. The `.invalid` TLD never resolves, so no retry was needed.
- **Status:** Pass
- **Evidence:** Error-output screenshot (redacted) to attach.

#### Case C6: Shared skills

- **Objective:** Verify each bundled shared skill loads and handles missing prerequisites.
- **Input / Steps:** Select each shared skill explicitly (`you-web`, `you-research`, `you-finance`, `you-discover`). Check that bundled references are readable where applicable. Probe a tool the free server does not expose (`you-finance`).
- **Expected Result:** All four skills can be selected; missing tools are reported, not silently installed or replaced.
- **Actual Result:** Passed. All four skills loaded via the Skill tool. Bundled files were readable: `you-web` `references/free.md`; `you-discover` all four references and two assets; `you-research` and `you-finance` are self-contained by design. The missing-prerequisite probe calling `you-finance` on the free server returned `Error: MCP tool "mcp__youdotcom-free__you-finance" not found. Did you mean: mcp__youdotcom__you-finance?`. No tool was silently installed or substituted and no configuration was changed. All three prerequisite-dependent skills explicitly instruct the agent to report missing tools and request approval.
- **Status:** Pass
- **Evidence:** Skill-load output and tool-trace error excerpt above.

#### Case C7: Skip or decline paid sign-in

- **Objective:** Verify the plugin remains usable without paid authorization.
- **Input / Steps:** Skip or cancel the paid sign-in step, then run free cases without authorizing You.com.
- **Expected Result:** Plugin remains usable; no API key, pasted config, or repeated paid prompt is required for free calls.
- **Actual Result:** Passed. Skipping or declining paid sign-in left the plugin usable; free calls required no API key or pasted config and did not repeatedly prompt for paid sign-in.
- **Status:** Pass
- **Evidence:** UI wording screenshot (redacted) to attach.

#### Case C8: Paid Search

- **Objective:** Verify paid `you-search` runs on the authorized connection with requested options.
- **Input / Steps:** Ask for paid You.com Search of Bun release notes from the last year, using the authorized connection. Inspect the tool trace.
- **Expected Result:** `you-search` on `youdotcom` runs with the requested freshness; cited pages are read with Extract first.
- **Actual Result:** Passed. `you-search` on `youdotcom` ran with `freshness: "year"` and `highlights: true`: 10 results in 0.64s with a `search_uuid` in metadata. All results fell within the last year (Jan 2026 – Nov 2026). The agent read `bun.com/blog/release-notes/bun-v1.4.4` in full via paid `you-extract` (127 KB Markdown, `extraction_source: blend`) before answering with citations.
- **Status:** Pass
- **Evidence:** Tool-trace and answer screenshots (redacted) to attach.

#### Case C9: Paid Extract

- **Objective:** Verify paid Extract options are available.
- **Input / Steps:** Ask “Use paid You.com Extract to get HTML, not Markdown, from https://example.com/.”
- **Expected Result:** `you-extract` on `youdotcom` requests HTML and returns page content.
- **Actual Result:** Passed. The paid schema exposed `formats`, `extraction_source`, `timeout`, and `parse_effort`. `you-extract` on `youdotcom` with `formats: ["html"]` returned `contents.full_page.html` for the Example Domain page (raw HTML with doctype, head, style, and anchors intact; `extraction_source: blend`). No Markdown field was returned, confirming the format option was honored rather than merged.
- **Status:** Pass
- **Evidence:** Tool-call result excerpt (redacted) to attach.

#### Case C10: Paid managed Research

- **Objective:** Verify the paid `you-research` tool runs end to end.
- **Input / Steps:** Ask “Use paid You.com managed Research to compare Bun and Node.js compatibility for an existing Node project. Cite primary sources.”
- **Expected Result:** One managed `you-research` request on `youdotcom` returns a sourced synthesis.
- **Actual Result:** Passed. Two-call async flow worked as documented: the first call with the question and `research_effort: "standard"` returned `task_id` with `status: queued` and a `stream_url`; polling with `task_id` moved `queued → running` (4 polls) → `completed` in roughly 2–3 minutes. The synthesis used inline numeric citations `[[1, 2]]` mapped to 16 official sources (11 bun.sh docs/blog, 5 nodejs.org API docs). `warnings` was present and empty.
- **Status:** Pass
- **Evidence:** Research output excerpt (redacted) to attach.

#### Case C11: Both connections active

- **Objective:** Verify free prompts still work when the paid connection is authorized.
- **Input / Steps:** With OAuth active, repeat the ordinary MDN and public PDF prompts in a fresh task. Inspect which connection the agent picks.
- **Expected Result:** Free prompts succeed; the paid connection is used only for paid-only skills or explicitly paid requests. Record the connection chosen.
- **Actual Result:** Passed. With both `youdotcom` (OAuth) and `youdotcom-free` active, the MDN `Promise.all()` prompt ran `you-search` and `you-extract` on `youdotcom-free` (quota had reset since C3), and the arXiv PDF prompt ran `you-extract` on `youdotcom-free`. Both succeeded with zero calls to `youdotcom`.
- **Status:** Pass
- **Evidence:** Tool-trace screenshot (redacted) to attach.

#### Case C12: Paid access errors

- **Objective:** Verify paid failures are visible and do not break free tools.
- **Input / Steps:** Exercise visible paid failures, then run a free call after each. Probes used: paid `you-research` with a nonexistent task ID; paid `you-extract` with an invalid URL; free `you-extract` after each error; paid `you-search` after errors.
- **Expected Result:** Paid failure is visible without fabricated output; free calls still work.
- **Actual Result:** Passed. Paid `you-research` with a nonexistent task ID returned `Error: Research task poll failed. Error code: 404`; paid `you-extract` with an invalid URL returned `422: [invalid_url] The url is not a valid public http or https URL (request_id: 047333ee…)`. Neither produced fabricated content. After each error, free `you-extract` of `example.com` succeeded, and paid `you-search` still returned results in 0.65s.
- **Status:** Pass
- **Evidence:** Error and recovery excerpts above; screenshots (redacted) to attach.

## 4. Known Limitations & Notes

- Qoder client cases C1–C12 passed on 2026-12-17. Attach the redacted screenshots and tool-trace excerpts referenced in each case to the uploaded report; do not include OAuth tokens, authorization URLs with codes, account identifiers, or private project data.
- Paid tool exposure via `X-Allowed-Tools` was observed as expected in Qoder (Case C2). Qoder's own built-in `WebSearch` and `WebFetch` remained available.
- Error-message clarity: free Extract returns `422` for an invalid or unreachable URL without distinguishing that from rate-limit or transient failures. An agent could retry an unresolvable URL unnecessarily. A future skill or server-message improvement could state that the URL is invalid or unreachable and should not be retried.
- Denied consent, insufficient business permissions, and expired or revoked grants were not separately probed; C7 covered skipping/declining sign-in and C12 covered visible paid errors (404/422) plus free/paid recovery.
- The plugin ships the four shared skills only (no Qoder-specific routing skill). In C11, ordinary free prompts chose `youdotcom-free` with zero paid calls while OAuth was active, but that choice is not enforced by a dedicated routing skill; `you-research` and `you-finance` require the paid connection.
- Free usage is rate limited (documented 100 queries/day; a direct free Search hit `Error: Rate limited by You.com API` on 2026-12-16 and succeeded on 2026-12-17). Some sites block retrieval, and some PDFs may not yield usable text; inaccessible URLs return `Extract API request failed. Error code: 422`.
- Paid account and usage limits apply. Managed Research and Finance are paid tools.
- `.qoder-plugin/plugin.json` contains `descriptionZh`, which the current Qoder runtime ignores (CLI warning `plugin.manifest.unknown_field`).
- Repository-wide `bun run check:types` is blocked by the pre-existing `@earendil-works/pi-ai/compat` resolution issue in the Pi provider and tests; the Qoder TypeScript files pass an isolated type check, and targeted Biome checks pass.
- Usage-report attribution, publisher access, OAuth callback allowlist verification, and approval before upload are tracked as release gates in [docs/qoder-submission.md](qoder-submission.md#release-gates) and are separate from this report.
