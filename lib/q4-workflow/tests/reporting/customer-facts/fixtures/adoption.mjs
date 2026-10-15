import { spawnSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { NODE_TIMEOUT_MS } from '../../../../../../test-support/childTimeouts.mjs'
import { analyticChain, declareSeries, asOf } from './analytic-chain.mjs'
import { authoredDocuments } from './report-chain.mjs'
import { dispatch } from './processes.mjs'

export async function prepareOriginal(f, kind = 'weekly') {
  const analytic = await analyticChain(f), inventory = await declareSeries(f, analytic)
  return prepareSeries(f, analytic, inventory, kind)
}
export async function prepareSeries(f, analytic, inventory, kind = 'weekly') {
  const skill = kind === 'weekly' ? 'weekly-alignment' : 'monthly-scorecard'
  const request = { apiVersion: 'q4-workflow/v1', permitted: true,
    id: kind === 'weekly' ? 'weekly-known-fact-probe' : 'monthly-known-fact-probe', expectedRevision: null,
    sourceKey: kind === 'weekly' ? 'known-fact-probe:start' : 'known-fact-probe:monthly:start',
    actor: 'fixture-steward', preparedAt: '2026-10-16T16:05:00+08:00', asOf,
    [kind === 'weekly' ? 'weekStart' : 'monthStart']: kind === 'weekly' ? '2026-10-12T00:00:00+08:00' : '2026-10-01T00:00:00+08:00',
    inventoryRef: inventory.inventoryRef, sourceRefs: [analytic.producerRef] }
  const prepared = dispatch(f, skill, ['start'], request)
  return { analytic, inventory, request, prepared, original: await authoredDocuments(f, prepared, analytic, kind), skill }
}
export function adoptionRequest(prepared, authored) {
  return { apiVersion: 'q4-workflow/v1', permitted: true, id: prepared.id, expectedRevision: prepared.revisionId,
    sourceKey: 'known-fact-probe:adopt', actor: 'fixture-author', adoptedAt: '2026-10-16T16:07:00+08:00', authored }
}
export function adoptPublic(f, skill, request) {
  return invokePublic(f, skill, ['resume'], request)
}
export function invokePublic(f, skill, operation, request) {
  const input = join(f.outside, 'input.json'); writeFileSync(input, JSON.stringify(request))
  const argv = [join(f.installed, 'bin/qa-skills'), 'run', skill, ...operation, '--input', input,
    '--fixture-root', join(f.state, 'records')]
  const env = { ...process.env, CI: '1', QA_SKILLS_QUIET: '1', QA_SKILLS_TELEMETRY: 'off' }
  delete env.NODE_PATH; delete env.QA_SKILLS_HOME
  const child = spawnSync('bash', argv, { cwd: f.outside, env, encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
  const result = JSON.parse(child.stdout.trim().split('\n').at(-1) || '{}')
  const receipt = { argv: ['bash', ...argv], cwd: f.outside, exit: child.status, input: request,
    stdout: child.stdout, stderr: child.stderr, error: child.error?.message ?? null, result }
  f.record(receipt)
  return { ...result, commandReceipt: receipt }
}
export async function readPublicApi(f, id) {
  const { createEvidenceStore } = await f.module('lib/q4-workflow/evidence/store.mjs')
  const { createEvidenceReader } = await f.module('lib/q4-workflow/review/integrity.mjs')
  const { readWeeklyAlignment } = await f.module('lib/q4-workflow/reporting/weekly/workflow.mjs')
  return readWeeklyAlignment({ id }, { store: createEvidenceStore({ fixtureRoot: join(f.state, 'records') }),
    evidenceReader: createEvidenceReader({ root: join(f.state, 'records') }) })
}
