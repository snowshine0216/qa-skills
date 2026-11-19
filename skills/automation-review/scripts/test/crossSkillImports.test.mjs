// Repo rule: code two skills use lives in lib/. Neither skill's production code (scripts/lib and the
// scripts/*.mjs entry points) imports the other skill's scripts; shared pieces (the data-root layout,
// the final HandResult check, the scorecard ledger helpers) come from lib/qa-review and
// lib/scorecard-ledger. Tests may still reach across to check one skill against the other.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const SKILLS = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')

const mjsFiles = (dir) => (existsSync(dir) ? readdirSync(dir, { withFileTypes: true }) : []).flatMap((entry) => {
  if (entry.name === 'node_modules' || entry.name === 'fixtures' || entry.name === 'test' || entry.name === 'tests') return []
  const abs = join(dir, entry.name)
  if (entry.isDirectory()) return mjsFiles(abs)
  return entry.name.endsWith('.mjs') ? [abs] : []
})

const IMPORT = /(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g
const importsOf = (file) => [...readFileSync(file, 'utf8').matchAll(IMPORT)].map((m) => m[1])

const offenders = (skill, other) => mjsFiles(join(SKILLS, skill, 'scripts'))
  .flatMap((file) => importsOf(file).filter((spec) => spec.includes(`${other}/scripts`)).map((spec) => `${file.slice(SKILLS.length + 1)} → ${spec}`))

describe('no cross-skill production imports between automation-review and harness-scorecard', () => {
  it('harness-scorecard never imports automation-review scripts', () => {
    expect(offenders('harness-scorecard', 'automation-review')).toEqual([])
  })

  it('automation-review never imports harness-scorecard scripts', () => {
    expect(offenders('automation-review', 'harness-scorecard')).toEqual([])
  })
})
