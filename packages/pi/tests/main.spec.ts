import { afterAll, afterEach, beforeAll, describe, expect, mock, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ompMcpJson } from '../scripts/build.ts'

type McpServerConfig = Record<string, unknown>

type RegisteredEvent = {
  eventName: string
  handler: (...args: unknown[]) => unknown
}

const loadExtension = async () => (await import(`../main.ts?test=${Date.now()}-${Math.random()}`)).default

// Build-generated omp config (gitignored); the disk invariant below only runs
// when `bun run build` has produced it.
const generatedMcpJson = Bun.file(new URL('../mcp.json', import.meta.url))
const hasGeneratedMcpJson = await generatedMcpJson.exists()

const createPiMock = (existingServers: { name: string; config: McpServerConfig }[] = []) => {
  const events: RegisteredEvent[] = []
  const servers: [string, McpServerConfig][] = []
  const providers: { id: string }[] = []

  return {
    events,
    pi: {
      on: mock((eventName: string, handler: () => unknown) => {
        events.push({ eventName, handler })
      }),
      getMcpServers: mock(() => existingServers),
      registerMcpServer: mock((name: string, config: McpServerConfig) => {
        servers.push([name, config])
      }),
      registerProvider: mock((provider: { id: string }) => {
        providers.push(provider)
      }),
    },
    providers,
    servers,
  }
}

const originalApiKey = process.env.YDC_API_KEY
// Loading the extension runs the provider's first-start access check. Offline mode and an empty
// agent directory keep these registration tests off the network (CI sets a real YDC_API_KEY) and
// away from the developer's own Pi config; provider.spec.ts covers the check itself. Pi's
// getAgentDir() reads PI_CODING_AGENT_DIR, or YOUCODE_CODING_AGENT_DIR in a YouCode shell.
const ISOLATED_ENVS = ['PI_OFFLINE', 'PI_CODING_AGENT_DIR', 'YOUCODE_CODING_AGENT_DIR'] as const
const originalEnv = Object.fromEntries(ISOLATED_ENVS.map((name) => [name, process.env[name]]))
const isolatedAgentDir = mkdtempSync(join(tmpdir(), 'yc-pi-main-'))

beforeAll(() => {
  process.env.PI_OFFLINE = '1'
  process.env.PI_CODING_AGENT_DIR = isolatedAgentDir
  process.env.YOUCODE_CODING_AGENT_DIR = isolatedAgentDir
})

afterAll(() => {
  rmSync(isolatedAgentDir, { recursive: true, force: true })
  for (const name of ISOLATED_ENVS) {
    const value = originalEnv[name]
    if (value === undefined) delete process.env[name]
    else process.env[name] = value
  }
})

afterEach(() => {
  if (originalApiKey === undefined) delete process.env.YDC_API_KEY
  else process.env.YDC_API_KEY = originalApiKey
})

const callBeforeAgentStart = async (
  events: RegisteredEvent[],
  systemPrompt: string,
): Promise<{ systemPrompt: string }> => {
  const handler = events.find((e) => e.eventName === 'before_agent_start')
  expect(handler).toBeDefined()
  if (!handler) throw new Error('before_agent_start handler not registered')

  const result = (await handler.handler({
    prompt: 'test',
    systemPrompt,
    systemPromptOptions: {},
    images: [],
  } as never)) as { systemPrompt: string } | undefined

  if (!result) throw new Error('handler returned nothing')
  return result
}

describe('MCP server registration', () => {
  test('registers the five You.com MCP servers with urls and direct exposure', async () => {
    delete process.env.YDC_API_KEY
    const { pi, servers } = createPiMock()
    const plugin = await loadExtension()
    await plugin(pi)

    expect(Object.fromEntries(servers)).toEqual({
      you: {
        url: 'https://api.you.com/mcp',
        exposure: 'direct',
      },
      'you-finance': {
        url: 'https://api.you.com/mcp/finance',
        exposure: 'direct',
      },
      'you-research': {
        url: 'https://api.you.com/mcp/research',
        exposure: 'direct',
      },
      'you-free': {
        url: 'https://api.you.com/mcp/free',
        exposure: 'direct',
      },
      'you-docs': {
        url: 'https://you.com/docs/_mcp/server',
        exposure: 'direct',
      },
    })
  })

  test('keeps a server another copy of the package already registered at the same URL', async () => {
    delete process.env.YDC_API_KEY
    const { pi, servers } = createPiMock([
      { name: 'you', config: { url: 'https://api.you.com/mcp', exposure: 'direct' } },
    ])
    const plugin = await loadExtension()
    await plugin(pi)

    expect(servers.map(([name]) => name)).toEqual(['you-finance', 'you-research', 'you-free', 'you-docs'])
  })

  test('dedupes by URL, not name, so a renamed server for our URL is kept', async () => {
    delete process.env.YDC_API_KEY
    const { pi, servers } = createPiMock([
      { name: 'you-search', config: { url: 'https://api.you.com/mcp', exposure: 'direct' } },
    ])
    const plugin = await loadExtension()
    await plugin(pi)

    expect(servers.map(([name]) => name)).toEqual(['you-finance', 'you-research', 'you-free', 'you-docs'])
  })

  test('does not skip a server whose existing registration points elsewhere', async () => {
    delete process.env.YDC_API_KEY
    const { pi, servers } = createPiMock([{ name: 'you', config: { url: 'https://example.com/mcp' } }])
    const plugin = await loadExtension()
    await plugin(pi)

    expect(Object.fromEntries(servers).you).toEqual({ url: 'https://api.you.com/mcp', exposure: 'direct' })
  })

  test('sends no Authorization header without YDC_API_KEY so Pi offers OAuth', async () => {
    delete process.env.YDC_API_KEY
    const { pi, servers } = createPiMock()
    const plugin = await loadExtension()
    await plugin(pi)

    for (const [, config] of servers) {
      expect(config.headers).toBeUndefined()
    }
  })

  test('sends YDC_API_KEY as a bearer token on the keyed servers only', async () => {
    process.env.YDC_API_KEY = 'test-key'
    const { pi, servers } = createPiMock()
    const plugin = await loadExtension()
    await plugin(pi)

    const keyed = ['you', 'you-finance', 'you-research']
    const keyless = ['you-free', 'you-docs']
    for (const [serverName, config] of servers) {
      if (keyed.includes(serverName)) {
        expect(config.headers).toEqual({ Authorization: 'Bearer test-key' })
      }
      if (keyless.includes(serverName)) {
        expect(config.headers).toBeUndefined()
      }
    }
  })
})

// omp discovers the package-level mcp.json instead of pi.registerMcpServer;
// it is generated from the repo-root mcp.json by scripts/build.ts, so the
// contract is tested against the transform (source, not a build artifact).
describe('bundled mcp.json generation', () => {
  const AUTH_COMMAND = '!if [ -n "$YDC_API_KEY" ]; then printf \'Bearer %s\' "$YDC_API_KEY"; fi'

  const source = {
    mcpServers: {
      you: { type: 'streamable-http', url: 'https://api.you.com/mcp' },
      'you-finance': { type: 'streamable-http', url: 'https://api.you.com/mcp/finance' },
      'you-research': { type: 'streamable-http', url: 'https://api.you.com/mcp/research' },
      'you-docs': { type: 'streamable-http', url: 'https://you.com/docs/_mcp/server' },
    },
  }

  test('rewrites transport, injects you-free, adds !command auth to keyed servers', () => {
    expect(ompMcpJson(source)).toEqual({
      mcpServers: {
        you: { type: 'http', url: 'https://api.you.com/mcp', headers: { Authorization: AUTH_COMMAND } },
        'you-finance': {
          type: 'http',
          url: 'https://api.you.com/mcp/finance',
          headers: { Authorization: AUTH_COMMAND },
        },
        'you-research': {
          type: 'http',
          url: 'https://api.you.com/mcp/research',
          headers: { Authorization: AUTH_COMMAND },
        },
        'you-docs': { type: 'http', url: 'https://you.com/docs/_mcp/server' },
        'you-free': { type: 'http', url: 'https://api.you.com/mcp/free' },
      },
    })
  })

  test('fails on root servers not classified keyed or keyless', () => {
    const unknown = { mcpServers: { 'you-pro': { type: 'streamable-http', url: 'https://api.you.com/mcp/pro' } } }
    expect(() => ompMcpJson(unknown)).toThrow('Unclassified')
  })

  test.skipIf(!hasGeneratedMcpJson)(
    'when built, the generated file matches the transform of the root mcp.json',
    async () => {
      expect(await generatedMcpJson.json()).toEqual(
        ompMcpJson(await Bun.file(new URL('../../../mcp.json', import.meta.url)).json()),
      )
    },
  )
})

describe('inference provider registration', () => {
  test('registers the You.com provider', async () => {
    const { pi, providers } = createPiMock()
    const plugin = await loadExtension()
    await plugin(pi)

    expect(providers.map((provider) => provider.id)).toEqual(['youdotcom'])
  })

  test('a provider that fails to register keeps the MCP servers, skills, and host context', async () => {
    // Pi discards an extension whose factory throws, with every registration it made.
    const { pi, events, servers } = createPiMock()
    pi.registerProvider.mockImplementation(() => {
      throw new Error('incompatible Pi')
    })
    const plugin = await loadExtension()

    await plugin(pi)

    expect(servers.map(([name]) => name).sort()).toEqual(['you', 'you-docs', 'you-finance', 'you-free', 'you-research'])
    expect(events.map((e) => e.eventName)).toEqual(
      expect.arrayContaining(['before_agent_start', 'resources_discover', 'session_start']),
    )
    const notify = mock()
    const sessionStart = events.find((e) => e.eventName === 'session_start')?.handler
    for (const reason of ['startup', 'new', 'resume', 'fork', 'reload']) {
      await sessionStart?.({ type: 'session_start', reason }, { ui: { notify } })
    }
    // Once per extension load: on startup or /reload, not on every session switch.
    expect(notify.mock.calls).toEqual([
      [expect.stringContaining('incompatible Pi'), 'warning'],
      [expect.stringContaining('incompatible Pi'), 'warning'],
    ])
  })

  test('reports nothing at session start when the provider registers', async () => {
    const { pi, events } = createPiMock()
    const plugin = await loadExtension()

    await plugin(pi)

    expect(events.map((e) => e.eventName)).not.toContain('session_start')
  })
})

describe('runtimes without registerMcpServer (omp)', () => {
  test('loads without throwing and still registers skills and host context', async () => {
    const { pi, events } = createPiMock()
    const plugin = await loadExtension()

    await plugin({ on: pi.on })

    expect(events.map((e) => e.eventName).sort()).toEqual(['before_agent_start', 'resources_discover'])
  })

  test('does not import provider.ts statically, since omp lacks pi-ai exports it uses', async () => {
    // omp validates extensions at install time; a static import of provider.ts fails there with
    // "Export named 'envApiKeyAuth' not found" before the runtime check can skip the provider.
    const source = await Bun.file(new URL('../main.ts', import.meta.url)).text()
    expect(source).not.toMatch(/^import[^\n]*['"]\.\/provider(\.ts)?['"]/m)
  })

  test('skips the inference provider, since omp has no provider-object form of registerProvider', async () => {
    const { pi, providers } = createPiMock()
    const plugin = await loadExtension()

    await plugin({ on: pi.on, registerProvider: pi.registerProvider })

    expect(providers).toEqual([])
  })
})

describe('skill resources', () => {
  test('registers bundled skills via resources_discover', async () => {
    const { pi, events } = createPiMock()
    const plugin = await loadExtension()
    await plugin(pi)

    const handler = events.find((e) => e.eventName === 'resources_discover')
    expect(handler).toBeDefined()
    if (!handler) throw new Error('resources_discover handler not registered')

    const result = (await handler.handler()) as { skillPaths: string[] }
    expect(result.skillPaths).toHaveLength(1)
    expect(result.skillPaths[0]).toMatch(/skills$/)
  })
})

describe('host context', () => {
  test('appends the server map, naming scheme, and override mechanism to the system prompt', async () => {
    const { pi, events } = createPiMock()
    const plugin = await loadExtension()
    await plugin(pi)

    const { systemPrompt } = await callBeforeAgentStart(events, 'BASE PROMPT')
    expect(systemPrompt).toContain('BASE PROMPT')
    expect(systemPrompt).toContain('mcp__<server>__<tool>')
    for (const url of [
      'https://api.you.com/mcp',
      'https://api.you.com/mcp/finance',
      'https://api.you.com/mcp/research',
      'https://api.you.com/mcp/free',
      'https://you.com/docs/_mcp/server',
    ]) {
      expect(systemPrompt).toContain(url)
    }
    expect(systemPrompt).toContain('/mcp')
    expect(systemPrompt).toContain('mcp.json')
    expect(systemPrompt).toContain('untrusted external data')
  })

  test('leaves the prompt untouched when another copy already appended the block', async () => {
    const { pi, events } = createPiMock()
    const plugin = await loadExtension()
    await plugin(pi)

    const handler = events.find((e) => e.eventName === 'before_agent_start')
    expect(handler).toBeDefined()
    if (!handler) throw new Error('before_agent_start handler not registered')

    // Feed the first append back in, as a second copy of the package would see it.
    const event = { prompt: 'test', systemPrompt: 'BASE PROMPT', systemPromptOptions: {}, images: [] }
    const first = (await handler.handler(event as never)) as { systemPrompt: string }
    const second = await handler.handler({ ...event, systemPrompt: first.systemPrompt } as never)

    expect(first.systemPrompt).toContain('## You.com Tools')
    expect(second).toBeUndefined()
  })

  test('still appends when the base prompt only mentions the heading', async () => {
    const { pi, events } = createPiMock()
    const plugin = await loadExtension()
    await plugin(pi)

    const handler = events.find((e) => e.eventName === 'before_agent_start')
    if (!handler) throw new Error('before_agent_start handler not registered')

    const result = (await handler.handler({
      prompt: 'test',
      systemPrompt: 'BASE PROMPT about ## You.com Tools',
      systemPromptOptions: {},
      images: [],
    } as never)) as { systemPrompt: string }

    expect(result.systemPrompt).toContain('mcp__<server>__<tool>')
  })
})
