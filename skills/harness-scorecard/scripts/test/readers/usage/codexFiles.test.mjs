import { chmodSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { codexUsageLines, findCodexLog } from '../../../lib/readers/usage/codexFiles.mjs'

const SID = '01a1d8ef-aeb8-7a71-b42d-586c389ce75d'
const OTHER = '0f0f0f0f-0000-7000-8000-000000000000'
const meta = (id, sessionId = id) => JSON.stringify({ type: 'session_meta', payload: { id, session_id: sessionId, cwd: '/w' } })
const TOKENS = '{"type":"event_msg","payload":{"type":"token_count","info":null}}'
let root

const write = (rel, text) => {
  const path = join(root, rel)
  mkdirSync(join(path, '..'), { recursive: true })
  writeFileSync(path, text)
  return path
}
const rollout = (day, stamp, id, text = meta(id)) => write(`2026/11/${day}/rollout-2026-11-${day}T${stamp}-${id}.jsonl`, text)

beforeEach(() => { root = mkdtempSync(join(tmpdir(), 'codex-sessions-')) })
afterEach(() => rmSync(root, { recursive: true, force: true }))

describe('findCodexLog: file name', () => {
  it('finds the rollout whose name ends with the session id', async () => {
    rollout('14', '10-00-00', OTHER)
    const path = rollout('15', '09-00-00', SID)
    expect(await findCodexLog(root, SID)).toBe(path)
  })

  it('returns null for a missing root or no match', async () => {
    expect(await findCodexLog(join(root, 'nope'), SID)).toBe(null)
    rollout('14', '10-00-00', OTHER)
    expect(await findCodexLog(root, SID)).toBe(null)
  })

  it.each(['../x', 'a/b', '', 'a b', '*', null, undefined, 42])('rejects session id %j', async (id) => {
    rollout('14', '10-00-00', OTHER)
    expect(await findCodexLog(root, id)).toBe(null)
  })

  it('an id equal to the last segment of another rollout id never binds by name', async () => {
    rollout('14', '10-00-00', OTHER)
    expect(await findCodexLog(root, '000000000000')).toBe(null)
  })

  it('a name whose part before the id is not a rollout timestamp does not bind by name', async () => {
    write(`2026/11/14/rollout-x-${SID}.jsonl`, meta('someone-else'))
    expect(await findCodexLog(root, SID)).toBe(null)
  })

  it('ignores files that are not rollout jsonl, and files outside yyyy/mm/dd', async () => {
    write(`2026/11/14/notes-${SID}.jsonl`, meta(SID))
    write(`2026/11/14/rollout-x-${SID}.json`, meta(SID))
    write(`2026/11/14/deeper/rollout-x-${SID}.jsonl`, meta(SID))
    write(`rollout-x-${SID}.jsonl`, meta(SID))
    expect(await findCodexLog(root, SID)).toBe(null)
  })

  it('never follows a symlinked file or directory', async () => {
    const outside = mkdtempSync(join(tmpdir(), 'codex-outside-'))
    try {
      writeFileSync(join(outside, `rollout-x-${SID}.jsonl`), meta(SID))
      mkdirSync(join(root, '2026', '11', '14'), { recursive: true })
      symlinkSync(join(outside, `rollout-x-${SID}.jsonl`), join(root, '2026', '11', '14', `rollout-x-${SID}.jsonl`))
      symlinkSync(outside, join(root, '2026', '11', '15'))
      expect(await findCodexLog(root, SID)).toBe(null)
    } finally {
      rmSync(outside, { recursive: true, force: true })
    }
  })
})

describe('findCodexLog: session_meta fallback', () => {
  it('never stands a child thread in for the session: a session_id-only match is not found', async () => {
    rollout('14', '10-00-00', OTHER)
    rollout('15', '09-00-00', 'cccc-1', meta('cccc-1', SID))
    expect(await findCodexLog(root, SID)).toBe(null)
  })

  it('finds a renamed rollout whose session_meta.id matches', async () => {
    rollout('14', '09-00-00', 'cccc-1', meta('cccc-1', SID))
    const renamed = write('2026/11/15/rollout-renamed.jsonl', meta(SID, 'root-x'))
    expect(await findCodexLog(root, SID)).toBe(renamed)
  })

  it('stops at the first session_meta match and reads no later file', async () => {
    const first = write('2026/11/14/rollout-a.jsonl', meta(SID))
    const locked = write('2026/11/15/rollout-b.jsonl', meta(OTHER))
    chmodSync(locked, 0o000)
    try {
      expect(await findCodexLog(root, SID)).toBe(first)
    } finally {
      chmodSync(locked, 0o644)
    }
  })

  it('reads only the first few lines of each file', async () => {
    const late = Array.from({ length: 20 }, () => TOKENS)
    write('2026/11/14/rollout-late.jsonl', [...late, meta(SID)].join('\n'))
    expect(await findCodexLog(root, SID)).toBe(null)
  })

  it('skips an unparseable session_meta line', async () => {
    write('2026/11/14/rollout-bad.jsonl', `{"type":"session_meta","payload":{"id":"${SID}"`)
    expect(await findCodexLog(root, SID)).toBe(null)
  })
})

describe('codexUsageLines', () => {
  it('passes through only session_meta, turn_context and token_count lines, in order', async () => {
    const turn = '{"type":"turn_context","payload":{"model":"gpt-6-luna"}}'
    const path = rollout('14', '09-00-00', SID, [
      meta(SID), '{"type":"response_item","payload":{"type":"message","content":"secret words"}}', turn, '',
      '{"type":"event_msg","payload":{"type":"agent_message","message":"hi"}}', TOKENS,
    ].join('\r\n'))
    expect(await codexUsageLines(path)).toEqual([meta(SID), turn, TOKENS])
  })
})
