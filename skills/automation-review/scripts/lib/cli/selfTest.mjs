// `run.sh --self-test`: one fully materialized run (TEST_SPAWN_OUTPUT_MODE=materialize, the
// only non-AI seam) of the committed reporteditor profile over the committed fixtures, with a
// fake Jenkins and spec sources (selftest/fixtureIo.mjs), no Spectre and no network, in a fresh
// temp data root (data root, publish folder and home all inside it; the real data root and
// ~/Work are never touched). Then pure checks over what it wrote. The temp root is removed when
// every check passes and kept (named in the line) when one fails. Exit 0 all ok, 1 otherwise.
import { createHash } from 'node:crypto'
import { mkdtemp, readFile, realpath, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { isAbsolute, join, relative } from 'node:path'
import { validateRunSummary } from '../../../../../lib/qa-review/index.mjs'
import { readTaskMetrics } from '../../../../../lib/task-metrics/index.mjs'
import { secretValues } from '../judgment/scrub.mjs'
import { stageRecordsOf, traceFile } from '../runstate/measure.mjs'
import { readCases, readJsonOrNull } from '../runstate/runFiles.mjs'
import { listNames } from '../runstate/runFolder.mjs'
import { FIXTURE_NOW, FIXTURE_PARENT, FIXTURE_ROUND_ID, FIXTURE_VERSION, fakeGit, fakeJenkins } from '../selftest/fixtureIo.mjs'
import { runCommand } from './runCommand.mjs'

export const SELF_TEST_PROFILE = 'reporteditor'
export const SELF_TEST_CHECKS = Object.freeze(['handed-off', 'materialized', 'summary-valid', 'all-decided', 'report-sha', 'trace', 'stamps', 'canonical-report', 'handoff-queue', 'no-secrets', 'round', 'metrics'])
const TRACED = Object.freeze(['gather', 'extract', 'rules', 'judge', 'synth', 'render', 'handoff'])

const check = (name, ok, detail) => ({ name, ok: Boolean(ok), ...(ok ? {} : { detail }) })
const isInside = (root, path) => typeof path === 'string' && !isAbsolute(relative(root, path)) && !relative(root, path).startsWith('..')
const openClose = (list) => JSON.stringify(list ?? []) === '["open","close"]'

// SPEC D2: run.json carries the round of the fixture multijob (its platform version), the failing jobs were reviewed
// at their round builds, and the multijob itself is round metadata only: never a case.
const roundProblems = (f) => [
  ...(f.round ? [] : ['run.json has no round']),
  ...(f.round && f.round.roundId !== FIXTURE_ROUND_ID ? [`roundId ${f.round.roundId} (expected ${FIXTURE_ROUND_ID})`] : []),
  ...(f.round && f.round.platformVersion !== FIXTURE_VERSION ? [`platformVersion ${f.round.platformVersion} (expected ${FIXTURE_VERSION})`] : []),
  ...(f.round && !(f.round.reviewed?.length > 0) ? ['round.reviewed is empty'] : []),
  ...((f.caseJobs ?? []).includes(FIXTURE_PARENT) ? [`the multijob ${FIXTURE_PARENT} is a case`] : []),
]
// SPEC D4: metrics/ holds a valid failure_triage record per case and one review_run, every triage attempt a `rule`
// or `judge` one; the materialized judge has no transcript, so a judged record's cost is 'unavailable'.
const metricsProblems = (f) => {
  const all = f.metrics ?? []
  const triage = all.filter((r) => r.record?.task_type === 'failure_triage')
  return [
    ...all.flatMap((r) => r.errors.map((e) => `${r.path}: ${e}`)),
    ...(triage.length === f.caseCount && f.caseCount > 0 ? [] : [`${triage.length} triage records for ${f.caseCount} cases`]),
    ...(all.filter((r) => r.record?.task_type === 'review_run').length === 1 ? [] : ['expected exactly one review_run record']),
    ...triage.flatMap((r) => r.record.attempts.filter((a) => !['rule', 'judge', 'judge-repair'].includes(a.kind)).map((a) => `${r.record.task_id}: attempt kind ${a.kind}`)),
    ...triage.filter((r) => r.record.attempts.some((a) => a.kind !== 'rule') && r.record.llm_cost_source !== 'unavailable').map((r) => `${r.record.task_id}: judged record has cost source ${r.record.llm_cost_source}`),
  ]
}
const metricsCheck = (f) => check('metrics', metricsProblems(f).length === 0, metricsProblems(f).slice(0, 3).join('; '))

const roundCheck = (f) => check('round', roundProblems(f).length === 0, roundProblems(f).join('; '))

/** Pure: the checks over the collected facts, in SELF_TEST_CHECKS order. */
export const selfTestChecks = (f) => [
  check('handed-off', f.body.exitCode === 0 && f.body.state === 'handed-off', `exit ${f.body.exitCode}, state ${f.body.state}${f.body.error ? ` (${f.body.error}: ${f.body.message ?? ''})` : ''}`),
  check('materialized', f.body.materialized?.requests > 0 && f.body.materialized?.synth === 1, `materialized ${JSON.stringify(f.body.materialized ?? null)}`),
  check('summary-valid', f.summaryErrors.length === 0, f.summaryErrors.slice(0, 5).join('; ')),
  check('all-decided', f.undecided === 0, `${f.undecided} summary cases without decidedBy`),
  check('report-sha', f.reportSha !== null && f.reportSha === f.summarySha, 'report.html sha256 differs from review-summary.json rendered.sha256'),
  check('trace', TRACED.every((p) => openClose(f.phases[p])), `trace stage records: ${JSON.stringify(f.phases)}`),
  check('stamps', f.stamps.length > 0 && f.stamps.every((s) => s.startedAt && s.endedAt), `stamps: ${JSON.stringify(f.stamps)}`),
  check('canonical-report', f.body.publish?.action === 'canonical' && isInside(f.root, f.body.publish.path), `report ${JSON.stringify(f.body.publish ?? null)}`),
  check('handoff-queue', f.queue === true, 'handoff/QUEUE.md missing'),
  check('no-secrets', f.summarySecrets === 0, `${f.summarySecrets} case secret values appear in review-summary.json or a public handoff file`),
  roundCheck(f),
  metricsCheck(f),
]

const sha256 = (text) => createHash('sha256').update(text).digest('hex')
const readText = (path) => readFile(path, 'utf8').catch(() => null)

const lifecyclesByStage = (text) => stageRecordsOf(text ?? '').reduce((acc, r) => ({ ...acc, [r.stage]: [...(acc[r.stage] ?? []), r.lifecycle] }), {})

const readStamps = async (runDir) => {
  const names = (await listNames(join(runDir, 'receipts'))).filter((n) => n.endsWith('.json'))
  const stamps = await Promise.all(names.map((n) => readJsonOrNull(join(runDir, 'receipts', n))))
  return stamps.filter(Boolean).map((s) => ({ startedAt: s.startedAt ?? null, endedAt: s.endedAt ?? null }))
}

// Public handoff files: every packet JSON, QUEUE.md and every markdown except qa-test (which needs the password).
const publicHandoffTexts = async (runDir) => {
  const dir = join(runDir, 'handoff')
  const targets = (await listNames(dir)).filter((t) => !t.includes('.'))
  const nested = await Promise.all(targets.map(async (t) => (await listNames(join(dir, t)))
    .filter((n) => n.endsWith('.json') || (t !== 'qa-test' && n.endsWith('.md'))).map((n) => join(dir, t, n))))
  return Promise.all([join(dir, 'QUEUE.md'), ...nested.flat()].map(readText))
}

const secretHits = async (runDir, summaryText) => {
  const cases = await readCases(runDir).catch(() => [])
  const values = [...new Set(cases.flatMap(secretValues))].filter((v) => v.length >= 4)
  const texts = [summaryText, ...(await publicHandoffTexts(runDir))].filter((t) => typeof t === 'string')
  return values.filter((v) => texts.some((t) => t.includes(v))).length
}

const collectFacts = async (root, body) => {
  const runDir = body.runDir ?? join(root, 'missing')
  const [summaryText, html, trace, stamps] = await Promise.all([
    readText(join(runDir, 'review-summary.json')), readText(join(runDir, 'report.html')), readText(traceFile(runDir)), readStamps(runDir),
  ])
  const summary = summaryText ? JSON.parse(summaryText) : null
  return {
    body, root, stamps, phases: lifecyclesByStage(trace),
    summaryErrors: summary ? validateRunSummary(summary).errors : ['review-summary.json missing'],
    undecided: summary ? summary.cases.filter((c) => c.decidedBy === null).length : -1,
    reportSha: html === null ? null : sha256(html),
    summarySha: summary?.rendered?.sha256 ?? null,
    summarySecrets: summaryText ? await secretHits(runDir, summaryText) : 0,
    round: (await readJsonOrNull(join(runDir, 'run.json')))?.round ?? null,
    caseJobs: (await readCases(runDir).catch(() => [])).map((c) => c.job),
    queue: (await readText(join(runDir, 'handoff', 'QUEUE.md'))) !== null,
    metrics: readTaskMetrics(runDir),
    caseCount: (await readCases(runDir).catch(() => [])).length,
  }
}

const selfTestDeps = (root, env) => ({
  env: { ...env, QA_SKILLS_MAIN_ROOT: root, TEST_SPAWN_OUTPUT_MODE: 'materialize', CLAUDE_PROJECTS_DIR: join(root, 'projects'), CODEX_HOME: join(root, 'codex') },
  now: () => new Date(FIXTURE_NOW),
  home: root,
  makeJenkinsIo: () => fakeJenkins(),
  makeGitIo: () => fakeGit(),
  makeSpectreIo: () => null,
})

/** @returns {Promise<{ exitCode, command: 'self-test', ok, checks, dataRoot, kept }>} */
export const selfTestCommand = async (argv, deps = {}) => {
  if (argv.length > 0) return { exitCode: 1, error: 'USAGE', errors: [`unknown argument ${argv[0]}`], usage: 'run.sh --self-test' }
  const root = await realpath(await mkdtemp(join(tmpdir(), 'automation-review-selftest-')))
  const body = await runCommand(['--profile', SELF_TEST_PROFILE], selfTestDeps(root, deps.env ?? process.env))
    .catch((error) => ({ exitCode: 2, error: 'ENVIRONMENT', message: error.message }))
  const checks = selfTestChecks(await collectFacts(root, body))
  const ok = checks.every((c) => c.ok)
  if (ok) await rm(root, { recursive: true, force: true })
  return { exitCode: ok ? 0 : 1, command: 'self-test', ok, checks, dataRoot: root, kept: !ok }
}
