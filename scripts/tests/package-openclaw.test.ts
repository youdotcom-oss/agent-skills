import { describe, expect, test } from 'bun:test'
import { resolve } from 'node:path'
import { $ } from 'bun'
import manifest from '../../packages/openclaw/openclaw.plugin.json' with { type: 'json' }
import pkg from '../../packages/openclaw/package.json' with { type: 'json' }

describe('OpenClaw release ZIP', () => {
  test('ships the release plugin, compiled runtime and complete OpenClaw skills at the archive root', async () => {
    const root = resolve(import.meta.dir, '../..')
    await $`bun scripts/package-openclaw.ts`.cwd(root).quiet()
    const zip = resolve(root, 'dist/you-openclaw.zip')
    const files = (await $`unzip -Z1 ${zip}`.text())
      .trim()
      .split('\n')
      .filter((file) => !file.endsWith('/'))
    const skills = [...new Bun.Glob('skills/you-*/**/*').scanSync({ cwd: root, onlyFiles: true })]
    expect(files.sort()).toEqual(
      ['LICENSE', 'README.md', 'package.json', 'openclaw.plugin.json', 'plugin.ts', 'dist/plugin.js', ...skills].sort(),
    )
    expect(JSON.parse(await $`unzip -p ${zip} openclaw.plugin.json`.text())).toEqual(manifest)
    expect(JSON.parse(await $`unzip -p ${zip} package.json`.text())).toEqual({ ...pkg, name: manifest.id })
    expect(manifest.version).toBe(pkg.version)
    expect(await $`unzip -p ${zip} dist/plugin.js`.text()).toContain('openclaw/plugin-sdk/plugin-entry')
    for (const path of skills.filter((file) => file.endsWith('/SKILL.md'))) {
      const skill = await $`unzip -p ${zip} ${path}`.text()
      expect(skill).toContain('"primaryEnv":"YDC_API_KEY"')
    }
  })
})
