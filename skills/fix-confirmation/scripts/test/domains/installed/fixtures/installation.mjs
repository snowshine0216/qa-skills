import { appendFileSync, cpSync, mkdtempSync, mkdirSync, realpathSync, rmSync, readdirSync, lstatSync, readFileSync, readlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { createHash } from 'node:crypto'

export const sourceRoot = fileURLToPath(new URL('../../../../../../../', import.meta.url))
export const skills = ['fix-confirmation', 'risk-progress', 'risk-communication', 'goal-evidence',
  'customer-cohorts', 'weekly-alignment', 'monthly-scorecard', 'workflow-readiness']
export const sha = bytes => createHash('sha256').update(bytes).digest('hex')
export function treeBindings(root, directory = root) {
  return readdirSync(directory).sort().flatMap(name => {
    const path = join(directory, name), info = lstatSync(path)
    if (info.isDirectory()) return treeBindings(root, path)
    const bytes = info.isSymbolicLink() ? Buffer.from(readlinkSync(path)) : readFileSync(path)
    if (info.isSymbolicLink() && !realpathSync(path).startsWith(root + '/')) throw new Error('INSTALLED_SOURCE_ESCAPE:'+path+'->'+realpathSync(path))
    return [{ path: relative(root, path), sha256: sha(bytes), bytes: bytes.length,
      mode: info.mode & 0o777, kind: info.isSymbolicLink() ? 'link' : 'file' }]
  })
}
export function installation() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'q4-installed-')))
  const installed = join(root, 'installed'), outside = join(root, 'outside'), state = join(root, 'state')
  mkdirSync(installed); mkdirSync(outside)
  for (const name of ['bin', 'lib', 'test-support/childTimeouts.mjs', 'package.json', 'package-lock.json', 'VERSION', 'skills/customer-defect-trends/scripts/lib/clock']) {
    const target = join(installed, name); mkdirSync(resolve(target, '..'), { recursive: true, verbatimSymlinks: true })
    cpSync(join(sourceRoot, name), target, { recursive: true, verbatimSymlinks: true })
  }
  for (const name of skills) cpSync(join(sourceRoot, 'skills', name), join(installed, 'skills', name), { recursive: true, verbatimSymlinks: true })
  mkdirSync(join(installed, '.agents/skills'), { recursive: true, verbatimSymlinks: true })
  for (const name of skills) cpSync(join(installed, 'skills', name), join(installed, '.agents/skills', name), { recursive: true, verbatimSymlinks: true })
  cpSync(join(sourceRoot, 'node_modules'), join(installed, 'node_modules'), { recursive: true, verbatimSymlinks: true })
  const manifest = treeBindings(installed)
  if (process.env.T17_EVIDENCE_ROOT) {
    const directory = join(process.env.T17_EVIDENCE_ROOT, 'installations')
    mkdirSync(directory, { recursive: true })
    writeFileSync(join(directory, sha(root)+'.json'), JSON.stringify({ root, installed, outside, state, manifest }, null, 2)+'\n')
  }
  return { root, installed, outside, state, manifest,
    record: event => appendFileSync(join(outside, 'commands.jsonl'), JSON.stringify({ observedAt: new Date().toISOString(), ...event })+'\n'),
    module: name => import(pathToFileURL(join(installed, name)).href),
    cleanup: () => rmSync(root, { recursive: true, force: true }) }
}
