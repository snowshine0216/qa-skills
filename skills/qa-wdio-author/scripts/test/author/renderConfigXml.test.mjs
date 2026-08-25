import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseSelectedTcs } from '../../lib/author/parseSelectedTcs.mjs'
import { renderConfigXml } from '../../lib/author/renderConfigXml.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const SOURCE = readFileSync(join(HERE, '../../lib/author/renderConfigXml.mjs'), 'utf8')

const TRACER_TABLE = [
  '## Selected TCs',
  '',
  '| Prefix | XML id | Maps | Spec | User | Bind roles | Why |',
  '|---|---|---|---|---|---|---|',
  '| `[BCED-5250_01]` | `BCED-5250_01` | scenario-01 P0 | `ItemInfo_Description.spec.js` | eligible | `homeDashboard` | Home add |',
  '| `[BCED-5250_02]` | `BCED-5250_02` | scenario-08 P0 | `ItemInfo_Description.spec.js` | eligible | `homeReport` | Home edit |',
  '| `[BCED-5250_03]` | `BCED-5250_03` | scenario-09 P0 | `ItemInfo_Description.spec.js` | eligible | `folderDocument` | Folder add |',
  '| `[BCED-5250_04]` | `BCED-5250_04` | scenario-04 P0 | `ItemInfo_Description.spec.js` | eligible | `folderReport` | Folder edit |',
  '| `[BCED-5250_05]` | `BCED-5250_05` | scenario-26 P0 | `ItemInfo_Description_Privilege.spec.js` | ineligible | `homeDashboard` | Privilege hide |',
  '',
].join('\n')

const TRACER_XML = [
  "<?xml version=\"1.0\" encoding=\"utf-8\" ?>",
  '<root>',
  "    <TestSuite id='01' name='ItemInfo_Description.spec.js'>",
  '        <TC>BCED-5250_01</TC>',
  '        <TC>BCED-5250_02</TC>',
  '        <TC>BCED-5250_03</TC>',
  '        <TC>BCED-5250_04</TC>',
  '    </TestSuite>',
  "    <TestSuite id='02' name='ItemInfo_Description_Privilege.spec.js'>",
  '        <TC>BCED-5250_05</TC>',
  '    </TestSuite>',
  '</root>',
  '',
].join('\n')

describe('renderConfigXml', () => {
  it('emits two TestSuites from the frozen tracer table (no brackets in XML ids)', () => {
    const xml = renderConfigXml(parseSelectedTcs(TRACER_TABLE))
    expect(xml).toBe(TRACER_XML)
    expect(xml.match(/<TestSuite /g)).toHaveLength(2)
    expect(xml).toContain("id='01'")
    expect(xml).toContain("id='02'")
    expect(xml).toContain('<TC>BCED-5250_05</TC>')
    expect(xml).not.toContain('[BCED-5250_')
  })

  it('follows the table grouping: one spec yields one TestSuite', () => {
    const xml = renderConfigXml([
      { xmlId: 'OTHER-1_01', spec: 'Single.spec.js' },
      { xmlId: 'OTHER-1_02', spec: 'Single.spec.js' },
    ])
    expect(xml.match(/<TestSuite /g)).toHaveLength(1)
    expect(xml).toBe([
      "<?xml version=\"1.0\" encoding=\"utf-8\" ?>",
      '<root>',
      "    <TestSuite id='01' name='Single.spec.js'>",
      '        <TC>OTHER-1_01</TC>',
      '        <TC>OTHER-1_02</TC>',
      '    </TestSuite>',
      '</root>',
      '',
    ].join('\n'))
    expect(xml).not.toContain('ItemInfo_Description')
    expect(xml).not.toContain('BCED-5250')
  })

  it('does not import fs or TRACER_TCS', () => {
    expect(SOURCE).not.toMatch(/['"]node:fs(?:\/promises)?['"]/)
    expect(SOURCE).not.toMatch(/['"]fs['"]/)
    expect(SOURCE).not.toMatch(/\bTRACER_TCS\b/)
  })
})
