# @youdotcom-oss/pi

You.com inference, skills, and MCP tools for Pi.

This package registers You.com as a model provider, registers bundled You.com
skills, and connects the You.com remote MCP servers through Pi's built-in MCP
support for web search, content extraction, research, finance, docs lookup,
and guidance on adding You.com APIs, MCP, and SDKs to agentic projects.
Search, extraction, discovery, and docs lookup are available without a key.
Using You.com models requires separate inference access.

## Install

```sh
pi install npm:@youdotcom-oss/pi
```

## What it includes

- The `youdotcom` model provider: You.com inference through the OpenAI-compatible
  Chat Completions API at `https://api.you.com/v1`.
- Skills from `./skills`: `you-web`, `you-research`, `you-finance`,
  `you-discover`
- MCP servers (tools named `mcp__<server>__<tool>`), registered one of two
  ways depending on the runtime:
  - Pi: `pi.registerMcpServer` at extension load.
  - omp (whose forked extension API has no `registerMcpServer`): the
    build-generated package `mcp.json` (from the repo-root `mcp.json`),
    discovered automatically as an extension package entry.
  - `you` — authenticated web search, content extraction, balance, discovery
  - `you-finance` — authenticated finance research
  - `you-research` — authenticated research synthesis
  - `you-free` — keyless web search, content extraction, and discovery (free endpoint)
  - `you-docs` — keyless You.com documentation search

## Inference

You.com models need Inference Router access on your account: purchased API
credits, or inference enabled by your account manager. See the
[models and pricing](https://you.com/product/inference-router/models). With
`YDC_API_KEY` set, your key saved with `/login` (Sign in with an API key, then
You.com), or an `apiKey` for `youdotcom` in Pi's `models.json`, pick a model with
`/model` or on the command line:

```sh
pi --model youdotcom/kimi-k3.1-pro
pi --list-models youdotcom
```

`--api-key` alone lists no You.com models; models are listed for the key from
one of those three.

Pi lists only models in the package's public catalog that `GET /v1/models`
confirms your key may use. Newly announced models require a package update.
A key without inference access lists no You.com models.

The provider checks on the first start, and again each time Pi refreshes model
catalogs (interactive startup and opening `/model`), so models appear after
you add credits and disappear when access ends. The result, including your
models' context size, max output, and prices, is saved for offline and
print-mode starts. Pi reuses a saved list only for the same key and filters
it against the installed public catalog. For a key without inference access,
startup skips its blocking check for an hour; the background check still runs.

Inference requests send `X-Client-Info: harness; client=pi`. A request that
already sets `X-Client-Info` keeps its own value.

To route through a proxy, set the base URL in Pi's `models.json`:

```json
{
  "providers": {
    "youdotcom": { "baseUrl": "https://proxy.example/v1" }
  }
}
```

The provider needs Pi 1.2 or later. If it can't load, for example on an
incompatible Pi, Pi shows a warning at startup and the skills and MCP tools
still load. On omp, whose extension API has no provider-object form of
`registerProvider`, only the skills and MCP tools load.

## Auth

- `you-free` and `you-docs` do not require auth.
- The keyed servers send `YDC_API_KEY` as a bearer token when it is set.
  Without it, the built-in OAuth flow offers sign-in (`/mcp login you`).
  - On Pi the key is read at extension load; after changing it, run
    `/reload`.
  - On omp the generated `mcp.json` resolves the key via a shell lookup when
    connecting; if the lookup cannot run (for example no POSIX shell), the
    header is omitted and OAuth is used instead.

## Configuration

Manage the servers with `/mcp` or your own `mcp.json` (see
https://pi.dev/docs/latest/mcp). A same-name `mcp.json` entry overrides the
package's registration, so you can adjust exposure, timeouts, or auth per
server without code changes. SDK sessions must add Pi's MCP extension to the
resource loader for these registrations to connect (see
https://pi.dev/docs/latest/sdk#codemode-mcp).

## Test

```sh
bun test
```
