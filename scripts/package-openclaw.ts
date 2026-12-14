import { copyFile, mkdir, mkdtemp, rename, rm } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { $ } from 'bun'
import manifest from '../packages/openclaw/openclaw.plugin.json' with { type: 'json' }
import pkg from '../packages/openclaw/package.json' with { type: 'json' }
import { copySkills } from '../packages/openclaw/scripts/build.ts'

const root = resolve(import.meta.dir, '..')
const source = join(root, 'packages/openclaw')
const dist = join(root, 'dist')
const output = join(dist, 'you-openclaw.zip')
if (manifest.version !== pkg.version) throw new Error('OpenClaw manifest and package versions differ')

await mkdir(dist, { recursive: true })
const temporary = await mkdtemp(join(dist, '.openclaw-'))
const stage = join(temporary, 'plugin')
const archive = join(temporary, 'you-openclaw.zip')
try {
  await mkdir(stage)
  for (const file of ['openclaw.plugin.json', 'plugin.ts', 'README.md']) {
    await copyFile(join(source, file), join(stage, file))
  }
  await copyFile(join(root, 'LICENSE'), join(stage, 'LICENSE'))
  await copySkills({ sourceSkillsDir: join(root, 'skills'), targetSkillsDir: join(stage, 'skills') })

  // Match the ClawHub package name and leave the host's SDK external.
  await Bun.write(join(stage, 'package.json'), JSON.stringify({ ...pkg, name: manifest.id }, null, 2))
  await $`bun build ./plugin.ts --outdir dist --target node --format esm --external 'openclaw/*'`.cwd(stage)
  await $`zip -qr ${archive} .`.cwd(stage)
  await rename(archive, output)
  console.log(`Created ${output}`)
} finally {
  await rm(temporary, { recursive: true, force: true })
}
