import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseSelectedTcs } from '../../lib/author/parseSelectedTcs.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const SOURCE = readFileSync(join(HERE, '../../lib/author/parseSelectedTcs.mjs'), 'utf8')

const LIVE_STYLE_PLAN = [
  '# Automation plan — BCED-5250 Tracer',
  '',
  '## Environment (from `inputs`)',
  '',
  '| | |',
  '|---|---|',
  '| Automation environment | `u6btx` — `https://example/` |',
  '| Automation user (eligible) | `eligible` |',
  '',
  '## Selected TCs',
  '',
  'Five TCs. XML `<TC>` text is the prefix **without** brackets. Specs `it()` use `[BCED-5250_NN]`.',
  '',
  '| Prefix | XML id | Maps | Spec | User | Bind roles | Why |',
  '|---|---|---|---|---|---|---|',
  '| `[BCED-5250_01]` | `BCED-5250_01` | scenario-01 P0 | `ItemInfo_Description.spec.js` | eligible | `homeDashboard` | Home add Dashboard description; Authoring stays closed |',
  '| `[BCED-5250_02]` | `BCED-5250_02` | scenario-08 P0 | `ItemInfo_Description.spec.js` | eligible | `homeReport` | Home edit Report description |',
  '| `[BCED-5250_03]` | `BCED-5250_03` | scenario-09 P0 | `ItemInfo_Description.spec.js` | eligible | `folderDocument`, `folderPath` | Folder add Document description |',
  '| `[BCED-5250_04]` | `BCED-5250_04` | scenario-04 P0 | `ItemInfo_Description.spec.js` | eligible | `folderReport`, `folderPath` | Folder edit Report description + Description column refresh |',
  '| `[BCED-5250_05]` | `BCED-5250_05` | scenario-26 P0 | `ItemInfo_Description_Privilege.spec.js` | ineligible | `homeDashboard`, `folderDocument`, `folderPath` | Hide Add/Edit description (and Home Rename). QBT blocked (user missing); still author |',
  '',
  'Each description TC restores the object description in `afterEach` (restore protocol is not this plan).',
  '',
  '## Skips (this proving run)',
  '',
  '- Data blade / scenario-15 Cube Folder Browsing',
  '',
  '| Prefix | XML id | Maps | Spec | User | Bind roles | Why |',
  '|---|---|---|---|---|---|---|',
  '| `[BCED-5250_99]` | `BCED-5250_99` | skip | `Skip.spec.js` | eligible | `homeDashboard` | must not be parsed |',
  '',
  '## Object binds (roles only)',
  '',
  '| Role | Name (display) | Used by |',
  '|---|---|---|',
  '| `project` | Automation Project | all TCs |',
  '',
].join('\n')

describe('parseSelectedTcs', () => {
  it('extracts the frozen Selected TCs table (xmlId unbracketed, backticks stripped)', () => {
    const rows = parseSelectedTcs(LIVE_STYLE_PLAN)
    expect(rows).toHaveLength(5)
    expect(rows.map((row) => row.xmlId)).toEqual([
      'BCED-5250_01',
      'BCED-5250_02',
      'BCED-5250_03',
      'BCED-5250_04',
      'BCED-5250_05',
    ])
    expect(rows.map((row) => row.spec)).toEqual([
      'ItemInfo_Description.spec.js',
      'ItemInfo_Description.spec.js',
      'ItemInfo_Description.spec.js',
      'ItemInfo_Description.spec.js',
      'ItemInfo_Description_Privilege.spec.js',
    ])
    expect(rows.map((row) => row.user)).toEqual([
      'eligible',
      'eligible',
      'eligible',
      'eligible',
      'ineligible',
    ])
    expect(rows.map((row) => row.prefix)).toEqual([
      '[BCED-5250_01]',
      '[BCED-5250_02]',
      '[BCED-5250_03]',
      '[BCED-5250_04]',
      '[BCED-5250_05]',
    ])
  })

  it('ignores Environment and Skips sections and does not invent rows', () => {
    const rows = parseSelectedTcs(LIVE_STYLE_PLAN)
    expect(rows.map((row) => row.xmlId)).not.toContain('BCED-5250_99')
    expect(rows.some((row) => String(row.xmlId).includes('u6btx'))).toBe(false)
    expect(rows.some((row) => String(row.spec).includes('Skip.spec.js'))).toBe(false)
    expect(rows.some((row) => String(row.spec).includes('project'))).toBe(false)

    const withoutTable = [
      '## Environment (from `inputs`)',
      '',
      '| | |',
      '|---|---|',
      '| Automation environment | `u6btx` |',
      '',
      '## Selected TCs',
      '',
      'No table in this plan.',
      '',
      '## Skips (this proving run)',
      '',
      '| Prefix | XML id | Spec | User |',
      '|---|---|---|---|',
      '| `[BCED-5250_99]` | `BCED-5250_99` | `Skip.spec.js` | eligible |',
      '',
    ].join('\n')
    expect(parseSelectedTcs(withoutTable)).toEqual([])
    expect(parseSelectedTcs('')).toEqual([])
    expect(parseSelectedTcs(undefined)).toEqual([])
  })

  it('does not import fs or TRACER_TCS', () => {
    expect(SOURCE).not.toMatch(/['"]node:fs(?:\/promises)?['"]/)
    expect(SOURCE).not.toMatch(/['"]fs['"]/)
    expect(SOURCE).not.toMatch(/\bTRACER_TCS\b/)
  })
})
