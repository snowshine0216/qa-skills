import { describe, expect, it } from 'vitest'
import { existsSync } from 'node:fs'
import { readFile, readdir } from 'node:fs/promises'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { extractSpecifiers, resolveRelativeSpecifierPath } from '../qpo-ratchet/importGraph.mjs'
import { listProductionModules } from '../qpo-ratchet/scope.mjs'

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const BENCHMARKS_ROOT = join(REPO_ROOT, 'skills/qa-plan-orchestrator/benchmarks')

const listMjsFiles = async (directory) => (await Promise.all(
  (await readdir(directory, { withFileTypes: true })).map(async (entry) => {
    if (entry.name === 'node_modules') return []
    const path = join(directory, entry.name)
    if (entry.isDirectory()) return listMjsFiles(path)
    return entry.name.endsWith('.mjs') ? [relative(REPO_ROOT, path).split(sep).join('/')] : []
  })
)).flat()

const literalSpecifiers = ({ static: statics, reexport, dynamic }) => [
  ...statics,
  ...reexport,
  ...dynamic,
]

describe('QPO shipped import resolution', () => {
  it('resolves every literal relative import in production scripts and benchmarks', async () => {
    const files = [...await listProductionModules(REPO_ROOT), ...await listMjsFiles(BENCHMARKS_ROOT)].sort()
    const findings = (await Promise.all(files.map(async (file) => {
      const source = await readFile(join(REPO_ROOT, file), 'utf8')
      return literalSpecifiers(extractSpecifiers(source, file))
        .map((specifier) => ({ specifier, target: resolveRelativeSpecifierPath(file, specifier) }))
        .filter(({ target }) => target !== null && !existsSync(join(REPO_ROOT, target)))
        .map(({ specifier, target }) => ({ file, specifier, target }))
    }))).flat()

    expect(findings).toEqual([])
  })
})
