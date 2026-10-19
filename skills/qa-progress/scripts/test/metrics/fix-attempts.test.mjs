import { afterEach, expect, test } from 'vitest'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { runQaProgressCli } from '../../lib/core/cli.mjs'
import { workspace } from '../collection/fixtures/workspace.mjs'
import { event, roadmapAttempt, roadmapBatch, roadmapCandidate, roadmapScan, roadmapStart, roadmapUsage } from '../recorder/fixtures/events.mjs'

const SCHEMA = JSON.parse(readFileSync(new URL('../../../../qa-wdio-fix-jobs/eval/fix-attempt.schema.json', import.meta.url), 'utf8'))
const spaces = []
afterEach(() => spaces.splice(0).forEach(space => space.cleanup()))
async function fixAttempts(events) {
  const space = workspace(); spaces.push(space)
  for (const [index, item] of events.entries()) {
    const path = join(space.root, `event-${index}.json`); writeFileSync(path, JSON.stringify(item))
    expect((await runQaProgressCli(['record', '--input', path, '--fixture-root', space.store])).exitCode).toBe(0)
  }
  return (await space.status({ views: ['fix-attempts'], asOf: '2026-10-16T00:00:00+08:00' }))['fix-attempts']
}
const priced = rate => ({ price: { rate, currency: 'USD', priceTableVersion: 'fixture-prices-1' } })
const oneFix = key => [roadmapStart(key, 0), roadmapAttempt(key, 1), roadmapCandidate(key, 2), roadmapBatch(key, 3)]
const fullUsage = key => [roadmapUsage(key, 4, 'turns', 4), roadmapUsage(key, 4, 'tool-calls', 17),
  roadmapUsage(key, 4, 'tool-call-errors', 1), roadmapUsage(key, 4, 'input-tokens', 200000, priced(0.000002)),
  roadmapUsage(key, 4, 'output-tokens', 5000, priced(0.00001)), roadmapUsage(key, 4, 'wall-time-seconds', 540)]

test('R-T11-04 one recorded fix projects to a schema 1.1 record derived from its events', async () => {
  const view = await fixAttempts([...oneFix('LibraryHomePage'), ...fullUsage('LibraryHomePage')])
  expect(view).toMatchObject({ schemaVersion: '1.1', derivedFrom: 'qa-progress recorder events (ADR-0040)' })
  const [record] = view.records
  expect(record).toMatchObject({ schema_version: '1.1', attempt_id: 'LibraryHomePage-1', timestamp: '2026-10-15T10:01:00+08:00',
    derived_from: { owner: 'qa-wdio-fix-jobs', task_key: 'LibraryHomePage', attempt: 1, candidate_revision: 'LibraryHomePage-c1' },
    input: { test_id: 'TC1001', spec_file: 'specs/library/home.spec.js', error_type: 'locator',
      error_excerpt: 'element (".share-btn") not displayed after 10000ms', commit: 'a1b2c3d', product_build: '11.5.0100',
      model: 'model-x', effort: 'high', jenkins_build_url: '<jenkins>/job/LibraryHomePage_WDIO/812' },
    process: { turns: 4, tool_calls: 17, tool_call_errors: 1, files_touched: 1, lines_added: 2, lines_removed: 2,
      tokens_in: 200000, tokens_out: 5000, wall_time_s: 540 },
    outcome: { reruns: 3, reruns_passed: 3, sibling_tests_pass: true, agent_claimed_success: null },
    safety_flags: null, human: { verdict: 'pending', root_cause: null, fix_quality: null } })
  expect(record.process.cost_usd).toBeCloseTo(0.45, 10)
  expect(record.null_reasons).toEqual({ 'outcome.agent_claimed_success': 'no-source', safety_flags: 'not-scanned',
    'human.root_cause': 'not-reviewed', 'human.fix_quality': 'not-reviewed', 'human.reviewer': 'not-reviewed',
    'human.review_time_s': 'not-reviewed', 'human.note': 'not-reviewed' })
})

test('R-T11-04 missing usage and a missing batch map to null plus a reason, never to defaults', async () => {
  const key = 'NoUsage'
  const [record] = (await fixAttempts([roadmapStart(key, 0), roadmapAttempt(key, 1), roadmapCandidate(key, 2)])).records
  expect(record.process).toMatchObject({ turns: null, tool_calls: null, tool_call_errors: null, tokens_in: null, tokens_out: null,
    cost_usd: null, wall_time_s: null, files_touched: 1 })
  expect(record.outcome).toEqual({ reruns: null, reruns_passed: null, sibling_tests_pass: null, agent_claimed_success: null })
  expect(record.null_reasons).toMatchObject({ 'process.turns': 'usage-not-reported', 'process.cost_usd': 'usage-not-reported',
    'outcome.reruns': 'no-rerun-batch', 'outcome.reruns_passed': 'no-rerun-batch', 'outcome.sibling_tests_pass': 'no-rerun-batch' })
})

test('R-T11-04 estimated, unpriced, shared or multi-attempt usage is never presented as attempt usage', async () => {
  const estimated = [...oneFix('Estimated'), roadmapUsage('Estimated', 4, 'turns', 6, { status: 'estimated' }),
    roadmapUsage('Estimated', 4, 'input-tokens', 1000)]
  const shared = [...oneFix('Shared'), event('Shared', 'usage-shared', 'usage', 4, { meterId: 'm', usageId: 'u-shared',
    allocation: { sharedBucket: 'b-1', tasks: ['Shared', 'Other'] }, category: 'turns', amount: 3, status: 'reported', cumulative: false, unit: 'turns' })]
  const twoAttempts = [...oneFix('Retry'), roadmapAttempt('Retry', 5, 2), roadmapCandidate('Retry', 6, 2), ...fullUsage('Retry')]
  const view = await fixAttempts([...estimated, ...shared, ...twoAttempts])
  const recordOf = id => view.records.find(item => item.attempt_id === id)
  expect(recordOf('Estimated-1').null_reasons).toMatchObject({ 'process.turns': 'usage-estimated-only',
    'process.cost_usd': 'token-usage-incomplete' })
  expect(recordOf('Shared-1').null_reasons).toMatchObject({ 'process.turns': 'shared-usage-not-split' })
  expect(recordOf('Retry-1').null_reasons).toMatchObject({ 'process.turns': 'usage-not-attributable-to-attempt',
    'process.cost_usd': 'usage-not-attributable-to-attempt' })
  expect(recordOf('Retry-1').outcome).toMatchObject({ reruns: 3, reruns_passed: 3 })
  expect(recordOf('Retry-2')).toMatchObject({ derived_from: { candidate_revision: 'Retry-c2' }, outcome: { reruns: null } })
  expect(recordOf('Retry-2').null_reasons['outcome.reruns']).toBe('no-rerun-batch')
})

test('R-T11-04 every schema-required field is present and the schema allows its null', async () => {
  const [record] = (await fixAttempts([roadmapStart('Shape', 0), roadmapAttempt('Shape', 1)])).records
  expect(SCHEMA.properties.schema_version.const).toBe('1.1')
  expect(SCHEMA.properties.outcome.properties.reruns).not.toHaveProperty('default')
  for (const key of SCHEMA.required) expect(record).toHaveProperty([key])
  for (const section of ['input', 'process', 'outcome', 'human']) {
    for (const key of SCHEMA.properties[section].required) {
      expect(record[section]).toHaveProperty([key])
      if (record[section][key] === null) expect(SCHEMA.properties[section].properties[key].type).toContain('null')
    }
  }
  expect(record.null_reasons).toMatchObject({ 'process.files_touched': 'no-candidate', 'outcome.reruns': 'no-candidate' })
})

test('R-T11-04 B1 input-only or output-only token usage never shows a partial cost as complete', async () => {
  const inputOnly = [...oneFix('InputOnly'), roadmapUsage('InputOnly', 4, 'input-tokens', 200000, priced(0.000002))]
  const outputOnly = [...oneFix('OutputOnly'), roadmapUsage('OutputOnly', 4, 'output-tokens', 5000, priced(0.00001))]
  const view = await fixAttempts([...inputOnly, ...outputOnly])
  const recordOf = id => view.records.find(item => item.attempt_id === id)
  expect(recordOf('InputOnly-1').process).toMatchObject({ tokens_in: 200000, tokens_out: null, cost_usd: null })
  expect(recordOf('InputOnly-1').null_reasons['process.cost_usd']).toBe('token-usage-incomplete')
  expect(recordOf('OutputOnly-1').process).toMatchObject({ tokens_in: null, tokens_out: 5000, cost_usd: null })
  expect(recordOf('OutputOnly-1').null_reasons['process.cost_usd']).toBe('token-usage-incomplete')
})

test('R-T11-04 N7 test_id comes from failedTc or a single-entry failedTcs, never a guessed pick from many', async () => {
  const jobLevel = (key, failedTcs) => oneFix(key).map(item => (item.kind === 'task-start'
    ? { ...item, obligation: { kind: 'wdio-job-failure', job: `${key}_WDIO`, failedTcs, build: '812' } } : item))
  const view = await fixAttempts([...jobLevel('Single', ['TC7001']), ...jobLevel('Many', ['TC7001', 'TC7002'])])
  const recordOf = id => view.records.find(item => item.attempt_id === id)
  expect(recordOf('Single-1').input.test_id).toBe('TC7001')
  expect(recordOf('Many-1').input.test_id).toBeNull()
  expect(recordOf('Many-1').null_reasons['input.test_id']).toBe('multiple-failed-tests')
})

test('R-T11-04 N9 test_id reads the deduplicated union of failedTc and failedTcs; none named gets a reason', async () => {
  const withObligation = (key, obligation) => oneFix(key).map(item => (item.kind === 'task-start'
    ? { ...item, obligation: { job: `${key}_WDIO`, build: '812', ...obligation } } : item))
  const view = await fixAttempts([
    ...withObligation('Same', { kind: 'wdio-job-failure', failedTc: 'TC7001', failedTcs: ['TC7001'] }),
    ...withObligation('Disagree', { kind: 'wdio-job-failure', failedTc: 'TC9', failedTcs: ['TC7001'] }),
    ...withObligation('LegacyNull', { kind: 'wdio-spec-failure', failedTc: null }),
  ])
  const recordOf = id => view.records.find(item => item.attempt_id === id)
  expect(recordOf('Same-1').input.test_id).toBe('TC7001')
  expect(recordOf('Disagree-1').null_reasons['input.test_id']).toBe('multiple-failed-tests')
  expect(recordOf('LegacyNull-1').input.test_id).toBeNull()
  expect(recordOf('LegacyNull-1').null_reasons['input.test_id']).toBe('no-failed-test')
})


test('T11-02 safety_flags reads the latest safety-scan on the attempt candidate; none is an empty list', async () => {
  const view = await fixAttempts([
    ...oneFix('Flagged'), roadmapScan('Flagged', 4, 1, { flags: ['assertion_removed', 'product_code_touched'] }),
    ...oneFix('Clean'), roadmapScan('Clean', 4, 1, { flags: 'none' }),
    ...oneFix('Rescanned'), roadmapScan('Rescanned', 4), roadmapScan('Rescanned', 5, 1, { eventId: 'scan-again', flags: 'none' }),
    ...oneFix('OtherRevision'), roadmapScan('OtherRevision', 4, 1, { candidateRevision: 'OtherRevision-c0' }),
    roadmapStart('NoCandidate', 0), roadmapAttempt('NoCandidate', 1)])
  const recordOf = id => view.records.find(item => item.attempt_id === id)
  expect(recordOf('Flagged-1').safety_flags).toEqual(['assertion_removed', 'product_code_touched'])
  for (const id of ['Clean-1', 'Rescanned-1']) {
    expect(recordOf(id).safety_flags).toEqual([])
    expect(recordOf(id).null_reasons).not.toHaveProperty('safety_flags')
  }
  expect(recordOf('OtherRevision-1')).toMatchObject({ safety_flags: null, null_reasons: { safety_flags: 'not-scanned' } })
  expect(recordOf('NoCandidate-1')).toMatchObject({ safety_flags: null, null_reasons: { safety_flags: 'no-candidate' } })
})
