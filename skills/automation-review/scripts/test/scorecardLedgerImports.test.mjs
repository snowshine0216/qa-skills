// T19: the scorecard ledger helpers automation-review uses (dataPaths, rowId, readCorrections)
// live in lib/scorecard-ledger/. automation-review never reaches into the harness-scorecard skill
// for them.
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const SKILL = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const MOVED = /harness-scorecard\/scripts\/lib\/(cli\/paths|ledger\/rowId|ledger\/correctionsFile|ledger\/corrections)\.mjs/

const mjsFiles = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.name === 'node_modules' || entry.name === 'fixtures') return []
    const abs = join(dir, entry.name)
    if (entry.isDirectory()) return mjsFiles(abs)
    return entry.name.endsWith('.mjs') ? [abs] : []
  })

describe('scorecard ledger helpers come from lib/scorecard-ledger', () => {
  it('no automation-review module imports them from skills/harness-scorecard', () => {
    const offenders = mjsFiles(join(SKILL, 'scripts')).filter((f) => MOVED.test(readFileSync(f, 'utf8')))
    expect(offenders).toEqual([])
  })
})
