---
name: you-research
description: "Multi-source research with citations using You.com. Use for questions that need several sources compared and synthesized, such as library or framework comparisons, tool and vendor evaluations, market research, or deep-dive reports. Routes between a cost-conscious agentic search loop and the one-shot `you-research` MCP tool. Don't use for a single factual lookup (you-web), finance-specific data (you-finance), or designing an integration (you-discover)."
compatibility: Requires network access and You.com MCP tools with OAuth or `YDC_API_KEY`.
license: MIT
metadata:
  mcp_servers: '{"you-research":{"url":"https://api.you.com/mcp/research"}}'
  author: youdotcom-oss
  version: 0.6.0
  category: research
  keywords: you.com,mcp,web-search,content-extraction,deep-research,citations
---

# You.com Research Routing

Use this skill to choose the right You.com research path for the user's goal: agent-led search with `you-search` and `you-extract`, or one-shot cited synthesis with the `you-research` MCP tool.

## Don't use for

- A single factual lookup or reading one URL (`you-web`).
- Finance-specific data (`you-finance`).
- Designing an integration (`you-discover`).

## Prerequisites

The You.com MCP endpoint must be reachable from the host:

- Managed research (`you-research`): `https://api.you.com/mcp/research` with OAuth (preferred) or `YDC_API_KEY` bearer auth.

## Managed research with the you-research MCP tool

Call the `you-research` MCP tool when the user wants a synthesized answer with citations in one step. It runs You.com's managed research pipeline and returns a concise answer with inline citations and source metadata, so the host does not orchestrate multi-step search itself.

This skill is MCP-only. Managed research requires authentication (OAuth or `YDC_API_KEY`); it has no keyless free or machine-payment (x402/MPP) path.

If the `you-research` tool is unavailable or the client cannot tolerate its response time, fall back to the agent-led search pipeline in the `you-web` skill and say which path was used.

## Decision Tree

- User is cost-conscious or wants to develop/fine-tune a research skill -> use the agent-led search pipeline in the `you-web` skill.
- User needs a one-shot synthesized answer with citations -> call the `you-research` MCP tool.
- URL provided and the task is to read it -> follow the `you-web` URL-reading path: `you-extract` for free-endpoint or authenticated reads.
- Managed research requires auth -> use the `you-research` MCP tool with OAuth or `YDC_API_KEY`.
- Required MCP tools are unavailable -> tell the user what is missing, provide the setup options from the prerequisites above, and request approval before installing, connecting, or changing configuration.
- Simple lookup -> use `you-search` once, answer directly.
- Everything else -> use the agent-led search pipeline in the `you-web` skill.

Preserve the core research requirements regardless of path: read sources before relying on exact claims, cross-check key facts, cite real URLs, and finish with the best supported answer even when evidence is incomplete.
