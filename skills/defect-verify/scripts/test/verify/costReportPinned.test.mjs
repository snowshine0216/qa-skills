// Pins cost_report.json for a fixture run end to end: real session-log files in a temp
// folder, the real session reader, the rollup and the report writer. The golden file was
// written by the code before the usage modules moved to lib/run-trace/usage/; any change
// in the report is a behavior change.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { writeCostReport } from '../../lib/verify/costReport.mjs'
import { loadSessionUsage } from '../../lib/cost/sessionLogs.mjs'

const GOLDEN = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'costReportPinned.json')
const RUN = join('output', 'defect-verify', 'BCVE-1', '20261121T1000Z-claude')
const T = (hhmmss) => `2026-11-21T${hhmmss}.000Z`
const rec = (stage, lifecycle, hhmmss) => ({ kind: 'stage', stage, lifecycle, ts: T(hhmmss) })

const assistant = (hhmmss, mid, output, model = 'claude-opus-5-5') => JSON.stringify({
  type: 'assistant', timestamp: T(hhmmss), requestId: `req_${mid}`,
  message: { id: `msg_${mid}`, model, usage: { input_tokens: 3, output_tokens: output, cache_read_input_tokens: 1000, cache_creation_input_tokens: 50 } },
})
const user = (text) => JSON.stringify({ type: 'user', message: { role: 'user', content: text } })

const TRACE = [
  rec('read-ticket', 'open', '10:00:00'), rec('read-ticket', 'close', '10:01:00'),
  rec('approve-cases', 'open', '10:01:00'), rec('approve-cases', 'close', '10:04:00'),
  rec('browser-confirm', 'open', '10:04:00'), rec('browser-confirm', 'close', '10:08:00'),
  rec('verdict', 'open', '10:08:30'), rec('verdict', 'fail', '10:09:00'),
]

const MAIN_LOG = [
  user('hi'),
  assistant('09:00:00', 'm0', 999), assistant('10:00:30', 'm1', 11), assistant('10:00:30', 'm1', 11),
  assistant('10:02:00', 'm2', 22, 'claude-sonnet-5-5'), assistant('10:05:00', 'm3', 33),
  assistant('10:08:10', 'm4', 44), assistant('10:08:40', 'm5', 55, 'mystery-model'), assistant('10:20:00', 'm6', 777),
]

let tmp
let runDir
let projects
beforeEach(() => {
  tmp = realpathSync(mkdtempSync(join(tmpdir(), 'dv-costpin-')))
  runDir = join(tmp, 'main', RUN)
  projects = join(tmp, 'projects')
  mkdirSync(join(runDir, 'receipts'), { recursive: true })
})
afterEach(() => rmSync(tmp, { recursive: true, force: true }))

const writeLines = (path, lines) => {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, lines.join('\n') + '\n')
}

const writeSession = (subagentFirstMessage) => {
  writeFileSync(join(runDir, 'receipts', 'session-claude-sess-1.json'), JSON.stringify({
    schema: 1, skill: 'defect-verify', runtime: 'claude', sessionId: 'sess-1', startedAt: T('09:59:00'), endedAt: T('10:10:00'),
  }))
  writeLines(join(projects, '-repo', 'sess-1.jsonl'), MAIN_LOG)
  writeLines(join(projects, '-repo', 'sess-1', 'subagents', 'agent-bc.jsonl'), [
    user(subagentFirstMessage(runDir)), assistant('10:05:30', 's1', 66, 'claude-haiku-4-5'), assistant('10:06:30', 's2', 77, 'claude-haiku-4-5'),
  ])
}

const reportFor = async (subagentFirstMessage) => {
  writeSession(subagentFirstMessage)
  const written = {}
  await writeCostReport(runDir, {
    readTrace: () => TRACE,
    loadSession: (dir) => loadSessionUsage({ runDir: dir, env: { CLAUDE_PROJECTS_DIR: projects } }),
    now: () => new Date(T('10:30:00')),
    writeFile: (path, text) => { written[path] = text },
  })
  return JSON.parse(written[join(runDir, 'cost_report.json')])
}

describe('cost_report.json for a fixture run', () => {
  it('matches the golden report for an owned browser-confirm subagent and a free one', async () => {
    const owned = await reportFor((dir) => `RUN_DIR=${dir}`)
    rmSync(projects, { recursive: true, force: true })
    const free = await reportFor(() => 'no run folder named here')
    expect({ owned, free }).toEqual(JSON.parse(readFileSync(GOLDEN, 'utf8')))
  })
})
