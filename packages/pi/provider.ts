// Pi resolves only a fixed set of pi-ai specifiers for extensions (root, /compat, /models,
// /oauth, /providers/all). /compat re-exports the lazy API wrappers; /api/* does not resolve.
// @earendil-works/pi-coding-agent resolves to the host's own copy, so getAgentDir() follows the
// host's agent directory (--agent-dir, PI_CODING_AGENT_DIR, or a distribution's configDir).

import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  envApiKeyAuth,
  type Model,
  openAICompletionsApi,
  type Provider,
  type ProviderStreams,
  type RefreshModelsContext,
  type StreamOptions,
} from '@earendil-works/pi-ai/compat'
import { getAgentDir, readStoredCredential } from '@earendil-works/pi-coding-agent'
import snapshot from './models.json' with { type: 'json' }

const PROVIDER_ID = 'youdotcom'
const BASE_URL = 'https://api.you.com/v1'
const API_KEY_ENV = 'YDC_API_KEY'
const MODELS_TIMEOUT_MS = 15_000
// First run only: the check blocks startup so a key with inference access has models before
// Pi picks the initial model. Short, because a key without access must not slow startup.
// MINIMAL: a slower gateway gets no models on the first start until the background refresh
// lands; raise the cap or show a startup notice if first-start reports show up.
const FIRST_RUN_TIMEOUT_MS = 5_000
// How long a saved "no inference access" result skips the blocking startup check. Interactive
// starts and opening /model still check in the background, so a key that gains access within
// the window lists models right away; Pi only picks one as the default from the next start.
const NO_ACCESS_RECHECK_MS = 60 * 60 * 1000
const CLIENT_INFO_HEADER = 'X-Client-Info'
// Same grammar as the You.com MCP server and SDKs (source token first). The inference gateway
// does not record this header yet; Pi's own User-Agent (pi/<version>) is recorded today.
const CLIENT_INFO = 'harness; client=pi'

type YouDotComModel = Model<'openai-completions'>

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const tokenLimit = (value: unknown, fallback: number) =>
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : fallback

/**
 * The public Inference Router lineup at release time. Never listed on its own: it supplies
 * reasoning, thinking levels, and request compatibility, which `GET /v1/models` does not carry.
 * Only models in it are listed.
 *
 * MINIMAL: hand-maintained; a model added to the API stays hidden until it is added here. Add a
 * sync script (needs a key, since `/v1/models` is authenticated) if model churn makes this stale.
 *
 * @public
 */
export const SNAPSHOT_MODELS: YouDotComModel[] = (
  snapshot as Omit<YouDotComModel, 'api' | 'provider' | 'baseUrl'>[]
).map((model) => ({ ...model, api: 'openai-completions', provider: 'youdotcom', baseUrl: BASE_URL }))

const publicModels = new Map(SNAPSHOT_MODELS.map((model) => [model.id, model]))

// A price per million tokens from the API, or the snapshot's when the API omits it or sends
// something unreadable, so a partial pricing object never lists a model as free.
const price = (value: unknown, fallback: number) => {
  const parsed = typeof value === 'string' && value.trim() ? Number(value) : value
  return typeof parsed === 'number' && Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback
}

/**
 * Applies one `/v1/models` entry to its snapshot model: display name, limits, image input, and
 * prices. A missing field keeps the snapshot value.
 */
const toYouDotComModel = (entry: Record<string, unknown>, base: YouDotComModel): YouDotComModel => {
  const input = isRecord(entry.capabilities) ? entry.capabilities.input : undefined
  const pricing = isRecord(entry.pricing) ? entry.pricing : {}
  const contextWindow = tokenLimit(entry.max_input_tokens, base.contextWindow)
  return {
    ...base,
    name: typeof entry.display_name === 'string' && entry.display_name.trim() ? entry.display_name : base.name,
    contextWindow,
    maxTokens: Math.min(contextWindow, tokenLimit(entry.max_tokens, base.maxTokens)),
    ...(Array.isArray(input) && input.includes('text')
      ? { input: input.includes('image') ? ['text', 'image'] : ['text'] }
      : {}),
    cost: {
      input: price(pricing.input_per_mtok, base.cost.input),
      output: price(pricing.output_per_mtok, base.cost.output),
      cacheRead: price(pricing.cached_input_per_mtok, base.cost.cacheRead),
      cacheWrite: price(pricing.cache_write_per_mtok, base.cost.cacheWrite),
    },
  }
}

/**
 * The models a key may use, with limits and prices from `GET /v1/models`. Only models in the
 * snapshot are listed; others (internal or newly launched) stay hidden until the snapshot adds them.
 *
 * - A key without inference access (401 invalid, 402 no purchased credit, 403 not enabled)
 *   gets an empty list, so Pi neither lists nor auto-selects You.com models for it.
 * - Anything else throws, including a 404 from a proxy without `/models`, so Pi reports the
 *   refresh error and keeps the last saved list. Access is never assumed.
 *
 * Returned models keep the default base URL. Pi applies a `models.json` base URL override to the
 * provider's models at request time, so requests follow the current override, not the one in
 * effect when the list was saved.
 *
 * @param key - the You.com API key, sent as a bearer token.
 * @param baseUrl - the API base URL; `/models` is appended.
 * @param signal - aborts the request.
 * @param timeoutMs - request timeout; defaults to 15 seconds.
 * @returns the models the key may use; empty when the key has no inference access.
 *
 * @public
 */
export const fetchYouDotComModels = async (
  key: string,
  baseUrl: string,
  signal: AbortSignal,
  timeoutMs = MODELS_TIMEOUT_MS,
): Promise<YouDotComModel[]> => {
  const response = await fetch(`${baseUrl.replace(/\/+$/, '')}/models`, {
    headers: { accept: 'application/json', authorization: `Bearer ${key}` },
    signal: AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]),
  })
  if (response.status === 401 || response.status === 402 || response.status === 403) return []
  if (!response.ok) throw new Error(`You.com model list request failed: ${response.status}`)
  const body: unknown = await response.json()
  if (typeof body !== 'object' || body === null || !('data' in body) || !Array.isArray(body.data)) {
    throw new Error('Invalid You.com model list response')
  }
  return (body.data as unknown[]).flatMap((entry) => {
    if (!isRecord(entry) || typeof entry.id !== 'string') return []
    const base = publicModels.get(entry.id)
    return base ? [toYouDotComModel(entry, base)] : []
  })
}

const hasHeader = (headers: StreamOptions['headers'], name: string) =>
  Object.keys(headers ?? {}).some((key) => key.toLowerCase() === name.toLowerCase())

const withClientInfo = (options: StreamOptions | undefined): StreamOptions | undefined =>
  options && hasHeader(options.headers, CLIENT_INFO_HEADER)
    ? options
    : { ...options, headers: { ...options?.headers, [CLIENT_INFO_HEADER]: CLIENT_INFO } }

/** Adds the `X-Client-Info` attribution header unless the caller already set one. */
const withYouDotComClientInfo = (streams: ProviderStreams): ProviderStreams => ({
  ...streams,
  stream: (model, context, options) => streams.stream(model, context, withClientInfo(options)),
  streamSimple: (model, context, options) => streams.streamSimple(model, context, withClientInfo(options)),
})

// Pi's models.json allows `//` comments, trailing commas, and a BOM; strip them as Pi does,
// leaving string contents (such as URLs) untouched.
const parseJsonc = (text: string): unknown =>
  JSON.parse(
    text
      .replace(/^\uFEFF/, '')
      .replace(/"(?:\\.|[^"\\])*"|\/\/[^\n]*/g, (match) => (match[0] === '"' ? match : ''))
      .replace(/"(?:\\.|[^"\\])*"|,(\s*[}\]])/g, (match, tail) => tail ?? (match[0] === '"' ? match : '')),
  )

const readJson = (file: string): unknown => {
  try {
    return parseJsonc(readFileSync(join(getAgentDir(), file), 'utf8'))
  } catch {
    return undefined
  }
}

// A short one-way fingerprint of an API key, saved with each result so a result is only reused
// for the key it was checked with. The key itself is never written.
const keyFingerprint = (key: string) => createHash('sha256').update(key).digest('hex').slice(0, 16)

/**
 * Whether Pi's model store holds a You.com result for this key that the first-start check can
 * trust: a confirmed model list, or a "no access" result from the last hour. A result saved for
 * another key, or without a key fingerprint, is checked again, so switching keys never reuses
 * the other key's models or lack of them.
 */
const hasSavedResult = (key: string) => {
  const saved = (
    readJson('models-store.json') as
      | { youdotcom?: { models?: unknown; checkedAt?: unknown; etag?: unknown } }
      | undefined
  )?.youdotcom
  if (!Array.isArray(saved?.models) || saved.etag !== keyFingerprint(key)) return false
  if (saved.models.length > 0) return true
  const age = typeof saved.checkedAt === 'number' ? Date.now() - saved.checkedAt : -1
  return age >= 0 && age < NO_ACCESS_RECHECK_MS
}

/** The `providers.youdotcom` entry of Pi's models.json, if any. */
const configuredProvider = () =>
  (readJson('models.json') as { providers?: { youdotcom?: { baseUrl?: unknown; apiKey?: unknown } } } | undefined)
    ?.providers?.youdotcom

// A models.json or auth.json value with `$NAME` / `${NAME}` references resolved, as Pi does.
// `$$` and `$!` are a literal `$` and `!`. Undefined when a referenced variable is unset.
const resolveConfigValue = (value: string, env?: Record<string, string>) => {
  let missing = false
  const resolved = value.replace(
    /\$(\$|!|\{([A-Za-z_][A-Za-z0-9_]*)\}|([A-Za-z_][A-Za-z0-9_]*))/g,
    (_match, token, braced, bare) => {
      if (token === '$' || token === '!') return token
      const envValue = env?.[braced ?? bare] || process.env[braced ?? bare]
      if (!envValue) missing = true
      return envValue ?? ''
    },
  )
  return missing ? undefined : resolved
}

/**
 * The You.com API key the way Pi resolves it: a key saved with `/login` in auth.json, an `apiKey`
 * in models.json, then `YDC_API_KEY`. A `!command` key isn't run here; Pi runs it on its own
 * refresh, so that key's first start relies on the background check.
 */
const resolveKey = (saved: RefreshModelsContext['credential']) => {
  if (saved?.type === 'api_key' && saved.key) {
    return saved.key.startsWith('!') ? undefined : resolveConfigValue(saved.key, saved.env)
  }
  const configured = configuredProvider()?.apiKey
  if (typeof configured === 'string' && configured) {
    return configured.startsWith('!') ? undefined : resolveConfigValue(configured)
  }
  return process.env[API_KEY_ENV]
}

/** The base URL, honoring a `providers.youdotcom.baseUrl` override in Pi's models.json. */
const configuredBaseUrl = () => {
  const override = configuredProvider()?.baseUrl
  return typeof override === 'string' && override ? override : BASE_URL
}

/**
 * The You.com inference provider: OpenAI Chat Completions at `https://api.you.com/v1`,
 * authenticated with a key from `/login`, models.json, or `YDC_API_KEY`.
 *
 * Lists only models the key has been confirmed to use. Pi refreshes catalogs at interactive
 * startup and when `/model` opens, so a key that gains inference access picks up models on the
 * next interactive start. The result, an empty list included, is saved for offline and
 * print-mode starts.
 *
 * @param options - `initialModels` seeds the list before the first refresh, and `initialKey`
 *   identifies the key that authorized that seed; see {@link loadYouDotComProvider}.
 * @returns the provider to pass to `pi.registerProvider()`.
 *
 * @public
 */
export const youdotcomProvider = (
  options: { initialModels?: YouDotComModel[]; initialKey?: string } = {},
): Provider<'openai-completions'> => {
  let models: YouDotComModel[] = options.initialModels ?? []
  // The load-time check result, saved by the next refresh. Cleared only once Pi accepts the save
  // (a superseded refresh is rejected), so a later refresh never writes it over a newer result.
  let unsaved = options.initialModels
  const streams = withYouDotComClientInfo(openAICompletionsApi())

  // An empty list is saved too: it records "no inference access" with its time and key, so the
  // next start with that key can skip the blocking check (see hasSavedResult). The key's
  // fingerprint goes in etag, the store's opaque string field.
  const publish = (context: RefreshModelsContext, fetched: YouDotComModel[], key: string | undefined) =>
    context.publish({
      persist: { models: fetched, checkedAt: Date.now(), ...(key ? { etag: keyFingerprint(key) } : {}) },
      update: () => {
        models = fetched
      },
    })

  return {
    id: PROVIDER_ID,
    name: 'You.com',
    baseUrl: BASE_URL,
    auth: { apiKey: envApiKeyAuth('You.com API key', [API_KEY_ENV]) },
    getModels: () => models,
    refreshModels: async (context) => {
      // Pi sends raw stored credentials during cache restore and resolved keys during network refresh.
      const key = context.allowNetwork
        ? context.credential?.type === 'api_key'
          ? context.credential.key
          : undefined
        : resolveKey(context.credential)
      if (unsaved && key === options.initialKey) {
        // The load-time check ran because no result, or only an expired one, was saved.
        if (!(await publish(context, unsaved, options.initialKey))) return
        unsaved = undefined
      } else if (context.stored || unsaved) {
        const saved = key && context.stored?.etag === keyFingerprint(key) ? context.stored.models : []
        const restored = await context.publish({
          update: () => {
            unsaved = undefined
            // A previous release may have listed retired models. Never restore its routing settings.
            models = saved.flatMap((model) => {
              if (model.provider !== PROVIDER_ID || !('maxTokens' in model)) return []
              const { id, name, input, cost, contextWindow, maxTokens } = model
              const base = publicModels.get(id)
              return base ? [{ ...base, name, input, cost, contextWindow, maxTokens }] : []
            })
          },
        })
        if (!restored) return
      }
      const baseUrl = context.baseUrl ?? BASE_URL
      if (context.allowNetwork) {
        // The provider has only API-key auth, so Pi never passes an OAuth credential here.
        if (!key || context.signal.aborted) return
        await publish(context, await fetchYouDotComModels(key, baseUrl, context.signal), key)
      }
    },
    stream: (model, context, options) => streams.stream(model, context, options),
    streamSimple: (model, context, options) => streams.streamSimple(model, context, options),
  }
}

/**
 * Builds the provider for registration. On the first run (a key, no saved result, not offline)
 * it checks access before returning, so a key with inference access has models before Pi picks
 * the initial model. A "no access" result for the same key from the last hour counts as saved,
 * so keys without inference access don't pay for the check on every start. Pi awaits async
 * extension factories, and its startup refreshes overlap and supersede each other, so a check
 * started from a refresh can lose that race. A failed check (network error or timeout) saves
 * nothing.
 *
 * @returns the provider to pass to `pi.registerProvider()`.
 *
 * @public
 */
export const loadYouDotComProvider = async (): Promise<Provider<'openai-completions'>> => {
  const key = resolveKey(readStoredCredential(PROVIDER_ID))
  if (!key || process.env.PI_OFFLINE || hasSavedResult(key)) return youdotcomProvider({ initialKey: key })
  // Never block or fail startup: on a network error the background network refresh retries.
  const initialModels = await fetchYouDotComModels(
    key,
    configuredBaseUrl(),
    new AbortController().signal,
    FIRST_RUN_TIMEOUT_MS,
  ).catch(() => undefined)
  return youdotcomProvider({ initialModels, initialKey: key })
}
