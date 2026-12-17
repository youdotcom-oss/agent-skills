import { afterEach, beforeEach, describe, expect, spyOn, test } from 'bun:test'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  type AnyModel,
  type ModelsPublication,
  normalizeContext,
  type RefreshModelsContext,
} from '@earendil-works/pi-ai/compat'
import { getAgentDir } from '@earendil-works/pi-coding-agent'
import { fetchYouDotComModels, loadYouDotComProvider, SNAPSHOT_MODELS, youdotcomProvider } from '../provider.ts'

const BASE_URL = 'https://api.you.com/v1'
const signal = () => new AbortController().signal

const stubFetch = (response: Response) => spyOn(globalThis, 'fetch').mockResolvedValue(response)

const modelsResponse = (ids: string[]) => Response.json({ data: ids.map((id) => ({ id })) })

// Every way GET /v1/models refuses a key without inference access, with the gateway's exact
// bodies (ydc_grounded_inference credit_gate.py and custom_auth.py). Production /v1/models
// returned all of these in the 30 days before this was written.
const NO_ACCESS: [label: string, status: number, message: string, type: string, code: string][] = [
  [
    'self-serve key with no purchased credit',
    402,
    'This feature requires purchased API credits. Purchase credits to unlock it.',
    'budget_exceeded',
    'insufficient_credits',
  ],
  [
    'purchased credit used up',
    402,
    'Your purchased API credit balance is used up. Add credits to continue using this feature.',
    'budget_exceeded',
    'insufficient_credits',
  ],
  [
    'enterprise key without inference enabled',
    403,
    'Inference is not enabled for this account. Contact your account manager.',
    'auth_error',
    'inference_not_enabled',
  ],
  [
    'tenant with no model grants',
    403,
    'API key tenant does not have access to this service',
    'key_model_access_denied',
    'model_access_denied',
  ],
  ['invalid key', 401, 'Invalid API key', 'auth_error', '401'],
]
const gatewayDenial = (status: number, message: string, type: string, code: string) =>
  Response.json({ error: { message, type, param: 'api_key', code } }, { status })
// The most common refusal: a self-serve key with no purchased credit.
const noCredit = () => {
  const [, status, message, type, code] = NO_ACCESS[0] as (typeof NO_ACCESS)[number]
  return gatewayDenial(status, message, type, code)
}

// The store entry a network refresh saves for this key and result, as Pi would persist it.
const savedEntryFor = async (key: string, ids: string[], checkedAt: number) => {
  const fetch = stubFetch(ids.length > 0 ? modelsResponse(ids) : noCredit())
  const { context, publications } = refreshContext({ allowNetwork: true, key })
  await youdotcomProvider().refreshModels?.(context)
  fetch.mockRestore()
  const saved = publications.at(-1)?.persist
  if (!saved) throw new Error(`no result saved for ${key}`)
  return { ...saved, checkedAt }
}

type Refresh = {
  context: RefreshModelsContext
  publications: ModelsPublication[]
}

const refreshContext = (options: {
  allowNetwork: boolean
  key?: string
  stored?: AnyModel[]
  baseUrl?: string
}): Refresh => {
  const publications: ModelsPublication[] = []
  return {
    publications,
    context: {
      credential: options.key ? { type: 'api_key', key: options.key } : undefined,
      stored: options.stored ? { models: options.stored, checkedAt: 0 } : undefined,
      publish: async (publication) => {
        publications.push(publication)
        publication.update?.()
        return true
      },
      allowNetwork: options.allowNetwork,
      signal: signal(),
      baseUrl: options.baseUrl,
    },
  }
}

// Pi's getAgentDir() reads <NAME>_CODING_AGENT_DIR, where NAME comes from the loaded Pi package:
// PI for Pi, or a distribution's name when its shell sets PI_PACKAGE_DIR (YouCode does). Setting
// every variable it reads leaves no path to the developer's own config.
const AGENT_DIR_ENVS = ['PI_CODING_AGENT_DIR', 'YOUCODE_CODING_AGENT_DIR'] as const
const ENV_NAMES = ['YDC_API_KEY', 'PI_OFFLINE', ...AGENT_DIR_ENVS] as const
const savedEnv = Object.fromEntries(ENV_NAMES.map((name) => [name, process.env[name]]))

let isolatedAgentDir: string

// Every test starts with no key, online, and an empty agent directory, so none reads the
// developer's own Pi config or depends on the shell it runs in.
beforeEach(() => {
  delete process.env.YDC_API_KEY
  delete process.env.PI_OFFLINE
  isolatedAgentDir = mkdtempSync(join(tmpdir(), 'yc-pi-'))
  for (const name of AGENT_DIR_ENVS) process.env[name] = isolatedAgentDir
  expect(getAgentDir()).toBe(isolatedAgentDir)
})

afterEach(() => {
  ;(globalThis.fetch as unknown as { mockRestore?: () => void }).mockRestore?.()
  rmSync(isolatedAgentDir, { recursive: true, force: true })
  for (const name of ENV_NAMES) {
    const value = savedEnv[name]
    if (value === undefined) delete process.env[name]
    else process.env[name] = value
  }
})

describe('SNAPSHOT_MODELS', () => {
  test('no model has zero pricing, and each model has a unique id and valid output limit', () => {
    const ids = SNAPSHOT_MODELS.map((model) => model.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(SNAPSHOT_MODELS.filter(({ cost }) => !cost.input || !cost.output)).toEqual([])
    for (const model of SNAPSHOT_MODELS) {
      expect(model.cost.input).toBeGreaterThanOrEqual(0)
      expect(model.cost.output).toBeGreaterThanOrEqual(0)
      expect(model.maxTokens).toBeLessThanOrEqual(model.contextWindow)
    }
  })

  test('off is set explicitly wherever levels are mapped', () => {
    // Pi offers an unmapped off level and sends no reasoning_effort for it, which leaves
    // reasoning on. off is "none" only where the API verified it disables reasoning.
    for (const model of SNAPSHOT_MODELS) {
      if (model.thinkingLevelMap) expect(Object.hasOwn(model.thinkingLevelMap, 'off')).toBe(true)
    }
  })
})

// One /v1/models entry applied to its snapshot model, through the public fetch.
const listOne = async (entry: Record<string, unknown>) => {
  stubFetch(Response.json({ data: [entry] }))
  const [model] = await fetchYouDotComModels('ydc-test', BASE_URL, signal())
  if (!model) throw new Error(`${String(entry.id)} was not listed`)
  return model
}

describe('API model fields', () => {
  test('takes name, limits, image input, and prices from the API', async () => {
    const base = SNAPSHOT_MODELS.find((model) => model.id === 'kimi-k3')
    if (!base) throw new Error('kimi-k3 missing from the snapshot')
    const model = await listOne({
      id: 'kimi-k3',
      display_name: 'Kimi K3',
      max_input_tokens: 900_000,
      max_tokens: 64_000,
      capabilities: { input: ['text', 'video'] },
      pricing: {
        input_per_mtok: '2.85',
        output_per_mtok: '14.25',
        cached_input_per_mtok: '0.285',
        cache_write_per_mtok: '2.85',
      },
    })
    expect(model).toMatchObject({
      name: 'Kimi K3',
      contextWindow: 900_000,
      maxTokens: 64_000,
      input: ['text'],
      cost: { input: 2.85, output: 14.25, cacheRead: 0.285, cacheWrite: 2.85 },
      reasoning: base.reasoning,
    })
  })

  test('keeps the snapshot values when the API omits a field', async () => {
    const base = SNAPSHOT_MODELS[0]
    if (!base) throw new Error('empty snapshot')
    expect(await listOne({ id: base.id })).toEqual(base)
  })

  test('malformed optional fields cannot corrupt the catalog or prevent a refresh', async () => {
    const base = SNAPSHOT_MODELS.find(({ id }) => id === 'glm-5.4')
    if (!base) throw new Error('missing GLM 5.4')
    const model = await listOne({
      id: base.id,
      display_name: {},
      max_input_tokens: -1,
      max_tokens: 'bogus',
      capabilities: { input: 42 },
      pricing: { input_per_mtok: null, output_per_mtok: 3.96, cached_input_per_mtok: -1 },
    })
    expect(model).toEqual(base)
  })

  test('keeps the snapshot price for any price the API omits or sends unreadable', async () => {
    const base = SNAPSHOT_MODELS[0]
    if (!base) throw new Error('empty snapshot')
    const model = await listOne({
      id: base.id,
      pricing: { input_per_mtok: '9.5', output_per_mtok: 'n/a', cached_input_per_mtok: '0' },
    })
    expect(model.cost).toEqual({
      input: 9.5,
      output: base.cost.output,
      cacheRead: 0,
      cacheWrite: base.cost.cacheWrite,
    })
  })
})

describe('fetchYouDotComModels', () => {
  test("lists the key's models from the configured base URL", async () => {
    const fetch = stubFetch(modelsResponse(['kimi-k3', 'glm-5.3']))

    const models = await fetchYouDotComModels('ydc-test', 'https://proxy.example/v1/', signal())

    expect(fetch.mock.calls[0]?.[0]).toBe('https://proxy.example/v1/models')
    expect(models.map((model) => model.id)).toEqual(['kimi-k3', 'glm-5.3'])
  })

  test('lists only models the package knows, so unreleased and internal models stay hidden', async () => {
    // Internal keys see models outside the public lineup. Without snapshot metadata they would
    // list at $0 with no reasoning settings, so they are left out until the snapshot adds them.
    const publicIds = ['muse-ember-1.1', 'glm-5.4', 'ergo-1.0', 'deepseek-v4.1-flash-1017']
    stubFetch(modelsResponse(['internal-only', ...publicIds, 'unreleased']))

    const models = await fetchYouDotComModels('ydc-test', BASE_URL, signal())

    expect(models.map((model) => model.id)).toEqual(publicIds)
  })

  test('a key whose models are all unknown lists none', async () => {
    stubFetch(modelsResponse(['claude-opus-5-5']))

    expect(await fetchYouDotComModels('ydc-test', BASE_URL, signal())).toEqual([])
  })

  test('keeps the default base URL on listed models, so removing a proxy override takes effect', async () => {
    // Pi applies a models.json baseUrl to the provider's models at request time. A saved list that
    // carried the proxy URL kept sending print-mode requests there after the override was removed.
    stubFetch(modelsResponse(['kimi-k3', 'glm-5.3']))

    const models = await fetchYouDotComModels('ydc-test', 'https://proxy.example/v1', signal())

    expect(new Set(models.map((model) => model.baseUrl))).toEqual(new Set([BASE_URL]))
  })

  test.each([404, 500])('throws on %i so Pi reports the refresh error and keeps the last list', async (status) => {
    // A 404 (a proxy without /models) never confirms the key's access, so it lists nothing new.
    stubFetch(new Response('', { status }))

    expect(fetchYouDotComModels('ydc-test', BASE_URL, signal())).rejects.toThrow(String(status))
  })
})

describe('keys without inference access', () => {
  test.each(NO_ACCESS)('%s (%i) lists no models', async (_label, status, message, type, code) => {
    stubFetch(gatewayDenial(status, message, type, code))

    expect(await fetchYouDotComModels('ydc-test', BASE_URL, signal())).toEqual([])
  })

  test.each(NO_ACCESS)(
    '%s (%i) on first run registers a provider with no models',
    async (_label, status, message, type, code) => {
      stubFetch(gatewayDenial(status, message, type, code))
      process.env.YDC_API_KEY = 'ydc-search-only'
      const provider = await loadYouDotComProvider()
      expect(provider.getModels()).toEqual([])

      // The first cache-only refresh saves the empty result, so the next start skips the check.
      const { context, publications } = refreshContext({ allowNetwork: false })
      await provider.refreshModels?.(context)
      expect(provider.getModels()).toEqual([])
      expect(publications.at(-1)?.persist).toMatchObject({ models: [], checkedAt: expect.any(Number) })
    },
  )

  test.each(NO_ACCESS)(
    '%s (%i) on a network refresh replaces a saved list with an empty one',
    async (_label, status, message, type, code) => {
      stubFetch(gatewayDenial(status, message, type, code))
      const provider = youdotcomProvider()
      const { context, publications } = refreshContext({
        allowNetwork: true,
        key: 'ydc-test',
        stored: SNAPSHOT_MODELS.slice(0, 3),
      })

      await provider.refreshModels?.(context)

      expect(provider.getModels()).toEqual([])
      expect(publications.at(-1)?.persist).toMatchObject({ models: [], checkedAt: expect.any(Number) })
    },
  )

  test('a search-only key that later buys credit gets models on the next network refresh', async () => {
    const provider = youdotcomProvider()
    const fetch = stubFetch(noCredit())
    await provider.refreshModels?.(refreshContext({ allowNetwork: true, key: 'ydc-test' }).context)
    expect(provider.getModels()).toEqual([])

    fetch.mockResolvedValue(modelsResponse(['kimi-k3.1-pro', 'glm-5.3']))
    await provider.refreshModels?.(refreshContext({ allowNetwork: true, key: 'ydc-test' }).context)

    expect(provider.getModels().map((model) => model.id)).toEqual(['kimi-k3.1-pro', 'glm-5.3'])
  })
})

describe('model list lifecycle', () => {
  test('lists no models before access is confirmed', () => {
    expect(youdotcomProvider().getModels()).toEqual([])
  })

  test('network refresh with access lists and saves the models', async () => {
    stubFetch(modelsResponse(['kimi-k3']))
    const provider = youdotcomProvider()
    const { context, publications } = refreshContext({ allowNetwork: true, key: 'ydc-test' })

    await provider.refreshModels?.(context)

    expect(provider.getModels().map((model) => model.id)).toEqual(['kimi-k3'])
    expect(publications.at(-1)?.persist).toMatchObject({ models: [{ id: 'kimi-k3' }] })
  })

  test('network refresh without access hides saved models and saves the empty result', async () => {
    stubFetch(noCredit())
    const provider = youdotcomProvider()
    const { context, publications } = refreshContext({
      allowNetwork: true,
      key: 'ydc-test',
      stored: SNAPSHOT_MODELS.slice(0, 2),
    })

    await provider.refreshModels?.(context)

    expect(provider.getModels()).toEqual([])
    expect(publications.at(-1)?.persist).toMatchObject({ models: [], checkedAt: expect.any(Number) })
  })

  test('a network refresh saves which key it checked, as a fingerprint and never the key itself', async () => {
    stubFetch(noCredit())
    const provider = youdotcomProvider()
    const { context, publications } = refreshContext({ allowNetwork: true, key: 'ydc-secret-key-value' })

    await provider.refreshModels?.(context)

    const saved = publications.at(-1)?.persist
    const other = await savedEntryFor('ydc-other-key', [], 0)
    expect(saved).toMatchObject({ models: [], etag: expect.stringMatching(/^[0-9a-f]{16}$/) })
    expect(JSON.stringify(saved)).not.toContain('ydc-secret-key-value')
    expect(other.etag).not.toBe(saved?.etag)
  })

  test('a network error saves nothing, so the next start checks again', async () => {
    spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'))
    const provider = youdotcomProvider()
    const { context, publications } = refreshContext({ allowNetwork: true, key: 'ydc-test' })

    expect(provider.refreshModels?.(context)).rejects.toThrow('offline')
    expect(publications).toEqual([])
  })

  test('cache-only refresh restores only public models confirmed for the current key', async () => {
    const saved = await savedEntryFor('ydc-test', ['kimi-k3'], Date.now())
    const [model] = saved.models
    if (!model) throw new Error('missing saved model')
    const fetch = stubFetch(modelsResponse([]))
    process.env.YDC_API_KEY = 'ydc-test'
    const provider = youdotcomProvider()
    const { context } = refreshContext({ allowNetwork: false })
    context.stored = {
      ...saved,
      models: [
        { ...model, baseUrl: 'https://old.example' },
        { ...model, id: 'retired' },
      ],
    }
    await provider.refreshModels?.(context)
    expect(provider.getModels()).toEqual(SNAPSHOT_MODELS.filter(({ id }) => id === 'kimi-k3'))

    context.stored = { ...saved, etag: undefined }
    await provider.refreshModels?.(context)
    expect(provider.getModels()).toEqual([])

    delete process.env.YDC_API_KEY
    context.stored = saved
    await provider.refreshModels?.(context)
    expect(provider.getModels()).toEqual([])
    expect(fetch).not.toHaveBeenCalled()
  })

  test('a saved no-access result restores as no models', async () => {
    const provider = youdotcomProvider()
    const { context } = refreshContext({ allowNetwork: false, stored: [] })

    await provider.refreshModels?.(context)

    expect(provider.getModels()).toEqual([])
  })

  test('the result seeded at load is saved by a later refresh when Pi supersedes the first', async () => {
    // Registering a provider starts a cache-only refresh, and Pi starts another right after; the
    // newer one supersedes the older, whose publish then returns false.
    const provider = youdotcomProvider({ initialModels: [] })
    const superseded = refreshContext({ allowNetwork: false })
    superseded.context.publish = async () => false
    await provider.refreshModels?.(superseded.context)

    const current = refreshContext({ allowNetwork: false })
    await provider.refreshModels?.(current.context)

    expect(current.publications.at(-1)?.persist).toMatchObject({ models: [], checkedAt: expect.any(Number) })
  })

  test('the result seeded at load is saved once, then later refreshes restore what is saved', async () => {
    // Pi runs a cache-only phase before every network phase, so the load-time result must be
    // saved by the first one only; republishing it later would overwrite a newer network result.
    const provider = youdotcomProvider({ initialModels: [] })
    const first = refreshContext({ allowNetwork: false, stored: SNAPSHOT_MODELS.slice(0, 1) })
    await provider.refreshModels?.(first.context)
    expect(first.publications.at(-1)?.persist).toMatchObject({ models: [] })

    const later = await savedEntryFor('ydc-new', ['glm-5.4', 'ergo-1.0'], Date.now())
    const second = refreshContext({ allowNetwork: false, key: 'ydc-new' })
    second.context.stored = later
    await provider.refreshModels?.(second.context)

    expect(provider.getModels().map(({ id }) => id)).toEqual(['glm-5.4', 'ergo-1.0'])
    expect(second.publications.some((publication) => publication.persist !== undefined)).toBe(false)
  })

  test('saves the list seeded at load on the first cache-only refresh', async () => {
    const provider = youdotcomProvider({ initialModels: SNAPSHOT_MODELS.slice(0, 1) })
    const { context, publications } = refreshContext({ allowNetwork: false })

    await provider.refreshModels?.(context)

    expect(provider.getModels().length).toBe(1)
    expect(publications.at(-1)?.persist).toMatchObject({ models: [{ id: SNAPSHOT_MODELS[0]?.id }] })
  })
})

// A models-store.json to write before a test, built when the test runs.
type SavedStore = () => Promise<Record<string, unknown>> | undefined

describe('loadYouDotComProvider (first run)', () => {
  const writeAgentFile = (name: string, value: unknown) =>
    writeFileSync(join(getAgentDir(), name), JSON.stringify(value))

  test('checks access before registration, so models exist when Pi picks the initial model', async () => {
    const fetch = stubFetch(modelsResponse(['kimi-k3']))
    process.env.YDC_API_KEY = 'ydc-env'

    const provider = await loadYouDotComProvider()

    expect(provider.getModels().map((model) => model.id)).toEqual(['kimi-k3'])
    expect(fetch.mock.calls[0]?.[0]).toBe('https://api.you.com/v1/models')
    expect(new Headers(fetch.mock.calls[0]?.[1]?.headers).get('authorization')).toBe('Bearer ydc-env')
  })

  test('uses a key saved with /login when YDC_API_KEY is not set', async () => {
    const fetch = stubFetch(modelsResponse(['kimi-k3']))
    writeAgentFile('auth.json', { youdotcom: { type: 'api_key', key: 'ydc-logged-in' } })

    const provider = await loadYouDotComProvider()

    expect(provider.getModels().map((model) => model.id)).toEqual(['kimi-k3'])
    expect(new Headers(fetch.mock.calls[0]?.[1]?.headers).get('authorization')).toBe('Bearer ydc-logged-in')
  })

  test('resolves an environment reference in a key saved with /login, as Pi does', async () => {
    const fetch = stubFetch(modelsResponse(['kimi-k3']))
    writeAgentFile('auth.json', {
      youdotcom: { type: 'api_key', key: '$MY_YOU_DOT_COM_KEY', env: { MY_YOU_DOT_COM_KEY: 'ydc-from-auth-env' } },
    })

    await loadYouDotComProvider()

    expect(new Headers(fetch.mock.calls[0]?.[1]?.headers).get('authorization')).toBe('Bearer ydc-from-auth-env')
  })

  test('never runs or sends a !command key saved in auth.json at load', async () => {
    const fetch = stubFetch(modelsResponse(['kimi-k3']))
    process.env.YDC_API_KEY = 'ydc-env'
    writeAgentFile('auth.json', { youdotcom: { type: 'api_key', key: '!touch /tmp/should-not-run' } })

    expect((await loadYouDotComProvider()).getModels()).toEqual([])
    expect(fetch).not.toHaveBeenCalled()
  })

  test('prefers a key saved with /login over YDC_API_KEY, as Pi does', async () => {
    const fetch = stubFetch(modelsResponse(['kimi-k3']))
    process.env.YDC_API_KEY = 'ydc-env'
    writeAgentFile('auth.json', { youdotcom: { type: 'api_key', key: 'ydc-logged-in' } })

    await loadYouDotComProvider()

    expect(new Headers(fetch.mock.calls[0]?.[1]?.headers).get('authorization')).toBe('Bearer ydc-logged-in')
  })

  test.each([
    ['a literal key', 'ydc-in-models-json', {}],
    ['an environment variable reference', '$MY_YOU_DOT_COM_KEY', { MY_YOU_DOT_COM_KEY: 'ydc-in-models-json' }],
    ['a braced reference', `pre-\${MY_YOU_DOT_COM_KEY}`, { MY_YOU_DOT_COM_KEY: 'ydc-in-models-json' }],
  ])("uses an apiKey from Pi's models.json: %s", async (_label, apiKey, env) => {
    const fetch = stubFetch(modelsResponse(['kimi-k3']))
    Object.assign(process.env, env)
    writeAgentFile('models.json', { providers: { youdotcom: { apiKey } } })
    try {
      expect((await loadYouDotComProvider()).getModels().map((model) => model.id)).toEqual(['kimi-k3'])
    } finally {
      for (const name of Object.keys(env)) delete process.env[name]
    }
    const expected = apiKey.startsWith('pre-') ? 'pre-ydc-in-models-json' : 'ydc-in-models-json'
    expect(new Headers(fetch.mock.calls[0]?.[1]?.headers).get('authorization')).toBe(`Bearer ${expected}`)
  })

  test("a key saved with /login mid-session does not restore the load-time key's list", async () => {
    const loadTime = await savedEntryFor('ydc-env', ['kimi-k3'], Date.now())
    writeAgentFile('models-store.json', { youdotcom: loadTime })
    process.env.YDC_API_KEY = 'ydc-env'
    const provider = await loadYouDotComProvider()

    // /login with a new key runs a cache-only refresh with that key before its network check.
    const { context } = refreshContext({ allowNetwork: false, key: 'ydc-new-login' })
    context.stored = loadTime
    await provider.refreshModels?.(context)

    expect(provider.getModels()).toEqual([])
  })

  test('orders keys as Pi does: /login, then models.json apiKey, then YDC_API_KEY', async () => {
    const fetch = stubFetch(modelsResponse(['kimi-k3']))
    process.env.YDC_API_KEY = 'ydc-env'
    writeAgentFile('models.json', { providers: { youdotcom: { apiKey: 'ydc-models-json' } } })
    await loadYouDotComProvider()
    expect(new Headers(fetch.mock.calls[0]?.[1]?.headers).get('authorization')).toBe('Bearer ydc-models-json')
  })

  test('never runs a !command apiKey at load; Pi runs it on its own refresh', async () => {
    const fetch = stubFetch(modelsResponse(['kimi-k3']))
    writeAgentFile('models.json', { providers: { youdotcom: { apiKey: '!touch /tmp/should-not-run' } } })

    expect((await loadYouDotComProvider()).getModels()).toEqual([])
    expect(fetch).not.toHaveBeenCalled()
  })

  test("uses a base URL override from Pi's models.json", async () => {
    const fetch = stubFetch(modelsResponse(['kimi-k3']))
    process.env.YDC_API_KEY = 'ydc-env'
    writeAgentFile('models.json', { providers: { youdotcom: { baseUrl: 'https://proxy.example/v1' } } })

    await loadYouDotComProvider()

    expect(fetch.mock.calls[0]?.[0]).toBe('https://proxy.example/v1/models')
  })

  test('reads a models.json with comments, trailing commas, and a BOM, as Pi allows', async () => {
    const fetch = stubFetch(modelsResponse(['kimi-k3']))
    process.env.YDC_API_KEY = 'ydc-env'
    writeFileSync(
      join(getAgentDir(), 'models.json'),
      '\uFEFF{\n  // route through the corporate proxy\n  "providers": {\n    "youdotcom": { "baseUrl": "https://proxy.example/v1", },\n  },\n}\n',
    )

    await loadYouDotComProvider()

    expect(fetch.mock.calls[0]?.[0]).toBe('https://proxy.example/v1/models')
  })

  test('lists nothing for a key without inference access', async () => {
    stubFetch(noCredit())
    process.env.YDC_API_KEY = 'ydc-env'

    expect((await loadYouDotComProvider()).getModels()).toEqual([])
  })

  test('never fails startup on a network error', async () => {
    spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'))
    process.env.YDC_API_KEY = 'ydc-env'

    expect((await loadYouDotComProvider()).getModels()).toEqual([])
  })

  test.each<[string, Record<string, string>, SavedStore]>([
    ['no key', {}, () => undefined],
    ['PI_OFFLINE', { YDC_API_KEY: 'ydc-env', PI_OFFLINE: '1' }, () => undefined],
    [
      'a saved list for the same key',
      { YDC_API_KEY: 'ydc-env' },
      async () => ({ youdotcom: await savedEntryFor('ydc-env', ['kimi-k3'], 0) }),
    ],
    [
      'a recent no-access check for the same key',
      { YDC_API_KEY: 'ydc-env' },
      async () => ({ youdotcom: await savedEntryFor('ydc-env', [], Date.now() - 30 * 60 * 1000) }),
    ],
  ])('makes no network call with %s', async (_label, env, savedStore) => {
    const store = await savedStore()
    const fetch = stubFetch(modelsResponse(['kimi-k3']))
    Object.assign(process.env, env)
    if (store) writeAgentFile('models-store.json', store)

    await loadYouDotComProvider()

    expect(fetch).not.toHaveBeenCalled()
  })

  test('a fresh check after the hour saves its result, so the start after it skips the check', async () => {
    // Pi's cache-only phase still sees the expired entry in context.stored, so the result of the
    // load-time recheck must be saved over it.
    stubFetch(noCredit())
    process.env.YDC_API_KEY = 'ydc-env'
    const expired = { models: [], checkedAt: Date.now() - 61 * 60 * 1000 }
    writeAgentFile('models-store.json', { youdotcom: expired })

    const provider = await loadYouDotComProvider()
    const { context, publications } = refreshContext({ allowNetwork: false, stored: [] })
    context.stored = expired
    await provider.refreshModels?.(context)

    const saved = publications.at(-1)?.persist
    expect(saved).toMatchObject({ models: [], etag: (await savedEntryFor('ydc-env', [], 0)).etag })
    expect((saved as { checkedAt: number }).checkedAt).toBeGreaterThan(expired.checkedAt)
  })

  test("restores the same key's saved list without a network call", async () => {
    const saved = await savedEntryFor('ydc-env', ['kimi-k3'], Date.now())
    writeAgentFile('models-store.json', { youdotcom: saved })
    const fetch = stubFetch(modelsResponse(['glm-5.3']))
    process.env.YDC_API_KEY = 'ydc-env'

    const provider = await loadYouDotComProvider()
    const { context } = refreshContext({ allowNetwork: false })
    context.stored = saved
    await provider.refreshModels?.(context)

    expect(provider.getModels().map((model) => model.id)).toEqual(['kimi-k3'])
    expect(fetch).not.toHaveBeenCalled()
  })

  test("does not restore another key's saved list when its recheck fails", async () => {
    const previous = await savedEntryFor('ydc-old-inference', ['kimi-k3'], Date.now())
    writeAgentFile('models-store.json', { youdotcom: previous })
    spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'))
    process.env.YDC_API_KEY = 'ydc-new-key'

    const provider = await loadYouDotComProvider()
    const { context } = refreshContext({ allowNetwork: false })
    context.stored = previous
    await provider.refreshModels?.(context)

    expect(provider.getModels()).toEqual([])
  })

  test.each<[string, SavedStore]>([
    [
      'a no-access check older than an hour',
      async () => ({ youdotcom: await savedEntryFor('ydc-env', [], Date.now() - 61 * 60 * 1000) }),
    ],
    [
      'a no-access check from the future (clock change)',
      async () => ({ youdotcom: await savedEntryFor('ydc-env', [], Date.now() + 60_000) }),
    ],
    ['an empty entry with no timestamp', async () => ({ youdotcom: { models: [] } })],
    [
      'a recent no-access check for a different key',
      async () => ({ youdotcom: await savedEntryFor('ydc-old-search-only', [], Date.now() - 60_000) }),
    ],
    [
      'a recent no-access check saved before keys were recorded',
      async () => ({ youdotcom: { models: [], checkedAt: Date.now() } }),
    ],
    [
      'a saved list from before keys were recorded',
      async () => ({ youdotcom: { models: [{ id: 'kimi-k3' }], checkedAt: 0 } }),
    ],
    [
      'a saved list for a different key',
      async () => ({ youdotcom: await savedEntryFor('ydc-old-inference', ['kimi-k3'], Date.now()) }),
    ],
  ])('checks again with %s', async (_label, savedStore) => {
    const store = await savedStore()
    const fetch = stubFetch(modelsResponse(['kimi-k3']))
    process.env.YDC_API_KEY = 'ydc-env'
    writeAgentFile('models-store.json', store)

    expect((await loadYouDotComProvider()).getModels().map((model) => model.id)).toEqual(['kimi-k3'])
    expect(fetch).toHaveBeenCalledTimes(1)
  })
})

describe('attribution', () => {
  const captureHeaders = async (headers?: Record<string, string>) => {
    const fetch = stubFetch(Response.json({ error: { message: 'rejected' } }, { status: 401 }))
    const model = SNAPSHOT_MODELS[0]
    if (!model) throw new Error('empty snapshot')
    await youdotcomProvider()
      .streamSimple(model, normalizeContext({ messages: [{ role: 'user', content: 'test', timestamp: 0 }] }), {
        apiKey: 'ydc-test',
        headers,
        maxRetries: 0,
      })
      .result()
    return new Headers(fetch.mock.calls[0]?.[1]?.headers)
  }

  test('sends X-Client-Info on inference requests', async () => {
    expect((await captureHeaders()).get('x-client-info')).toBe('harness; client=pi')
  })

  test('keeps a caller-provided X-Client-Info header', async () => {
    expect((await captureHeaders({ 'x-client-info': 'harness; client=custom' })).get('x-client-info')).toBe(
      'harness; client=custom',
    )
  })
})
