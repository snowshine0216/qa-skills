// Base health facts (SPEC-base-registry §2, §5): one surface per registry entry and one item per backlog
// row, parsed with qa-test-plan's own registry parsers. Pure.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { backlogItems, surfaceFacts, surfacesOf } from '../../../lib/readers/formal/base.mjs'
import { FIXTURES } from './fixtureRoot.mjs'

const MODELS = join(FIXTURES, 'repo', 'skills', 'qa-test-plan', 'references', 'models')
const registryText = readFileSync(join(MODELS, 'registry.json'), 'utf8')
const backlogText = readFileSync(join(MODELS, 'report-editor', 'backlog.md'), 'utf8')

describe('surfacesOf', () => {
  it('the registry surfaces, or the parse problems', () => {
    expect(surfacesOf(registryText).surfaces.map((s) => s.id)).toEqual(['report-editor'])
    expect(surfacesOf('{').problems[0]).toMatch(/^registry.json does not parse/)
    expect(surfacesOf('{"surfaces": []}').problems).toEqual(['registry.json: "surfaces" must be a non-empty array'])
  })
})

describe('backlogItems', () => {
  it('one item per row: kind, open or closed, the closing PR and day', () => {
    const { items, problems } = backlogItems('report-editor', backlogText)
    expect(problems).toEqual([])
    expect(items).toHaveLength(16)
    expect(items[0]).toMatchObject({ surface: 'report-editor', id: 'BG-1', opened: '2026-11-24', itemKind: 'open-constant', status: 'open', closedBy: null, closedOn: null })
    expect(items.find((i) => i.id === 'BG-13')).toMatchObject({ itemKind: 'base-gap', status: 'closed', closedBy: '#1259', closedOn: '2026-11-24' })
  })

  it('a broken backlog returns its problems', () => {
    expect(backlogItems('s', 'no table').problems).toEqual(['backlog: no | ID | Opened | Kind | Item | Source | Status | table'])
  })
})

describe('surfaceFacts', () => {
  const [surface] = surfacesOf(registryText).surfaces
  const { items } = backlogItems('report-editor', backlogText)

  it('contract, status, probe age, whether the build was recorded and the backlog split by kind', () => {
    expect(surfaceFacts(surface, items, '2026-11-30')).toEqual({
      kind: 'surface', id: 'report-editor', module: 'ReportWorkingInstance', contract: 'R1', status: 'active',
      env: 'tec-l-1183620', probedOn: '2026-11-24', probeAgeDays: 6, buildRecorded: false,
      backlog: {
        open: 15, closed: 1,
        byKind: {
          'base-gap': { open: 1, closed: 1 }, 'open-constant': { open: 2, closed: 0 }, 'open-question': { open: 11, closed: 0 },
          'probe-drift': { open: 1, closed: 0 }, 'unreachable-escape': { open: 0, closed: 0 },
        },
      },
      baseRules: null, ruleNotes: null,
    })
  })

  it('the base rules: the INVARIANT names of the base cfg, read with qa-test-plan cfgInvariants', () => {
    const cfg = readFileSync(join(MODELS, 'report-editor', 'ReportWorkingInstance.cfg'), 'utf8')
    expect(surfaceFacts(surface, items, '2026-11-30', cfg).baseRules).toEqual(['TypeOK', 'INV_LIVE', 'INV_NOLOSS', 'INV_ASK', 'INV_CONSUME'])
  })

  it('the base rules\' plain words: the comment above each base cfg INVARIANT in the base module', () => {
    const cfg = readFileSync(join(MODELS, 'report-editor', 'ReportWorkingInstance.cfg'), 'utf8')
    const tla = readFileSync(join(MODELS, 'report-editor', 'ReportWorkingInstance.tla'), 'utf8')
    expect(surfaceFacts(surface, items, '2026-11-30', cfg, tla).ruleNotes).toMatchObject({ INV_LIVE: 'in a live editor the grid shows the current definition.' })
    expect(surfaceFacts(surface, items, '2026-11-30', cfg, tla).ruleNotes).not.toHaveProperty('TypeOK')
    expect(surfaceFacts(surface, items, '2026-11-30', null, tla).ruleNotes).toBe(null)
  })

  it('a recorded build and an unreadable backlog (null counts, never 0)', () => {
    const facts = surfaceFacts({ ...surface, build: { ...surface.build, build: '11.5.0400' } }, null, '2026-11-24')
    expect(facts).toMatchObject({ buildRecorded: true, probeAgeDays: 0, backlog: null })
  })
})
