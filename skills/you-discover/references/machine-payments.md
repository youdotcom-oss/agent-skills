# Machine payments (x402/MPP) over the REST API

On-demand reference for keyless pay-per-request: a client pays in USDC for a You.com REST API call with no API key and no account. This is guidance plus a compact skeleton, not a copy of a runnable file. Adapt it to the host; do not ship it verbatim as an executable script from this skill.

**Machine payments are a REST-only path.** The MCP server does not accept payment, so no MCP tool is payable. Use the REST API directly for x402 or MPP; use MCP when the caller can authenticate with `YDC_API_KEY` or OAuth.

## Confirm before every paid retry

This is a hard requirement for any client that follows this reference, including an agent carrying out the flow:

- After a `402`, show the user the cost in USDC, the rail (x402 on Base or Solana, or MPP on Tempo), and the endpoint.
- Wait for an explicit yes for that charge. Only then sign and retry.
- Do this before every paid retry. A previous yes, a `MAX_USDC` cap, and `DRY=1` do not authorize the next charge.
- If the user does not confirm, stop. Do not sign, submit, or resubmit.

Two protocols are supported and differ by rail. Confirm current coverage, endpoints, and pricing with the Docs MCP `searchDocs` tool before coding (canonical pages under https://you.com/docs/api-reference):

- **x402** — pays in USDC on Base or Solana over the HTTP `402` flow. The steps below are the x402 v2 shape.
- **MPP** (Machine Payments Protocol) — pays in USDC on Tempo, settling through Stripe.

Both currently cover the Web Search and Finance Research APIs. Verify the MPP request/response contract separately; do not assume it matches x402.

## The x402 flow

1. **`402 Payment Required`** — `POST` to the paid endpoint with no payment returns `402`. The priced requirements travel in a `payment-required` response header (x402 v2), not the JSON body.
2. **Show the cost and confirm** — show the USDC amount, the rail, and the endpoint, then wait for an explicit yes for this charge. Stop without signing if the user does not confirm. Repeat this gate for every later paid retry.
3. **Sign EIP-3009 authorization** — only after that yes, the client signs an off-chain authorization; the payer sends no on-chain transaction and pays no gas. A facilitator settles the payment on Base.
4. **Settled on Base** — retry the original request with the payment attached. The settlement receipt comes back in a `payment-response` header (`success`, `transaction`). Paid report endpoints then return a job id and a poll URL; simpler endpoints return the result directly.
5. **SIWX (CAIP-122) auth on the result URL** — if the result endpoint is SIWX-gated (confirm in Docs MCP), prove the same wallet paid with a base64-encoded `SIGN-IN-WITH-X` header.
6. **Result poll or direct read** — managed report endpoints are async (roughly 1-3 minutes); poll until the status is terminal. Priced search/contents calls return the result on the retry. A poll or retry that returns a new `402` is a new charge: show that cost and confirm again before signing.

## Dependencies and the version trap

Use `@x402/fetch@2.x` with `@x402/evm`, `@x402/extensions`, and `viem`. Do **not** use `x402-fetch@1.x`: it crashes on x402 v2 with `Cannot read properties of undefined (reading 'map')` because it expects requirements in the JSON body. `api.you.com` speaks x402 v2.

## Rules and gotchas

Treat these as hard requirements, not suggestions:

- **Show the cost and confirm before every paid retry.** Read the price from the `402`, show the USDC amount, rail, and endpoint, and wait for an explicit yes for that charge. Do not sign, submit, or resubmit without it. A cap or an earlier yes does not carry forward.
- **Requirements live in a header, not the body.** x402 v2 returns payment requirements in the `payment-required` response header. Reading them from the JSON body is the v1 bug that breaks `x402-fetch@1.x`.
- **The SIWX challenge comes back in a `401` JSON body**, not a `402` header, so the stock `wrapFetchWithSIWx` helper does not fire. Read `body['sign-in-with-x']` yourself. This applies only where the result endpoint is SIWX-gated; confirm the result-auth model in Docs MCP.
- **Not every `401` is a SIWX challenge.** Rate limits and proxy errors also return `401`. Check for `supportedChains` before treating a `401` as a challenge; fail fast otherwise.
- **The client generates the `nonce` and `issuedAt`.** The server sends neither, and `createSIWxPayload` only copies fields through. Omit them and the payload fails schema validation. The nonce must be alphanumeric.
- **The payer must be a plain EOA.** Smart-contract wallets that sign via ERC-1271/ERC-6492 (Coinbase Base Account, most modern smart wallets) pay successfully but then fail at the SIWX result-fetch step, which advertises `type: "eip191"` (plain `personal_sign` only). Use a plain private-key account until smart-wallet signature verification ships.
- **Any server-supplied result/task URL must stay on-origin.** Resolve it against `https://api.you.com`. Reject any absolute off-origin URL (it would send proof-of-wallet to another host) and fail fast if the URL is missing.
- **On a terminal non-success status, report `status` + `body`.** Do not dereference an absent output or result field — the user already paid, so say why instead of crashing on an undefined field.
- **Parse untrusted `401` bodies defensively.** Server-controlled JSON drives control flow; guard every field access and fall back to a clear error rather than throwing on shape.

## Spend discipline

- Enforce a hard `MAX_USDC` cap and check it **before** a signature exists. If the offered price exceeds the cap, stop without signing. The cap is a ceiling, not consent: a price under the cap still needs the confirmation above.
- `DRY=1` is a rehearsal mode: after the user has seen the cost and agreed to a no-spend rehearsal, sign the payment and stop before submitting it, so the user can verify the signed header without spending. Do not treat `DRY=1` as permission to submit.

## Skeleton

The shape to implement, not the full file. Confirm the exact endpoint path, result-auth model, and field names via Docs MCP before coding.

```text
request POST <paid endpoint> (no payment)
  -> 402  (requirements in payment-required header)
selectWithCap(version, requirements)
  -> pick exact / eip155:8453, fail if none
  -> usdc = amount / 1e6; throw if usdc > MAX_USDC
  -> return chosen requirement
show the user the USDC amount, rail, and endpoint
wait for an explicit yes for this charge
  -> if the user does not confirm: stop without signing
sign EIP-3009 authorization (no gas; facilitator settles)
  -> if DRY=1: log signed header, exit 0
retry request with payment attached
  -> 202, payment-response header: success, transaction
  -> body: result, or { jobId, poll_url } for async reports
resolve any server-supplied result/task URL against https://api.you.com
  -> reject if origin !== https://api.you.com
  -> fail fast if missing
loop for async reports (timeout ~5m, sleep 5s):
  fetch result/task URL
    if 401 and SIWX-gated:
      challenge = body['sign-in-with-x']; if no supportedChains, fail fast
      chain = find supportedChains chainId === eip155:8453, type === eip191
      info = { ...challenge.info, chainId, type, nonce (alphanumeric), issuedAt (ISO) }
      retry with SIGN-IN-WITH-X = encodeSIWxHeader(createSIWxPayload(info, account))
  if res.status in (401, 403): report auth failure, exit 1
  if status terminal:
    if no output/result: report status + body, exit 1   # paid but failed
    deliver result
```

## Related

- Transport choice and the MCP-vs-REST decision: [search and extract integration reference](search-extract-integration.md).
- You.com API reference: https://you.com/docs/api-reference
