import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { costStateLines, findClaudeLog, locateClaudeLog } from '../../../lib/readers/usage/claudeFiles.mjs'

const SID = 'aaaa-1111'
const COST = '{"type":"cost-state","sessionId":"aaaa-1111","totalCostUSD":2}'
let root

const write = (rel, text) => {
  const path = join(root, rel)
  mkdirSync(join(path, '..'), { recursive: true })
  writeFileSync(path, text)
  return path
}

beforeEach(() => { root = mkdtempSync(join(tmpdir(), 'claude-projects-')) })
afterEach(() => rmSync(root, { recursive: true, force: true }))

describe('findClaudeLog', () => {
  it('finds <root>/<project>/<id>.jsonl among several project dirs', () => {
    write('-Users-a-proj-one/other-session.jsonl', COST)
    const path = write('-Users-a-proj-two/aaaa-1111.jsonl', COST)
    expect(findClaudeLog(root, SID)).toBe(path)
  })

  it('never finds a subagents/ copy of the same name', () => {
    write('-Users-a-proj-one/aaaa-1111/subagents/aaaa-1111.jsonl', COST)
    write('-Users-a-proj-one/parent/subagents/aaaa-1111.jsonl', COST)
    expect(findClaudeLog(root, SID)).toBe(null)
  })

  it('prefers the project-level log over a subagents/ copy', () => {
    write('-Users-a-proj-one/aaaa-1111/subagents/aaaa-1111.jsonl', COST)
    const path = write('-Users-a-proj-two/aaaa-1111.jsonl', COST)
    expect(findClaudeLog(root, SID)).toBe(path)
  })

  it.each(['../x', 'a/b', '', 'a b', null, undefined, 42])('rejects session id %j', (id) => {
    write('-Users-a-proj-one/x.jsonl', COST)
    expect(findClaudeLog(root, id)).toBe(null)
  })

  it('returns null for a missing projects root or log', () => {
    expect(findClaudeLog(join(root, 'nope'), SID)).toBe(null)
    expect(findClaudeLog(root, SID)).toBe(null)
  })

  it('never returns a symlinked transcript (lstat, not stat)', () => {
    const real = write('elsewhere/real.jsonl', COST)
    mkdirSync(join(root, '-Users-a-proj-one'), { recursive: true })
    symlinkSync(real, join(root, '-Users-a-proj-one', 'aaaa-1111.jsonl'))
    expect(findClaudeLog(root, SID)).toBe(null)
  })

  it('ignores a directory that happens to have the log name', () => {
    mkdirSync(join(root, '-Users-a-proj-one', 'aaaa-1111.jsonl'), { recursive: true })
    expect(findClaudeLog(root, SID)).toBe(null)
  })
})

describe('locateClaudeLog', () => {
  it('a regular log → its path; none → null', () => {
    expect(locateClaudeLog(root, SID)).toBe(null)
    const path = write('-Users-a-proj-two/aaaa-1111.jsonl', COST)
    expect(locateClaudeLog(root, SID)).toBe(path)
  })

  it('a symlinked log → refused with TRANSCRIPT_SYMLINK, never read', () => {
    const real = write('elsewhere/real.jsonl', COST)
    mkdirSync(join(root, '-Users-a-proj-one'), { recursive: true })
    symlinkSync(real, join(root, '-Users-a-proj-one', 'aaaa-1111.jsonl'))
    expect(locateClaudeLog(root, SID)).toEqual({ refused: 'TRANSCRIPT_SYMLINK' })
  })
})

describe('costStateLines', () => {
  it('never reads through a symlink swapped in after the lookup (O_NOFOLLOW)', async () => {
    const real = write('elsewhere/real.jsonl', COST)
    const link = join(root, 'link.jsonl')
    symlinkSync(real, link)
    await expect(costStateLines(link)).rejects.toThrow()
  })

  it('passes through only cost-state lines and the first assistant line (its time starts the session), in order', async () => {
    const second = COST.replace('2}', '3}')
    const path = write('p/aaaa-1111.jsonl', [
      '{"type":"user","message":{"content":"secret words"}}', COST, '', '{"type":"assistant","n":1}', second, '{"type":"assistant","n":2}',
    ].join('\n'))
    expect(await costStateLines(path)).toEqual([COST, '{"type":"assistant","n":1}', second])
  })

  it('handles CRLF line endings and a file with no trailing newline', async () => {
    const path = write('p/aaaa-1111.jsonl', `{"type":"user"}\r\n${COST}`)
    expect(await costStateLines(path)).toEqual([COST])
  })
})
