// lib/ is shared code that skills build on: a production module in lib/ never imports from skills/
// (CLAUDE.md, "Shared vs Skill-Specific Code"). A skill passes its own data in instead, as
// skills/qa-test-plan/scripts/stage.mjs passes its step list to lib/run-trace/cli/stage.mjs.
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const LIB = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const REPO = resolve(LIB, '..')
const SKIP = new Set(['node_modules', 'tests', 'test', 'fixtures'])

const sourceFiles = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  if (e.isDirectory()) return SKIP.has(e.name) ? [] : sourceFiles(join(dir, e.name))
  return /\.m?js$/.test(e.name) ? [join(dir, e.name)] : []
})

const SPECIFIER = /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)['"](\.[^'"]+)['"]/g
export const skillImportsOf = (file, text) => [...text.matchAll(SPECIFIER)]
  .map(([, spec]) => relative(REPO, resolve(dirname(file), spec)))
  .filter((target) => target.split('/')[0] === 'skills')

describe('lib layering', () => {
  it('finds a relative import into skills/ (the check can fail)', () => {
    const file = join(LIB, 'run-trace', 'cli', 'x.mjs')
    expect(skillImportsOf(file, "import { a } from '../../../skills/qa-test-plan/scripts/lib/stages.mjs'"))
      .toEqual(['skills/qa-test-plan/scripts/lib/stages.mjs'])
    expect(skillImportsOf(file, "import { a } from '../events.mjs'")).toEqual([])
  })

  it('no production module in lib/ imports from skills/', () => {
    const offenders = sourceFiles(LIB).flatMap((file) =>
      skillImportsOf(file, readFileSync(file, 'utf8')).map((target) => `${relative(REPO, file)} -> ${target}`))
    expect(offenders).toEqual([])
  })
})
