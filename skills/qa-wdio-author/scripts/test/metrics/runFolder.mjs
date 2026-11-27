// Real temp run folders for the wdio_author_run I/O tests: a run folder under <base>/output/qa-wdio-author/,
// session stamps in the shape lib/run-receipt/stamp.mjs writes, Claude Code transcripts in a temp projects
// dir (the layout lib/run-trace/usage/sessionFiles.mjs locates), and qa-human-effort/v1 lines.
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { FEATURE, RUN_ID, T, runB, taskB, traceB } from './fixtures.mjs'

export const S1 = '11111111-2222-3333-4444-555555555555'
export const S2 = '66666666-7777-8888-9999-000000000000'
export const PLANNER_TEXT = 'Write `/runs/x/ledger/automation_contract.draft.json` matching contract schema v2.'
export const IMPLEMENTER_TEXT = 'Write `work/author_coverage_receipt.json` at `/runs/x/work/author_coverage_receipt.json`.'

let seq = 0
export const assistantAt = (ts, input, model = 'claude-opus-5-5') => {
  seq += 1
  return JSON.stringify({
    type: 'assistant', timestamp: ts, requestId: `r${seq}`,
    message: { id: `m${seq}`, model, usage: { input_tokens: input, output_tokens: 10, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } },
  })
}
export const userAt = (ts, text) => JSON.stringify({ type: 'user', timestamp: ts, message: { role: 'user', content: text } })
export const lines = (...items) => `${items.join('\n')}\n`

/** Writes one session's main transcript and optional subagent transcripts ([{ id, agentType, text }]). */
export const writeSession = (projects, sessionId, { main, subagents = [] }) => {
  const proj = join(projects, 'proj')
  mkdirSync(join(proj, sessionId, 'subagents'), { recursive: true })
  writeFileSync(join(proj, `${sessionId}.jsonl`), main)
  subagents.forEach(({ id, agentType, text }) => {
    writeFileSync(join(proj, sessionId, 'subagents', `agent-${id}.jsonl`), text)
    writeFileSync(join(proj, sessionId, 'subagents', `agent-${id}.meta.json`), JSON.stringify({ agentType }))
  })
}

export const writeStamp = (runDir, { sessionId, startedAt, endedAt, skill = 'qa-wdio-author', runtime = 'claude' }) => {
  mkdirSync(join(runDir, 'receipts'), { recursive: true })
  const name = skill === 'qa-wdio-author' ? `session-${runtime}-${sessionId}.json` : `session-${runtime}-${sessionId}-${skill}.json`
  writeFileSync(join(runDir, 'receipts', name), JSON.stringify({ schema: 1, skill, runtime, sessionId, startedAt, endedAt }))
}

export const effortLine = ({ activity, minutes, skill = 'qa-wdio-author', at = T('13:00:01') }) => JSON.stringify({
  schema: 'qa-human-effort/v1', at, skill, activity, minutes, round: `${FEATURE}@author-${RUN_ID}`, note: null,
})

const writeJson = (path, value) => writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`)

/** Run B on disk: halted at plan in session 1, resumed with --approve-plan, halted at ci_job in session 2. */
export const haltedResumedRun = () => {
  const base = mkdtempSync(join(tmpdir(), 'wdio-author-metrics-'))
  const projects = join(base, 'projects')
  const runDir = join(base, 'output', 'qa-wdio-author', FEATURE, 'runs', RUN_ID)
  mkdirSync(join(runDir, 'metrics'), { recursive: true })
  writeFileSync(join(runDir, 'trace.jsonl'), lines(...traceB.map((r) => JSON.stringify(r))))
  writeJson(join(runDir, 'task.json'), taskB)
  writeJson(join(runDir, 'run.json'), runB)
  writeStamp(runDir, { sessionId: S1, startedAt: T('09:00:00'), endedAt: T('09:20:00') })
  writeStamp(runDir, { sessionId: S2, startedAt: T('13:00:00'), endedAt: T('14:00:00') })
  writeStamp(runDir, { sessionId: S2, startedAt: T('13:00:00'), endedAt: T('14:00:00'), skill: 'qa-test-run' })
  writeSession(projects, S1, {
    main: lines(userAt(T('09:00:30'), 'author BCIN-7001'), assistantAt(T('09:01:00'), 2000)),
    subagents: [{ id: 'p1', agentType: 'qa-wdio-planner', text: lines(userAt(T('09:01:30'), PLANNER_TEXT), assistantAt(T('09:02:00'), 5000)) }],
  })
  writeSession(projects, S2, {
    main: lines(userAt(T('13:00:20'), 'resume'), assistantAt(T('13:00:30'), 1000)),
    subagents: [{ id: 'i1', agentType: 'implementer', text: lines(userAt(T('13:04:00'), IMPLEMENTER_TEXT), assistantAt(T('13:05:00'), 6000)) }],
  })
  writeFileSync(join(runDir, 'metrics', 'human-effort.jsonl'), lines(
    effortLine({ activity: 'plan-unconfirmed', minutes: 7 }),
    effortLine({ activity: 'start-approval', minutes: 9, skill: 'qa-test-run' }),
  ))
  const env = { PATH: process.env.PATH, HOME: base, CLAUDE_PROJECTS_DIR: projects, QA_SKILLS_MAIN_ROOT: base }
  return { base, projects, runDir, env }
}
