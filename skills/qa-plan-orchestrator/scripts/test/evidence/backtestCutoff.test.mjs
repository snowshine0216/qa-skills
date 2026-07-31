import { describe, expect, it } from 'vitest'
import {
  parseAsOf,
  classifyTreeByCutoff,
  applyKeyExclusions,
  renderExclusionTable,
  excludedKeysOf,
} from '../../lib/evidence/backtestCutoff.mjs'

// BCIN-8194's real tree, verified against live Jira on 2026-07-31. The four
// implementing stories predate 2026-07-16; the two defects and the docs story
// were filed after the feature shipped. This is the shape the whole change
// exists to separate.
const BCIN_8194_TREE = [
  { key: 'BCIN-8194', type: 'Feature', created: '2026-05-07T05:50:08.986-0400' },
  { key: 'BCIN-7815', type: 'Story', created: '2026-03-25T10:29:32.682-0400' },
  { key: 'BCDS-3814', type: 'Story', created: '2026-07-03T05:18:09.527-0400' },
  { key: 'BCDA-10608', type: 'Story', created: '2026-07-13T04:44:37.347-0400' },
  { key: 'BCIN-9107', type: 'Story', created: '2026-07-15T05:24:36.322-0400' },
  { key: 'BCIN-9138', type: 'Defect', created: '2026-07-20T01:39:23.778-0400' },
  { key: 'BCIN-9165', type: 'Defect', created: '2026-07-21T01:38:45.733-0400' },
  { key: 'DOC-832', type: 'Story', created: '2026-07-21T17:39:24.846-0400' },
]

describe('parseAsOf', () => {
  it('accepts a bare ISO date and pins it to the end of that day', () => {
    const parsed = parseAsOf('2026-07-19')
    expect(parsed.ok).toBe(true)
    expect(parsed.iso).toBe('2026-07-19')
    // End-of-day, so `--as-of 2026-07-19` includes everything filed ON the 19th.
    // A cutoff that silently means "midnight starting the 19th" would drop a
    // whole day of legitimate evidence without saying so.
    expect(parsed.epochMs).toBe(Date.parse('2026-07-19T23:59:59.999Z'))
  })

  it('accepts a full ISO timestamp verbatim', () => {
    const parsed = parseAsOf('2026-07-19T12:00:00Z')
    expect(parsed.ok).toBe(true)
    expect(parsed.epochMs).toBe(Date.parse('2026-07-19T12:00:00Z'))
  })

  it('rejects an unparseable value with a reason rather than defaulting', () => {
    for (const bad of ['yesterday', '19-07-2026', '2026-13-01']) {
      const parsed = parseAsOf(bad)
      expect(parsed.ok).toBe(false)
      expect(parsed.absent).toBe(false)
      expect(parsed.reason).toMatch(/as-of/i)
    }
  })

  it('treats an absent cutoff as "no cutoff", not as an error', () => {
    for (const absent of [null, undefined, '', '   ']) {
      const parsed = parseAsOf(absent)
      expect(parsed.ok).toBe(false)
      expect(parsed.absent).toBe(true)
      expect(parsed.reason).toBeNull()
    }
  })
})

describe('classifyTreeByCutoff — the BCIN-8194 acceptance shape', () => {
  const cutoff = parseAsOf('2026-07-19')

  it('excludes exactly the three post-cutoff members and keeps the four stories', () => {
    const result = classifyTreeByCutoff({
      members: BCIN_8194_TREE,
      cutoff,
      featureId: 'BCIN-8194',
    })
    expect(result.included).toEqual(['BCIN-8194', 'BCIN-7815', 'BCDS-3814', 'BCDA-10608', 'BCIN-9107'])
    expect(excludedKeysOf(result)).toEqual(['BCIN-9138', 'BCIN-9165', 'DOC-832'])
  })

  it('excludes DOC-832, a post-cutoff STORY, which a type=Defect filter would miss', () => {
    const result = classifyTreeByCutoff({ members: BCIN_8194_TREE, cutoff, featureId: 'BCIN-8194' })
    const doc = result.rows.find((row) => row.key === 'DOC-832')
    expect(doc.excluded).toBe(true)
    expect(doc.type).toBe('Story')
    expect(doc.reason).toMatch(/created 2026-07-21.*after the 2026-07-19 cutoff/)
  })

  it('records every member, excluded ones included — a shrunken table is the failure mode', () => {
    const result = classifyTreeByCutoff({ members: BCIN_8194_TREE, cutoff, featureId: 'BCIN-8194' })
    expect(result.rows).toHaveLength(BCIN_8194_TREE.length)
    expect(result.rows.map((row) => row.key).sort()).toEqual(BCIN_8194_TREE.map((m) => m.key).sort())
    for (const row of result.rows.filter((r) => r.excluded)) {
      expect(row.reason).toBeTruthy()
    }
  })

  it('never excludes the feature under test, even when its own created date is after the cutoff', () => {
    const result = classifyTreeByCutoff({
      members: [{ key: 'BCIN-8194', type: 'Feature', created: '2026-08-01T00:00:00Z' }],
      cutoff,
      featureId: 'BCIN-8194',
    })
    expect(result.included).toEqual(['BCIN-8194'])
    expect(excludedKeysOf(result)).toEqual([])
    // The nonsense is still reported rather than smoothed over.
    expect(result.rows[0].note).toMatch(/feature under test/i)
  })
})

describe('classifyTreeByCutoff — unresolved dates fail LOUD, not open and not closed', () => {
  const cutoff = parseAsOf('2026-07-19')

  it('keeps a member whose created date could not be resolved, and marks it unresolved', () => {
    const result = classifyTreeByCutoff({
      members: [
        { key: 'BCIN-8194', type: 'Feature', created: '2026-05-07T00:00:00Z' },
        { key: 'BCIN-9999', type: 'Story', created: null },
      ],
      cutoff,
      featureId: 'BCIN-8194',
    })
    expect(result.included).toContain('BCIN-9999')
    expect(result.unresolved).toEqual(['BCIN-9999'])
    expect(result.status).toBe('partial')
    const row = result.rows.find((r) => r.key === 'BCIN-9999')
    expect(row.excluded).toBe(false)
    expect(row.note).toMatch(/no created date/i)
  })

  it('reports status ok only when every member resolved', () => {
    const result = classifyTreeByCutoff({ members: BCIN_8194_TREE, cutoff, featureId: 'BCIN-8194' })
    expect(result.status).toBe('ok')
    expect(result.unresolved).toEqual([])
  })
})

describe('classifyTreeByCutoff — the type=Defect fallback switch', () => {
  it('excludes defects by NORMALIZED type when no cutoff is known', () => {
    const result = classifyTreeByCutoff({
      members: [
        { key: 'BCIN-8194', type: 'Feature', created: null },
        { key: 'BCIN-9138', type: ' defect ', created: null },
        { key: 'BCIN-9165', type: 'Bug', created: null },
        { key: 'DOC-832', type: 'Story', created: null },
      ],
      cutoff: parseAsOf(null),
      featureId: 'BCIN-8194',
      excludeDefects: true,
    })
    // Normalized, not literal-matched: `Bug` is the same thing under a
    // different Jira issue-type name, and ' defect ' is the same word with
    // whitespace. A filter that matches nothing looks exactly like a clean run.
    expect(excludedKeysOf(result)).toEqual(['BCIN-9138', 'BCIN-9165'])
    expect(result.rows.find((r) => r.key === 'BCIN-9138').reason).toMatch(/type/i)
  })

  it('does not exclude a post-cutoff story under the type switch alone', () => {
    const result = classifyTreeByCutoff({
      members: BCIN_8194_TREE,
      cutoff: parseAsOf(null),
      featureId: 'BCIN-8194',
      excludeDefects: true,
    })
    expect(excludedKeysOf(result)).toEqual(['BCIN-9138', 'BCIN-9165'])
    expect(result.included).toContain('DOC-832')
  })

  it('applies both switches together, reporting the cutoff reason first', () => {
    const result = classifyTreeByCutoff({
      members: BCIN_8194_TREE,
      cutoff: parseAsOf('2026-07-19'),
      featureId: 'BCIN-8194',
      excludeDefects: true,
    })
    expect(excludedKeysOf(result)).toEqual(['BCIN-9138', 'BCIN-9165', 'DOC-832'])
    expect(result.rows.find((r) => r.key === 'BCIN-9138').reason).toMatch(/cutoff/)
  })
})

describe('classifyTreeByCutoff — no mode selected is a pass-through', () => {
  it('excludes nothing and reports status off when neither switch is set', () => {
    const result = classifyTreeByCutoff({
      members: BCIN_8194_TREE,
      cutoff: parseAsOf(null),
      featureId: 'BCIN-8194',
    })
    expect(excludedKeysOf(result)).toEqual([])
    expect(result.included).toHaveLength(BCIN_8194_TREE.length)
    expect(result.status).toBe('off')
  })
})

describe('applyKeyExclusions', () => {
  it('drops excluded keys and preserves the order of the rest', () => {
    const keys = ['BCIN-8194', 'BCIN-7815', 'BCIN-9138', 'BCDS-3814', 'DOC-832']
    expect(applyKeyExclusions(keys, ['BCIN-9138', 'DOC-832']))
      .toEqual(['BCIN-8194', 'BCIN-7815', 'BCDS-3814'])
  })

  it('is a no-op on an empty exclusion set — the default path must be byte-identical', () => {
    const keys = ['BCIN-8194', 'BCIN-7815', 'BCIN-9138']
    expect(applyKeyExclusions(keys, [])).toEqual(keys)
    expect(applyKeyExclusions(keys, undefined)).toEqual(keys)
  })

  it('matches keys case-insensitively and ignores surrounding backticks or spaces', () => {
    expect(applyKeyExclusions(['BCIN-8194', '`BCIN-9138`', ' bcin-9165 '], ['BCIN-9138', 'BCIN-9165']))
      .toEqual(['BCIN-8194'])
  })
})

describe('renderExclusionTable', () => {
  const cutoff = parseAsOf('2026-07-19')
  const result = classifyTreeByCutoff({ members: BCIN_8194_TREE, cutoff, featureId: 'BCIN-8194' })

  it('renders every member with its verdict, so a leaky run and a clean run differ on disk', () => {
    const table = renderExclusionTable(result)
    expect(table).toMatch(/\| key \| type \| created \| verdict \| reason \|/)
    for (const member of BCIN_8194_TREE) expect(table).toContain(member.key)
    expect(table).toMatch(/BCIN-9138 \| Defect \| 2026-07-20 \| excluded \|/)
    expect(table).toMatch(/BCIN-7815 \| Story \| 2026-03-25 \| included \|/)
  })
})
