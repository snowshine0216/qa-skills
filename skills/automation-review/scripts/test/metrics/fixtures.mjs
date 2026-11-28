// A synthetic run folder for the metrics tests: one rule case, two judged cases (one cluster, one repaired), one hand-checked.
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { resolved, slug } from '../../../../../lib/qa-review/index.mjs'

export const RUN_ID = 'grid:2026-11-26'
export const ROUND = 'grid@11.6.1200.0167'
const caseId = (tc) => `${RUN_ID}:wdio-jenkins:Job:${tc}`
const decision = (cls, by) => ({ class: cls, decidedBy: by, llm: by.startsWith('llm') ? { class: cls } : null })

const kase = (tc, cls, by) => ({
  apiVersion: 'qa-review/v1', kind: 'Case', caseId: caseId(tc), caseKey: `wdio-jenkins:Job:${tc}`, tcId: tc, job: 'Job', source: 'Grid', view: 'Grid', pipeline: 'grid',
  build: { number: 7 }, server: { libraryVersion: resolved('11.6.1200.0167', 'console:L1') }, decision: decision(cls, by),
})

/** A --no-judge case: rendered NOT ASSESSED "pending judgment", its decision null. */
export const undecided = (tc) => ({ ...kase(tc, 'NOT ASSESSED', 'none'), decision: null })

export const CASES = Object.freeze([kase('TC1', 'ENV', 'rule:R-ENV'), kase('TC2', 'SCRIPT', 'llm:clu:1'), kase('TC3', 'POSSIBLE PROD', 'llm:clu:1')])

const write = (path, value) => {
  mkdirSync(join(path, '..'), { recursive: true })
  writeFileSync(path, typeof value === 'string' ? value : `${JSON.stringify(value)}\n`)
}

const OUT = 'judgment/out/clu_1.json'

/** → { root, runDir }; pass { withHand, withTranscript } to add the later stages. */
export const makeRun = ({ withHand = false, cases = CASES } = {}) => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'ar-metrics-')))
  const runDir = join(root, 'output', 'automation-review', 'grid', '2026-11-26')
  const phases = [
    { name: 'gather', startedAt: '2026-11-26T04:00:00Z', endedAt: '2026-11-26T04:01:00Z' }, { name: 'rules', startedAt: '2026-11-26T04:01:00Z', endedAt: '2026-11-26T04:01:01Z' },
    { name: 'judge', startedAt: '2026-11-26T04:01:01Z', endedAt: '2026-11-26T04:05:00Z' }, { name: 'handoff', startedAt: '2026-11-26T04:06:00Z', endedAt: '2026-11-26T04:06:01Z' },
  ]
  const hand = withHand ? { startedAt: '2026-11-26T05:00:00Z', endedAt: '2026-11-26T05:30:00Z', results: [{ caseId: caseId('TC3'), slug: slug(caseId('TC3')), verdict: 'FAIL PRODUCT', when: '2026-11-26' }] } : undefined
  write(join(runDir, 'run.json'), { apiVersion: 'automation-review/v1', runId: RUN_ID, profile: 'grid', state: withHand ? 're-rendered' : 'handed-off', phases, round: { roundId: ROUND, platformVersion: '11.6.1200.0167', parents: [{ project: 'Multi', build: 252 }], reviewed: [{ job: 'Job', build: 7 }], pending: [] }, ...(hand ? { hand } : {}) })
  cases.forEach((c) => write(join(runDir, 'cases', `${slug(c.caseId)}.json`), c))
  write(join(runDir, 'judgment', 'manifest.json'), { stage: 'judge', requests: [{ cluster: 'clu', output: OUT, dispatch: { args: { output_file: join(runDir, OUT) } } }] })
  write(join(runDir, OUT), { cluster: 'clu', results: [{ caseId: caseId('TC2') }, { caseId: caseId('TC3') }] })
  write(join(runDir, 'receipts', 'session-claude-s1.json'), { schema: 1, skill: 'automation-review', runtime: 'claude', sessionId: 's1', startedAt: '2026-11-26T04:00:00Z', endedAt: '2026-11-26T04:06:01Z' })
  if (withHand) write(join(runDir, 'hand', `${slug(caseId('TC3'))}.json`), { verdict: 'FAIL PRODUCT' })
  return { root, runDir, caseId }
}

/** A Claude transcript folder: the main session and one judge subagent that names OUT. */
export const writeTranscripts = (root, runDir) => {
  const projects = join(root, 'projects')
  const ev = (id, ts, model, usage) => JSON.stringify({ type: 'assistant', timestamp: ts, requestId: `r-${id}`, message: { id, model, usage } })
  const user = (text, ts) => JSON.stringify({ type: 'user', timestamp: ts, message: { role: 'user', content: text } })
  write(join(projects, '-repo', 's1.jsonl'), `${[user('/automation-review run', '2026-11-26T04:00:00.000Z'), ev('m1', '2026-11-26T04:00:05.000Z', 'claude-opus-5-5', { input_tokens: 1_000_000, output_tokens: 0 })].join('\n')}\n`)
  write(join(projects, '-repo', 's1', 'subagents', 'agent-j.jsonl'), `${[user(`Output: ${join(runDir, OUT)}`, '2026-11-26T04:02:00.000Z'), ev('j1', '2026-11-26T04:04:00.000Z', 'claude-sonnet-5-5', { input_tokens: 1_000_000, output_tokens: 0 })].join('\n')}\n`)
  write(join(projects, '-repo', 's1', 'subagents', 'agent-j.meta.json'), { agentType: 'automation-review-judge' })
  return projects
}

const codexTokens = (input, cached, output) => ({
  input_tokens: input, cached_input_tokens: cached, cache_write_input_tokens: 0,
  output_tokens: output, reasoning_output_tokens: 0, total_tokens: input + output,
})

const codexRecord = (timestamp, type, payload) => ({ timestamp, type, payload })
const codexCount = (timestamp, usage) => codexRecord(timestamp, 'event_msg', { type: 'token_count', info: { total_token_usage: usage, last_token_usage: usage } })
const codexTask = (timestamp, type, values) => codexRecord(timestamp, 'event_msg', { type, ...values })
const codexFile = (dir, id) => join(dir, `rollout-2026-11-26T04-00-00-${id}.jsonl`)

/** Native Codex parent + judge child, and a Codex stamp replacing the Claude fixture stamp. */
export const writeCodexTranscripts = (root, runDir, { childModel = 'gpt-5.6-sol', foreignRunDir = null, orphan = false, sessionId = 'codex-parent' } = {}) => {
  const dir = join(root, 'codex', 'sessions', '2026', '11', '26')
  const records = (values) => `${values.map(JSON.stringify).join('\n')}\n`
  write(codexFile(dir, sessionId), records([
    codexRecord('2026-11-26T04:00:00Z', 'session_meta', { id: sessionId, session_id: sessionId }),
    codexRecord('2026-11-26T04:00:01Z', 'turn_context', { model: 'gpt-5.6-sol', effort: 'high' }),
    codexTask('2026-11-26T04:00:02Z', 'task_started', { started_at: '2026-11-26T04:00:02Z' }),
    codexCount('2026-11-26T04:00:30Z', codexTokens(1_000, 200, 100)),
    codexTask('2026-11-26T04:06:00Z', 'task_complete', { completed_at: '2026-11-26T04:06:00Z', duration_ms: 358_000 }),
  ]))
  const childId = `${sessionId}-judge`
  write(codexFile(dir, childId), records([
    codexRecord('2026-11-26T04:01:30Z', 'session_meta', { id: childId, session_id: childId, parent_thread_id: sessionId, agent_role: 'automation-review-judge', source: { subagent: { thread_spawn: { parent_thread_id: sessionId } } } }),
    codexRecord('2026-11-26T04:01:31Z', 'response_item', { type: 'message', role: 'developer', content: [{ type: 'input_text', text: `Message Type: NEW_TASK\nTask name: /root/judge\nPayload:\nWrite ${join(runDir, OUT)}` }] }),
    codexRecord('2026-11-26T04:01:32Z', 'turn_context', { model: childModel, effort: 'xhigh' }),
    codexTask('2026-11-26T04:01:33Z', 'task_started', { started_at: '2026-11-26T04:01:33Z' }),
    codexRecord('2026-11-26T04:01:34Z', 'response_item', { type: 'custom_tool_call', input: JSON.stringify({ path: join(runDir, 'judgment', 'manifest.json') }) }),
    codexRecord('2026-11-26T04:01:35Z', 'response_item', { type: 'custom_tool_call', input: JSON.stringify({ path: join(runDir, OUT) }) }),
    codexCount('2026-11-26T04:04:00Z', codexTokens(500, 100, 50)),
    codexTask('2026-11-26T04:04:10Z', 'task_complete', { completed_at: '2026-11-26T04:04:10Z', duration_ms: 157_000 }),
  ]))
  if (foreignRunDir) write(codexFile(dir, `${sessionId}-foreign`), records([
    codexRecord('2026-11-26T04:01:40Z', 'session_meta', { id: `${sessionId}-foreign`, session_id: `${sessionId}-foreign`, parent_thread_id: sessionId, agent_role: 'automation-review-judge' }),
    codexRecord('2026-11-26T04:01:41Z', 'response_item', { type: 'message', role: 'developer', content: [{ type: 'input_text', text: `Message Type: NEW_TASK\nTask name: /root/foreign\nPayload:\nWrite ${join(foreignRunDir, OUT)}` }] }),
    codexRecord('2026-11-26T04:01:42Z', 'turn_context', { model: 'gpt-5.6-sol', effort: 'high' }),
    codexTask('2026-11-26T04:01:43Z', 'task_started', { started_at: '2026-11-26T04:01:43Z' }),
    codexRecord('2026-11-26T04:01:44Z', 'response_item', { type: 'custom_tool_call', input: JSON.stringify({ path: join(foreignRunDir, 'judgment', 'manifest.json') }) }),
    codexRecord('2026-11-26T04:01:45Z', 'response_item', { type: 'custom_tool_call', input: JSON.stringify({ path: join(foreignRunDir, OUT) }) }),
    codexCount('2026-11-26T04:03:00Z', codexTokens(900, 100, 90)),
    codexTask('2026-11-26T04:03:10Z', 'task_complete', { completed_at: '2026-11-26T04:03:10Z', duration_ms: 87_000 }),
  ]))
  if (orphan) write(codexFile(dir, `${sessionId}-orphan`), records([
    codexRecord('2026-11-26T04:02:00Z', 'session_meta', { id: `${sessionId}-orphan`, session_id: `${sessionId}-orphan`, parent_thread_id: sessionId, agent_role: 'automation-review-judge' }),
    codexRecord('2026-11-26T04:02:00.500Z', 'response_item', { type: 'message', role: 'developer', content: [{ type: 'input_text', text: 'Message Type: NEW_TASK\nTask name: /root/orphan\nPayload:\nReview a case' }] }),
    codexRecord('2026-11-26T04:02:01Z', 'turn_context', { model: 'gpt-5.6-sol', effort: 'high' }),
    codexTask('2026-11-26T04:02:02Z', 'task_started', { started_at: '2026-11-26T04:02:02Z' }),
    codexCount('2026-11-26T04:03:00Z', codexTokens(200, 50, 20)),
    codexTask('2026-11-26T04:03:10Z', 'task_complete', { completed_at: '2026-11-26T04:03:10Z', duration_ms: 68_000 }),
  ]))
  write(join(runDir, 'receipts', 'session-claude-s1.json'), { schema: 1, skill: 'automation-review', runtime: 'codex', sessionId, startedAt: '2026-11-26T04:00:00Z', endedAt: '2026-11-26T04:06:01Z' })
  return join(root, 'codex')
}

export const writeCodexFileTranscript = (root, runDir, codexHome) => {
  const dir = join(codexHome, 'sessions', '2026', '11', '26')
  const id = 'codex-file'
  write(codexFile(dir, id), `${[
    codexRecord('2026-11-26T06:00:00Z', 'session_meta', { id, session_id: id }),
    codexRecord('2026-11-26T06:00:01Z', 'turn_context', { model: 'gpt-5.6-sol', effort: 'high' }),
    codexTask('2026-11-26T06:00:02Z', 'task_started', { started_at: '2026-11-26T06:00:02Z' }),
    codexCount('2026-11-26T06:01:00Z', codexTokens(300, 50, 30)),
    codexTask('2026-11-26T06:01:10Z', 'task_complete', { completed_at: '2026-11-26T06:01:10Z', duration_ms: 68_000 }),
  ].map(JSON.stringify).join('\n')}\n`)
  write(join(runDir, 'receipts', 'session-codex-file.json'), { schema: 1, skill: 'automation-review-file', runtime: 'codex', sessionId: id, startedAt: '2026-11-26T06:00:00Z', endedAt: '2026-11-26T06:01:10Z' })
}
