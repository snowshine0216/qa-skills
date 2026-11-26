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
