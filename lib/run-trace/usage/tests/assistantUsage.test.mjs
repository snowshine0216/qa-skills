import { describe, it, expect } from 'vitest'
import { parseAssistantUsage, namesRunDir, namesAnyRunDir, namedInFirstMessage, namedRunOf, relativeRunOf, stageMarkerOf } from '../assistantUsage.mjs'

// Numbers and ids copied from a real Claude Code session log. No message text.
const usage = (input, output, cacheRead, cacheCreation) => ({
  input_tokens: input,
  output_tokens: output,
  cache_read_input_tokens: cacheRead,
  cache_creation_input_tokens: cacheCreation,
})

const assistant = ({ ts, mid, rid, model = 'claude-opus-5-5', u }) => JSON.stringify({
  type: 'assistant',
  timestamp: ts,
  requestId: rid,
  message: { id: mid, model, usage: u },
})

const A1 = { mid: 'msg_011Ch9uJfKEFH6oxARWEbAJs', rid: 'req_011Ch9uJegnA3q32w6qcT4WC', u: usage(2, 853, 28261, 43757) }
const A2 = { mid: 'msg_011Ch9uKNw1U5eShc5qaFbVs', rid: 'req_011Ch9uKNjcAmE43YQbvkGnq', u: usage(2, 777, 72018, 10813) }

describe('parseAssistantUsage', () => {
  it('maps an assistant line to ts, model and the four token counts', () => {
    const lines = [assistant({ ...A1, ts: '2026-11-18T06:15:05.288Z' })]
    expect(parseAssistantUsage(lines)).toEqual([
      {
        ts: '2026-11-18T06:15:05.288Z', model: 'claude-opus-5-5', input: 2, output: 853, cacheRead: 28261,
        cacheCreation: 43757, cacheCreation5m: 43757, cacheCreation1h: 0,
      },
    ])
  })

  it('splits cache writes by TTL from usage.cache_creation', () => {
    const u = { ...usage(2621, 74156, 13229835, 542562), cache_creation: { ephemeral_5m_input_tokens: 175967, ephemeral_1h_input_tokens: 366595 } }
    const [entry] = parseAssistantUsage([assistant({ ts: '2026-11-22T00:00:00.000Z', mid: 'msg_ttl', rid: 'req_ttl', u })])
    expect(entry).toMatchObject({ cacheCreation: 542562, cacheCreation5m: 175967, cacheCreation1h: 366595 })
  })

  it('counts every cache write as 5-minute when the split is absent', () => {
    const [entry] = parseAssistantUsage([assistant({ ts: '2026-11-22T00:00:00.000Z', mid: 'msg_old', rid: 'req_old', u: usage(1, 1, 0, 900) })])
    expect(entry).toMatchObject({ cacheCreation: 900, cacheCreation5m: 900, cacheCreation1h: 0 })
  })

  it('prices a cache-write remainder the split does not cover as 5-minute', () => {
    const u = { ...usage(0, 1, 0, 1000), cache_creation: { ephemeral_1h_input_tokens: 600 } }
    const [entry] = parseAssistantUsage([assistant({ ts: '2026-11-22T00:00:00.000Z', mid: 'msg_rem', rid: 'req_rem', u })])
    expect(entry).toMatchObject({ cacheCreation: 1000, cacheCreation5m: 400, cacheCreation1h: 600 })
  })

  it('replaces a model that is not a plain model id with (invalid)', () => {
    const lines = [assistant({ ...A1, ts: '2026-11-18T06:15:05.288Z', model: 'a secret note about the plan' })]
    const [entry] = parseAssistantUsage(lines)
    expect(entry.model).toBe('(invalid)')
    expect(JSON.stringify(entry)).not.toContain('secret')
  })

  it('counts one API response once when it spans several lines (same message.id and requestId)', () => {
    const lines = [
      assistant({ ...A1, ts: '2026-11-18T06:15:05.288Z' }),
      assistant({ ...A1, ts: '2026-11-18T06:15:06.039Z' }),
      assistant({ ...A1, ts: '2026-11-18T06:15:07.642Z' }),
      assistant({ ...A2, ts: '2026-11-18T06:15:15.139Z' }),
      assistant({ ...A2, ts: '2026-11-18T06:15:15.692Z' }),
    ]
    const out = parseAssistantUsage(lines)
    expect(out.map((e) => e.ts)).toEqual(['2026-11-18T06:15:05.288Z', '2026-11-18T06:15:15.139Z'])
    expect(out.map((e) => e.output)).toEqual([853, 777])
  })

  it('skips unparseable lines, non-assistant lines and lines without usage', () => {
    const lines = [
      '{not json',
      '',
      JSON.stringify({ type: 'user', timestamp: '2026-11-18T06:15:00.000Z', message: { role: 'user' } }),
      JSON.stringify({ type: 'assistant', timestamp: '2026-11-18T06:15:01.000Z', message: { id: 'm', model: 'claude-opus-5-5' } }),
      assistant({ ...A2, ts: '2026-11-18T06:15:15.139Z' }),
    ]
    expect(parseAssistantUsage(lines)).toHaveLength(1)
  })

  it('skips synthetic and zero-usage entries', () => {
    const lines = [
      assistant({ ts: '2026-11-21T02:25:54.349Z', mid: 'c4d06271-72c8-4b40-9b6b-a30d68ca1046', rid: null, model: '<synthetic>', u: usage(0, 0, 0, 0) }),
      assistant({ ts: '2026-11-21T02:25:55.000Z', mid: 'msg_zero', rid: 'req_zero', u: usage(0, 0, 0, 0) }),
      assistant({ ts: '2026-11-21T02:25:56.000Z', mid: 'msg_syn2', rid: 'req_syn2', model: '<synthetic>', u: usage(5, 5, 0, 0) }),
    ]
    expect(parseAssistantUsage(lines)).toEqual([])
  })

  it('does not mutate its input', () => {
    const lines = Object.freeze([assistant({ ...A1, ts: '2026-11-18T06:15:05.288Z' })])
    expect(() => parseAssistantUsage(lines)).not.toThrow()
  })
})

const userLine = (content) => JSON.stringify({ type: 'user', message: { role: 'user', content } })
const RUN = '/repo/output/defect-verify/BCVE-1/20261121T0100Z-claude'

describe('namesRunDir', () => {
  it('is true when the first user message (string content) contains the runDir', () => {
    expect(namesRunDir([userLine(`work in ${RUN} please`)], RUN)).toBe(true)
  })

  it('reads text parts of array content', () => {
    expect(namesRunDir([userLine([{ type: 'text', text: `RUN_DIR=${RUN}` }])], RUN)).toBe(true)
  })

  it('looks at the first user message only', () => {
    const lines = [
      JSON.stringify({ type: 'attachment' }),
      userLine('a different run'),
      userLine(`later mention of ${RUN}`),
    ]
    expect(namesRunDir(lines, RUN)).toBe(false)
  })

  it('is false for no user message, an empty runDir, or unparseable lines', () => {
    expect(namesRunDir(['{bad', JSON.stringify({ type: 'assistant' })], RUN)).toBe(false)
    expect(namesRunDir([userLine(`x ${RUN}`)], '')).toBe(false)
  })

  it('returns a plain boolean', () => {
    expect(typeof namesRunDir([userLine(RUN)], RUN)).toBe('boolean')
  })
})

describe('namesRunDir names a run by its place under output/defect-verify, not by the absolute path', () => {
  it('a run folder read under another root is still the run the subagent was given', () => {
    const given = '/Users/a/repo/output/defect-verify/BCFR-7/20261128T0425Z-claude'
    expect(namesRunDir([userLine(`RUN_DIR=${given}\nFirst: step`)], '/tmp/copy/output/defect-verify/BCFR-7/20261128T0425Z-claude')).toBe(true)
  })

  it('is false for a run whose name only starts the given one (-claude vs -claude-2)', () => {
    expect(namesRunDir([userLine('RUN_DIR=/r/output/defect-verify/BCFR-7/20261128T0425Z-claude-2 go')], '/r/output/defect-verify/BCFR-7/20261128T0425Z-claude')).toBe(false)
  })

  it('the RUN_DIR= line names the one owner even when the message also cites an earlier run folder', () => {
    const lines = [userLine('A previous run (/r/output/defect-verify/BCFR-7/20261128T0454Z-claude/results.md) failed.\nRUN_DIR=/r/output/defect-verify/BCFR-7/20261128T0630Z-claude')]
    expect(namesRunDir(lines, '/r/output/defect-verify/BCFR-7/20261128T0630Z-claude')).toBe(true)
    expect(namesRunDir(lines, '/r/output/defect-verify/BCFR-7/20261128T0454Z-claude')).toBe(false)
  })

  it('without a RUN_DIR= line the first run folder the message names is the owner', () => {
    const lines = [userLine('work in output/defect-verify/BCFR-7/R1 then compare output/defect-verify/BCFR-7/R2')]
    expect(namesRunDir(lines, '/x/output/defect-verify/BCFR-7/R1')).toBe(true)
    expect(namesRunDir(lines, '/x/output/defect-verify/BCFR-7/R2')).toBe(false)
  })

  it('is false for a runDir that is not under output/defect-verify', () => {
    expect(namesRunDir([userLine('RUN_DIR=/r/output/defect-verify/BCFR-7/R1')], '/r/elsewhere/BCFR-7/R1')).toBe(false)
  })
})

describe('namedRunOf / relativeRunOf', () => {
  it('namedRunOf is the <KEY>/<run> of the RUN_DIR= line, else of the first run folder named, else null', () => {
    expect(namedRunOf([userLine('see output/defect-verify/BCFR-7/R0/x.md\nRUN_DIR=/a/output/defect-verify/BCFR-7/R1')])).toBe('BCFR-7/R1')
    expect(namedRunOf([userLine('see /a/output/defect-verify/BCFR-7/R0/results.md')])).toBe('BCFR-7/R0')
    expect(namedRunOf([userLine('nothing'), userLine('RUN_DIR=/a/output/defect-verify/BCFR-7/R1')])).toBeNull()
  })

  it('relativeRunOf is <KEY>/<run> of a run folder path (trailing slash allowed), else null', () => {
    expect(relativeRunOf('/x/y/output/defect-verify/BCFR-7/20261128T0425Z-claude/')).toBe('BCFR-7/20261128T0425Z-claude')
    expect(relativeRunOf('/x/y/BCFR-7/20261128T0425Z-claude')).toBeNull()
    expect(relativeRunOf(null)).toBeNull()
  })
})

describe('namesAnyRunDir', () => {
  it('is true when the first user message names some defect-verify run folder', () => {
    expect(namesAnyRunDir([userLine('RUN_DIR=/x/output/defect-verify/BCVE-9/20261121T0200Z-claude go')])).toBe(true)
    expect(namesAnyRunDir([userLine([{ type: 'text', text: RUN }])])).toBe(true)
  })

  it('is false for a key folder without a run, another skill, or a later mention', () => {
    expect(namesAnyRunDir([userLine('see /x/output/defect-verify/BCVE-9/')])).toBe(false)
    expect(namesAnyRunDir([userLine('see /x/output/rtt-verify/BCVE-9/run1')])).toBe(false)
    expect(namesAnyRunDir([userLine('nothing'), userLine(RUN)])).toBe(false)
    expect(namesAnyRunDir(['{bad'])).toBe(false)
  })
})

describe('namedInFirstMessage', () => {
  it('returns the strings the first user message names, in the order given', () => {
    const lines = [userLine([{ type: 'text', text: 'Assess BCVE-12 and save assess/BCFR-7.json' }])]
    expect(namedInFirstMessage(lines, ['BCFR-7', 'BCDA-1', 'BCVE-12'])).toEqual(['BCFR-7', 'BCVE-12'])
  })

  it('needs a whole token: BCDA-12 is not named by BCDA-125 or XBCDA-12', () => {
    expect(namedInFirstMessage([userLine('assess BCDA-125 and XBCDA-12')], ['BCDA-12'])).toEqual([])
    expect(namedInFirstMessage([userLine('key=BCDA-12.')], ['BCDA-12'])).toEqual(['BCDA-12'])
  })

  it('looks at the first user message only and ignores empty or non-string candidates', () => {
    expect(namedInFirstMessage([userLine('nothing'), userLine('BCVE-1')], ['BCVE-1'])).toEqual([])
    expect(namedInFirstMessage([userLine('BCVE-1')], ['', null, 'BCVE-1'])).toEqual(['BCVE-1'])
    expect(namedInFirstMessage(['{bad'], ['BCVE-1'])).toEqual([])
  })
})

describe('stageMarkerOf', () => {
  it('returns the step the first user message marks with DEFECT_VERIFY_STAGE=<step>, never the text', () => {
    expect(stageMarkerOf([userLine('SECRET do it. DEFECT_VERIFY_STAGE=build-inclusion RUN_DIR=/x')])).toBe('build-inclusion')
    expect(stageMarkerOf([userLine([{ type: 'text', text: 'DEFECT_VERIFY_STAGE=verdict' }])])).toBe('verdict')
  })

  it('is null without the marker, with a malformed marker, or when only a later message carries it', () => {
    expect(stageMarkerOf([userLine('no marker here')])).toBeNull()
    expect(stageMarkerOf([userLine('DEFECT_VERIFY_STAGE=')])).toBeNull()
    expect(stageMarkerOf([userLine('XDEFECT_VERIFY_STAGE=apply')])).toBeNull()
    expect(stageMarkerOf([userLine('first'), userLine('DEFECT_VERIFY_STAGE=apply')])).toBeNull()
    expect(stageMarkerOf(['{bad'])).toBeNull()
  })
})
