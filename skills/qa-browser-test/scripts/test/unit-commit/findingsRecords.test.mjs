// Pure seams of findingsRecords.mjs — parsing, stamping and serializing a per-unit
// findings.jsonl. All three were one interleaved expression inside commitUnitLocked, where
// the only way to reach them was a full commit against a real run directory, and where the
// stamping predicate was written out by hand beside an already-exported `needsBackfill`.
import { describe, it, expect } from 'vitest'
import { parseFindingsLines, stampFindingIds, serializeFindingsLines } from '../../lib/unit-commit/findingsRecords.mjs'

const line = (obj) => JSON.stringify(obj)

describe('parseFindingsLines', () => {
  it('returns the parsed records in file order', () => {
    const raw = [line({ id: 'a' }), line({ id: 'b' })].join('\n')
    expect(parseFindingsLines(raw)).toEqual({ records: [{ id: 'a' }, { id: 'b' }], malformed: [] })
  })

  it('separates malformed lines from records instead of dropping them silently (F9)', () => {
    const raw = [line({ id: 'a' }), '{not json', line({ id: 'b' })].join('\n')
    const { records, malformed } = parseFindingsLines(raw)
    expect(records).toEqual([{ id: 'a' }, { id: 'b' }])
    expect(malformed).toEqual(['{not json'])
  })

  it('drops blank and whitespace-only lines WITHOUT reporting them as malformed', () => {
    const raw = ['', line({ id: 'a' }), '   ', '', line({ id: 'b' }), ''].join('\n')
    const { records, malformed } = parseFindingsLines(raw)
    expect(records).toHaveLength(2)
    expect(malformed).toEqual([])
  })

  it('drops a line that parses to a FALSY value — it carries no record to stamp', () => {
    // `null`/`0`/`false` are valid JSON but not findings. Letting one through would reach
    // stampFindingIds, which would spread it into a bare `{finding_id}` ghost record.
    const raw = ['null', '0', 'false', '""', line({ id: 'a' })].join('\n')
    const { records, malformed } = parseFindingsLines(raw)
    expect(records).toEqual([{ id: 'a' }])
    expect(malformed).toEqual([])
  })

  it('returns empty lists for empty input', () => {
    expect(parseFindingsLines('')).toEqual({ records: [], malformed: [] })
  })
})

describe('stampFindingIds', () => {
  const opts = { unitId: 'scenario-01', generation: 2 }

  it('stamps <unit_id>:<gen>:<seq> on every record lacking an id', () => {
    const { stamped, changed } = stampFindingIds([{ id: 'a' }, { id: 'b' }], opts)
    expect(stamped.map((r) => r.finding_id)).toEqual(['scenario-01:2:0', 'scenario-01:2:1'])
    expect(changed).toBe(true)
  })

  it('numbers seq by WHOLE-FILE index, not by position among the unstamped records', () => {
    // A partial back-fill must not renumber: the third record is seq 2 because it is the
    // third line of the file, even though it is the first one being stamped.
    const records = [{ finding_id: 'x:1:0' }, { finding_id: 'x:1:1' }, { id: 'fresh' }]
    const { stamped } = stampFindingIds(records, opts)
    expect(stamped[2].finding_id).toBe('scenario-01:2:2')
  })

  it('leaves an already-stamped record untouched BY REFERENCE, so changed is false', () => {
    const records = [{ finding_id: 'x:1:0' }, { finding_id: 'x:1:1' }]
    const { stamped, changed } = stampFindingIds(records, opts)
    expect(changed).toBe(false)
    expect(stamped[0]).toBe(records[0])
    expect(stamped[1]).toBe(records[1])
  })

  it('back-fills an EMPTY-STRING finding_id — presence of the key is not enough', () => {
    const { stamped, changed } = stampFindingIds([{ finding_id: '' }], opts)
    expect(stamped[0].finding_id).toBe('scenario-01:2:0')
    expect(changed).toBe(true)
  })

  it('back-fills a non-string finding_id', () => {
    const { stamped } = stampFindingIds([{ finding_id: 7 }], opts)
    expect(stamped[0].finding_id).toBe('scenario-01:2:0')
  })

  it('reports changed:true when only SOME records needed stamping', () => {
    const { changed } = stampFindingIds([{ finding_id: 'x:1:0' }, { id: 'fresh' }], opts)
    expect(changed).toBe(true)
  })

  it('does not mutate the input records', () => {
    const records = [{ id: 'a' }]
    stampFindingIds(records, opts)
    expect(records[0]).toEqual({ id: 'a' })
  })
})

describe('serializeFindingsLines', () => {
  it('emits one JSON object per line, newline-terminated', () => {
    expect(serializeFindingsLines([{ id: 'a' }, { id: 'b' }])).toBe('{"id":"a"}\n{"id":"b"}\n')
  })

  it('round-trips through parseFindingsLines', () => {
    const records = [{ id: 'a', unit_id: 'u' }, { id: 'b', unit_id: 'u' }]
    expect(parseFindingsLines(serializeFindingsLines(records)).records).toEqual(records)
  })
})
