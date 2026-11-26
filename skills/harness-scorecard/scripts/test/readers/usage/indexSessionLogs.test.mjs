// readUsage + scheduled automation-review session logs (SPEC-verify-areview-cost §4.4), on real temp roots:
// stamped A and B sessions keep their rows, unstamped C and D sessions get theirs, nothing counted twice.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { validateRow } from '../../../lib/ledger/schema.mjs'
import { readUsage } from '../../../lib/readers/usage/index.mjs'
import { SECRET, logName, scheduleLine, sessionJson } from '../areview/sessionLogFixtures.mjs'

const READ_AT = '2026-11-22T02:00:00.000Z'
const RUN = 'automation-review/afternoon/2026-11-19'
const SLUG = 'afternoon_2026-11-19_j_s_TC1'
const T = { A: '2026-11-19T09:57:53Z', B: '2026-11-19T10:01:35Z', C: '2026-11-19T10:30:00Z', D: '2026-11-19T10:40:00Z' }
const END = { A: T.B, B: '2026-11-19T10:01:48Z', C: '2026-11-19T10:35:00Z', D: '2026-11-19T10:55:00Z' }
const costLine = (cost) => JSON.stringify({
  type: 'cost-state', totalCostUSD: cost,
  modelUsage: { 'claude-opus-5-5': { inputTokens: 1, outputTokens: 2, cacheReadInputTokens: 3, cacheCreationInputTokens: 4, costUSD: cost } },
})

describe('readUsage with scheduled session logs (real temp roots)', () => {
  let tmp, outputRoot, projects
  const write = (rel, text) => {
    mkdirSync(join(outputRoot, rel, '..'), { recursive: true })
    writeFileSync(join(outputRoot, rel), typeof text === 'string' ? text : JSON.stringify(text))
  }
  const stamp = (sid, skill, letter) => write(`${RUN}/receipts/session-claude-${sid}.json`, { schema: 1, skill, runtime: 'claude', sessionId: sid, startedAt: `${T[letter].slice(0, -1)}.000Z`, endedAt: null })
  const sessionFile = (letter, sid, extra = {}) => write(`automation-review/logs/sessions/${logName(T[letter], letter)}`, sessionJson({ sessionId: sid, ...extra }))
  const read = () => readUsage({ outputRoot, claudeProjectsRoot: projects, codexSessionsRoot: join(tmp, 'codex'), cacheDir: join(tmp, 'cache'), readAt: READ_AT })

  beforeEach(() => {
    tmp = mkdtempSync(join(tmpdir(), 'hs-usage-sessionlogs-'))
    outputRoot = join(tmp, 'output')
    projects = join(tmp, 'projects')
    mkdirSync(outputRoot)
    stamp('sa', 'automation-review', 'A')
    stamp('sb', 'automation-review-hand', 'B')
    mkdirSync(join(projects, '-proj'), { recursive: true })
    writeFileSync(join(projects, '-proj', 'sb.jsonl'), `${costLine(3)}\n`)
    sessionFile('A', 'sa')
    sessionFile('B', 'sb')
    sessionFile('C', 'sc')
    sessionFile('D', 'sd', { cost: 0.75, isError: true })
    write('automation-review/logs/sessions/stray.json', '{}')
    write('automation-review/registry/schedule-log.jsonl', ['A', 'B', 'C', 'D']
      .map((letter) => JSON.stringify(scheduleLine({ session: letter, startedAt: T[letter], endedAt: END[letter] }))).join('\n'))
    write(`${RUN}/handoff/fix/${SLUG}/fix-session.json`, { caseId: 'afternoon:2026-11-19:j:s:TC1', startedAt: '2026-11-19T10:39:50Z' })
  })
  afterEach(() => { rmSync(tmp, { recursive: true, force: true }) })

  // SPEC D6: automation-review is an adopted skill, so every session of these stages is left to the task metrics:
  // the stamped A and B sessions are not read, and the scheduled C and D sessions create no usage row.
  it('no session-usage or run-cost row is written for any of the four automation-review sessions', async () => {
    const out = await read()
    expect(out.rows).toEqual([])
    expect(out.notes.adoptedSkipped).toBe(2)
    expect(JSON.stringify(out)).not.toContain(SECRET)
  })

  it('the scheduled session files are still joined and counted in the notes', async () => {
    const { notes } = await read()
    expect(notes.sessionLogs).toMatchObject({ files: 5, joined: 4, unmatched: [{ file: 'stray.json', reason: 'NAME' }] })
  })
})
