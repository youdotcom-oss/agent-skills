import { copyFile, lstat, mkdir, mkdtemp, rename, rm, utimes } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { $, Glob } from 'bun'

const root = resolve(import.meta.dir, '..')
const directory = 'marketplace/qoder'
// Fixed mtime keeps the archive SHA-256 reproducible across rebuilds.
const builtAt = new Date('2026-01-01T00:00:00Z')
// MINIMAL: Shared assets are Markdown today; allowlist any new asset types before shipping them.
const sharedSkills = ['skills/*/SKILL.md', 'skills/*/assets/**/*.md', 'skills/*/references/**/*.md']
  .flatMap((pattern) => [...new Glob(pattern).scanSync({ cwd: root })])
  .sort()
const entries = [
  ['.qoder-plugin/plugin.json', `${directory}/.qoder-plugin/plugin.json`],
  ['.mcp.json', `${directory}/.mcp.json`],
  ['README.md', `${directory}/README.md`],
  ['assets/you-icon.svg', 'assets/you-icon.svg'],
  ['LICENSE', 'LICENSE'],
  ...sharedSkills.map((path) => [path, path] as const),
] as const
const manifest = await Bun.file(join(root, directory, '.qoder-plugin/plugin.json')).json()
if (
  manifest?.name !== 'youdotcom' ||
  typeof manifest.version !== 'string' ||
  !/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(manifest.version)
) {
  throw new Error('Expected a youdotcom manifest with a stable semantic version')
}

const dist = join(root, 'dist')
const output = join(dist, `youdotcom-qoder-${manifest.version}.zip`)
await mkdir(dist, { recursive: true })
const temporary = await mkdtemp(join(dist, '.qoder-'))
const stage = join(temporary, 'plugin')
const archive = join(temporary, 'plugin.zip')
try {
  for (const [entry, source] of entries) {
    const from = join(root, source)
    if (!(await lstat(from)).isFile()) throw new Error(`Expected a regular file: ${source}`)
    const to = join(stage, entry)
    await mkdir(dirname(to), { recursive: true })
    await copyFile(from, to)
    await utimes(to, builtAt, builtAt)
  }
  await $`zip -q -X ${archive} ${entries.map(([entry]) => entry)}`.cwd(stage)
  if (Bun.file(archive).size > 20_000_000) throw new Error('Qoder archives must not exceed 20 MB')
  await rename(archive, output)
  console.log(`Created ${output}`)
} finally {
  await rm(temporary, { recursive: true, force: true })
}
