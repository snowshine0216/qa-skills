// Test helper: a scratch data root built from the formal fixtures (fixtures/formal/), shaped like the
// pilot: out/ → <root>/output (two plan folders, TLC runs, PBT summaries) and repo/ → <root> (the
// base registry and backlog). Real temp dirs; nothing outside them is touched.
import { cpSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const FIXTURES = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', 'fixtures', 'formal')
export const READ_AT = '2026-11-25T02:00:00.000Z'

export const formalRoot = () => {
  const root = mkdtempSync(join(tmpdir(), 'hs-formal-'))
  cpSync(join(FIXTURES, 'out'), join(root, 'output'), { recursive: true })
  cpSync(join(FIXTURES, 'repo'), root, { recursive: true })
  return root
}

export const outputOf = (root) => join(root, 'output')
export const registryDirOf = (root) => join(root, 'skills', 'qa-test-plan', 'references', 'models')
export const formalPlan = (root) => join(outputOf(root), 'qa-test-plan', 'BCIN-6386-formal')

export const writeText = (path, text) => {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, text)
}
