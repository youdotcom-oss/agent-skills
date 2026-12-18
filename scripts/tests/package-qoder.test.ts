import { expect, test } from 'bun:test'
import { join, resolve } from 'node:path'
import { $ } from 'bun'

test('builds the Qoder 1.0.0 upload with shared skills and keyless and OAuth connections', async () => {
  const root = resolve(import.meta.dir, '../..')
  await $`bun scripts/package-qoder.ts`.cwd(root).quiet()
  const archive = join(root, 'dist/youdotcom-qoder-1.0.0.zip')
  await $`unzip -tq ${archive}`.quiet()
  expect(Bun.file(archive).size).toBeLessThanOrEqual(20_000_000)

  const sharedSkills = [
    'skills/you-discover/SKILL.md',
    'skills/you-discover/assets/decisions-record-template.md',
    'skills/you-discover/assets/seed-implementation-pattern.md',
    'skills/you-discover/references/agent-search-runtime.md',
    'skills/you-discover/references/machine-payments.md',
    'skills/you-discover/references/search-extract-integration.md',
    'skills/you-discover/references/worked-example.md',
    'skills/you-finance/SKILL.md',
    'skills/you-research/SKILL.md',
    'skills/you-web/SKILL.md',
    'skills/you-web/references/free.md',
  ]
  const qoderEntries = ['.mcp.json', '.qoder-plugin/plugin.json', 'LICENSE', 'README.md', 'assets/you-icon.svg']
  expect((await $`unzip -Z1 ${archive}`.text()).trim().split('\n').sort()).toEqual(
    [...qoderEntries, ...sharedSkills].sort(),
  )

  const read = (entry: string) => $`unzip -p ${archive} ${entry}`.text()
  const manifest = JSON.parse(await read('.qoder-plugin/plugin.json'))
  expect(manifest).toMatchObject({
    name: 'youdotcom',
    version: '1.0.0',
    displayName: 'You.com',
    author: { name: 'You.com' },
  })
  expect(manifest.description).toMatch(/[a-zA-Z]/)
  expect(manifest.descriptionZh).toMatch(/\p{Script=Han}/u)
  expect(JSON.parse(await read('.mcp.json'))).toEqual({
    mcpServers: {
      'youdotcom-free': {
        url: 'https://api.you.com/mcp/free',
      },
      youdotcom: {
        url: 'https://api.you.com/mcp',
        headers: {
          'X-Allowed-Tools': 'you-search,you-extract,you-research,you-finance,you-balance,you-discover',
        },
        oauth: { enabled: true },
      },
    },
  })

  for (const entry of sharedSkills) {
    const sharedContent = await read(entry)
    expect(sharedContent).toBe(await Bun.file(join(root, entry)).text())
    expect(/-----BEGIN [^-]*PRIVATE KEY-----/.test(sharedContent)).toBe(false)
  }
  expect(await read('LICENSE')).toBe(await Bun.file(join(root, 'LICENSE')).text())
  expect(await read('assets/you-icon.svg')).toBe(await Bun.file(join(root, 'assets/you-icon.svg')).text())

  const contents = (await Promise.all(qoderEntries.map(read))).join('\n')
  expect(contents).not.toMatch(
    /-----BEGIN [^-]*PRIVATE KEY-----|\bBearer [\w.$-]+|clientSecret|api[_-]?key\s*[:=]|User-Agent|[?&](?:utm|client|source)=/i,
  )
})
