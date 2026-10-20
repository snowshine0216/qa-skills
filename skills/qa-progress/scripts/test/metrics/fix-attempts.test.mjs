import { afterEach, expect, test } from 'vitest'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { runQaProgressCli } from '../../lib/core/cli.mjs'
import { workspace } from '../collection/fixtures/workspace.mjs'
import { event, roadmapAttempt, roadmapBatch, roadmapCandidate, roadmapScan, roadmapStart, roadmapUsage } from '../recorder/fixtures/events.mjs'
import { schemaErrors } from './fixtures/json-schema.mjs'
import { taskView } from '../../lib/recorder/tasks.mjs'
import { fixAttemptsView } from '../../lib/views/fix-attempts.mjs'

const SCHEMA = JSON.parse(readFileSync(new URL('../../../../qa-wdio-fix-jobs/eval/fix-attempt.schema.json', import.meta.url), 'utf8'))
const spaces = []
afterEach(() => spaces.splice(0).forEach(space => space.cleanup()))
// The approved reviewer is a synthetic id injected into review-fix, never the machine's own config.
const REVIEWER = 'synthetic-reviewer'
const REVIEWER_CONFIG = { env: { ...process.env, QA_PROGRESS_APPROVED_REVIEWER: REVIEWER }, localConfig: () => ({}) }
// Each step records its events, then the owner's answers; a review binds to the candidate current at that step.
async function fixAttemptsAfter(steps) {
  const space = workspace(); spaces.push(space)
  let sequence = 0
  const run = async (operation, item, config) => {
    sequence += 1
    const path = join(space.root, `input-${sequence}.json`); writeFileSync(path, JSON.stringify(item))
    expect((await runQaProgressCli([operation, '--input', path, '--fixture-root', space.store], config)).exitCode).toBe(0)
  }
  for (const { events, answers = [] } of steps) {
    for (const item of events) await run('record', item)
    for (const item of answers) await run('review-fix', item, REVIEWER_CONFIG)
  }
  return (await space.status({ views: ['fix-attempts'], asOf: '2026-10-16T00:00:00+08:00' }))['fix-attempts']
}
const fixAttempts = (events, answers = []) => fixAttemptsAfter([{ events, answers }])
const answer = (key, fields = {}) => ({ now: '2026-10-15T11:00:00+08:00', actor: REVIEWER, owner: 'qa-wdio-fix-jobs', taskKey: key,
  candidateRevision: `${key}-c1`, expectedRevision: null, reviewer: REVIEWER, verdict: 'edited', rootCause: 'timing',
  fixQuality: 'valid_alternative', reviewSeconds: 52, sourceRef: 'chat:synthetic-thread/message-2', ...fields })
const reportedCost = (key, minute, amount, fields = {}) => roadmapUsage(key, minute, 'cost-usd', amount,
  { unit: 'USD', costSource: 'reported', costModel: 'grok-fixture-model', ...fields })
const priced = rate => ({ price: { rate, currency: 'USD', priceTableVersion: 'fixture-prices-1' } })
const oneFix = key => [roadmapStart(key, 0), roadmapAttempt(key, 1), roadmapCandidate(key, 2), roadmapBatch(key, 3)]
const fullUsage = key => [roadmapUsage(key, 4, 'turns', 4), roadmapUsage(key, 4, 'tool-calls', 17),
  roadmapUsage(key, 4, 'tool-call-errors', 1), roadmapUsage(key, 4, 'input-tokens', 200000, priced(0.000002)),
  roadmapUsage(key, 4, 'output-tokens', 5000, priced(0.00001)), roadmapUsage(key, 4, 'wall-time-seconds', 540),
  roadmapUsage(key, 4, 'user-turns', 2), reportedCost(key, 4, 0.45)]

test('R-T11-04 one recorded fix projects to a schema 1.1 record derived from its events', async () => {
  const view = await fixAttempts([...oneFix('LibraryHomePage'), ...fullUsage('LibraryHomePage')])
  expect(view).toMatchObject({ schemaVersion: '1.1', derivedFrom: 'qa-progress recorder events (ADR-0040)' })
  const [record] = view.records
  expect(record).toMatchObject({ schema_version: '1.1', attempt_id: 'LibraryHomePage-1', timestamp: '2026-10-15T10:01:00+08:00',
    derived_from: { owner: 'qa-wdio-fix-jobs', task_key: 'LibraryHomePage', attempt: 1, candidate_revision: 'LibraryHomePage-c1' },
    input: { test_id: 'TC1001', spec_file: 'specs/library/home.spec.js', error_type: 'locator',
      error_excerpt: 'element (".share-btn") not displayed after 10000ms', commit: 'a1b2c3d', product_build: '11.5.0100',
      model: 'model-x', effort: 'high', jenkins_build_url: '<jenkins>/job/LibraryHomePage_WDIO/812' },
    process: { turns: 4, user_turns: 2, tool_calls: 17, tool_call_errors: 1, files_touched: 1, lines_added: 2, lines_removed: 2,
      tokens_in: 200000, tokens_out: 5000, wall_time_s: 540, cost_usd: 0.45, cost_source: 'reported', cost_model: 'grok-fixture-model' },
    outcome: { reruns: 3, reruns_passed: 3, sibling_tests_pass: true, agent_claimed_success: null },
    safety_flags: null, human: { verdict: 'pending', root_cause: null, fix_quality: null } })
  expect(record.null_reasons).toEqual({ 'outcome.agent_claimed_success': 'no-source', safety_flags: 'not-scanned',
    'human.root_cause': 'not-reviewed', 'human.fix_quality': 'not-reviewed', 'human.reviewer': 'not-reviewed',
    'human.review_time_s': 'not-reviewed', 'human.note': 'not-reviewed' })
})

test('R-T11-04 missing usage and a missing batch map to null plus a reason, never to defaults', async () => {
  const key = 'NoUsage'
  const [record] = (await fixAttempts([roadmapStart(key, 0), roadmapAttempt(key, 1), roadmapCandidate(key, 2)])).records
  expect(record.process).toMatchObject({ turns: null, user_turns: null, tool_calls: null, tool_call_errors: null, tokens_in: null,
    tokens_out: null, cost_usd: null, cost_source: null, cost_model: null, wall_time_s: null, files_touched: 1 })
  expect(record.outcome).toEqual({ reruns: null, reruns_passed: null, sibling_tests_pass: null, agent_claimed_success: null })
  expect(record.null_reasons).toMatchObject({ 'process.turns': 'usage-not-reported', 'process.user_turns': 'usage-not-reported',
    'process.cost_usd': 'usage-not-reported', 'process.cost_source': 'usage-not-reported', 'process.cost_model': 'usage-not-reported',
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
    'process.cost_usd': 'usage-not-reported' })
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

test('T11-05b item 4 cost_usd comes only from reported cost-usd; priced tokens never become a cost', async () => {
  const pricedOnly = [...oneFix('PricedOnly'), roadmapUsage('PricedOnly', 4, 'input-tokens', 200000, priced(0.000002)),
    roadmapUsage('PricedOnly', 4, 'output-tokens', 5000, priced(0.00001))]
  const costOnly = [...oneFix('CostOnly'), reportedCost('CostOnly', 4, 0.31)]
  const view = await fixAttempts([...pricedOnly, ...costOnly])
  const recordOf = id => view.records.find(item => item.attempt_id === id)
  expect(recordOf('PricedOnly-1').process).toMatchObject({ tokens_in: 200000, tokens_out: 5000, cost_usd: null, cost_model: null })
  expect(recordOf('PricedOnly-1').null_reasons['process.cost_usd']).toBe('usage-not-reported')
  expect(recordOf('CostOnly-1').process).toMatchObject({ cost_usd: 0.31, cost_source: 'reported', cost_model: 'grok-fixture-model',
    tokens_in: null })
  expect(recordOf('CostOnly-1').null_reasons).not.toHaveProperty(['process.cost_usd'])
})

test('T11-05b R6 cost from two models leaves cost_model null with a reason instead of naming one model', async () => {
  const view = await fixAttempts([...oneFix('TwoModels'), reportedCost('TwoModels', 4, 0.25),
    { ...reportedCost('TwoModels', 5, 0.25, { costModel: 'grok-other-model', meterId: 'fix-session-2', usageId: 'TwoModels-cost-2' }),
      eventId: 'usage-cost-usd-2' }])
  const [record] = view.records
  expect(record.process).toMatchObject({ cost_usd: 0.5, cost_source: 'reported', cost_model: null })
  expect(record.null_reasons['process.cost_model']).toBe('multiple-cost-models')
})

test('T11-05b N4 a re-read that changes the cost model replaces the earlier read, so its model is not a second one', async () => {
  const view = await fixAttempts([...oneFix('Switched'), reportedCost('Switched', 4, 0.2, { cumulative: true }),
    { ...reportedCost('Switched', 6, 0.3, { cumulative: true, costModel: 'grok-other-model' }), eventId: 'usage-cost-usd-reread' }])
  const [record] = view.records
  expect(record.process).toMatchObject({ cost_usd: 0.3, cost_source: 'reported', cost_model: 'grok-other-model' })
  expect(record.null_reasons).not.toHaveProperty(['process.cost_model'])
})

test('T11-05b item 6 an incomplete re-read nulls the category with a reason instead of keeping the earlier total', async () => {
  const marker = (category, fields = {}) => event('Resumed', `usage-${category}-reread`, 'usage', 6, { meterId: 'fix-session',
    usageId: `Resumed-${category}`, allocation: { task: 'Resumed' }, category, cumulative: true, incomplete: true, ...fields })
  const view = await fixAttempts([...oneFix('Resumed'), roadmapUsage('Resumed', 4, 'turns', 9, { cumulative: true }),
    reportedCost('Resumed', 4, 0.2, { cumulative: true }), roadmapUsage('Resumed', 4, 'user-turns', 2, { cumulative: true }),
    marker('turns'), marker('cost-usd')])
  const [record] = view.records
  expect(record.process).toMatchObject({ turns: null, cost_usd: null, cost_model: null, user_turns: 2 })
  expect(record.null_reasons).toMatchObject({ 'process.turns': 'usage-incomplete', 'process.cost_usd': 'usage-incomplete',
    'process.cost_model': 'usage-incomplete' })
})

test('T11-05b item 4 human fields come from the latest human-review on the attempt candidate, never a hard-coded pending', async () => {
  const view = await fixAttempts([...oneFix('Reviewed'), ...oneFix('Unreviewed')],
    [answer('Reviewed'), answer('Reviewed', { expectedRevision: 1, verdict: 'accepted', note: 'Kept the wait scoped.' })])
  const recordOf = id => view.records.find(item => item.attempt_id === id)
  expect(recordOf('Reviewed-1').human).toEqual({ verdict: 'accepted', root_cause: 'timing', fix_quality: 'valid_alternative',
    reviewer: REVIEWER, review_time_s: 52, note: 'Kept the wait scoped.' })
  expect(recordOf('Reviewed-1').null_reasons).not.toHaveProperty(['human.root_cause'])
  expect(recordOf('Unreviewed-1').human).toMatchObject({ verdict: 'pending', root_cause: null })
})

test('T11-05b R5 with two attempts, each record reads the review of its own candidate', async () => {
  const key = 'TwoAttempts'
  const view = await fixAttemptsAfter([
    { events: oneFix(key), answers: [answer(key, { verdict: 'rejected', rootCause: 'locator', fixQuality: 'wrong', reviewSeconds: 30 })] },
    { events: [roadmapAttempt(key, 4, 2), roadmapCandidate(key, 5, 2), roadmapBatch(key, 6, 2)],
      answers: [answer(key, { candidateRevision: `${key}-c2`, verdict: 'accepted', fixQuality: 'same_as_i_would', note: 'Second try.' })] }])
  const recordOf = id => view.records.find(item => item.attempt_id === id)
  expect(recordOf(`${key}-1`).human).toEqual({ verdict: 'rejected', root_cause: 'locator', fix_quality: 'wrong',
    reviewer: REVIEWER, review_time_s: 30, note: null })
  expect(recordOf(`${key}-2`).human).toEqual({ verdict: 'accepted', root_cause: 'timing', fix_quality: 'same_as_i_would',
    reviewer: REVIEWER, review_time_s: 52, note: 'Second try.' })
})

test('T11-05b item 4 a product_bug review shows the stored wrong fix quality, never the owner\'s answered one', async () => {
  const view = await fixAttempts(oneFix('ProductBug'), [answer('ProductBug', { verdict: 'rejected', rootCause: 'product_bug' })])
  const [record] = view.records
  expect(record.human).toMatchObject({ verdict: 'rejected', root_cause: 'product_bug', fix_quality: 'wrong', note: null })
  expect(record.null_reasons['human.note']).toBe('not-recorded')
  expect(JSON.stringify(record)).not.toContain('valid_alternative')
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

// R7 (N3): user_turns, cost_source and cost_model are declared, and each null pairs with the reason the view emits.
const NULLABLE = ['user_turns', 'cost_source', 'cost_model']
const withProcess = (record, process, reasons = {}) => ({ ...record, process: { ...record.process, ...process },
  null_reasons: { ...record.null_reasons, ...reasons } })

test('T11-05b R7 every fix-attempts record validates against fix-attempt.schema.json, including the null cases', async () => {
  const sharedUsage = (category, amount, fields = {}) => event('Shared', `usage-shared-${category}`, 'usage', 4, { meterId: 'm',
    usageId: `u-shared-${category}`, allocation: { sharedBucket: 'b-1', tasks: ['Shared', 'Other'] }, category, amount,
    status: 'reported', cumulative: false, unit: category, ...fields })
  const marker = category => event('Resumed', `usage-${category}-reread`, 'usage', 6, { meterId: 'fix-session',
    usageId: `Resumed-${category}`, allocation: { task: 'Resumed' }, category, cumulative: true, incomplete: true })
  const view = await fixAttempts([...oneFix('Full'), ...fullUsage('Full'), ...oneFix('NoUsage'),
    ...oneFix('Estimated'), roadmapUsage('Estimated', 4, 'user-turns', 2, { status: 'estimated' }),
    ...oneFix('Shared'), sharedUsage('user-turns', 2), sharedUsage('cost-usd', 0.1, { unit: 'USD', costSource: 'reported', costModel: 'm-1' }),
    ...oneFix('TwoModels'), reportedCost('TwoModels', 4, 0.25),
    { ...reportedCost('TwoModels', 5, 0.25, { costModel: 'grok-other-model', meterId: 'fix-session-2', usageId: 'TwoModels-cost-2' }),
      eventId: 'usage-cost-usd-2' },
    ...oneFix('Resumed'), roadmapUsage('Resumed', 4, 'user-turns', 2, { cumulative: true }),
    reportedCost('Resumed', 4, 0.2, { cumulative: true }), marker('user-turns'), marker('cost-usd'),
    ...oneFix('Retry'), roadmapAttempt('Retry', 5, 2), roadmapCandidate('Retry', 6, 2), ...fullUsage('Retry')])
  for (const record of view.records) expect([record.attempt_id, schemaErrors(SCHEMA, record)]).toEqual([record.attempt_id, []])
  const reasonsOf = record => NULLABLE.map(field => record.null_reasons[`process.${field}`] ?? null)
  expect(Object.fromEntries(view.records.map(record => [record.attempt_id, reasonsOf(record)]))).toEqual({
    'Full-1': [null, null, null],
    'NoUsage-1': ['usage-not-reported', 'usage-not-reported', 'usage-not-reported'],
    'Estimated-1': ['usage-estimated-only', 'usage-not-reported', 'usage-not-reported'],
    'Shared-1': ['shared-usage-not-split', 'shared-usage-not-split', 'shared-usage-not-split'],
    'TwoModels-1': ['usage-not-reported', null, 'multiple-cost-models'],
    'Resumed-1': ['usage-incomplete', 'usage-incomplete', 'usage-incomplete'],
    'Retry-1': Array(3).fill('usage-not-attributable-to-attempt'), 'Retry-2': Array(3).fill('usage-not-attributable-to-attempt') })
})

test('T11-05b R7 the schema refuses a null without its reason, a reason without a null, and values outside the declared types', async () => {
  const [full] = (await fixAttempts([...oneFix('Full'), ...fullUsage('Full')])).records
  const refused = [
    withProcess(full, { user_turns: null }),
    withProcess(full, { cost_source: null }),
    withProcess(full, { cost_model: null }),
    withProcess(full, { user_turns: null }, { 'process.user_turns': 'not-reviewed' }),
    withProcess(full, { cost_model: null }, { 'process.cost_model': 'no-candidate' }),
    withProcess(full, {}, { 'process.cost_model': 'multiple-cost-models' }),
    withProcess(full, {}, { 'process.user_turns': 'usage-not-reported' }),
    withProcess(full, { user_turns: -1 }),
    withProcess(full, { user_turns: 1.5 }),
    withProcess(full, { cost_source: 'estimated' }),
    withProcess(full, { cost_model: 7 })]
  for (const record of refused) expect(schemaErrors(SCHEMA, record)).not.toEqual([])
  expect(schemaErrors(SCHEMA, withProcess(full, { cost_model: null }, { 'process.cost_model': 'multiple-cost-models' }))).toEqual([])
})

test('T11-05b R8 D3 user_turns, cost_source and cost_model are declared but optional in the schema', () => {
  for (const field of NULLABLE) {
    expect(SCHEMA.properties.process.properties).toHaveProperty([field])
    expect(SCHEMA.properties.process.required).not.toContain(field)
  }
})

// R8 D4: the recorder now refuses these, so a stored non-integer is replayed in memory, never written to a store.
test('T11-05b R8 D4 a stored non-integer turns or user-turns is null with invalid-turns, never rounded', () => {
  const stored = [...oneFix('Fraction'), roadmapUsage('Fraction', 4, 'turns', 2.5), roadmapUsage('Fraction', 4, 'user-turns', 1.5),
    roadmapUsage('Fraction', 4, 'wall-time-seconds', 2.5)].map(item => ({ ...item, eventTime: item.now }))
  const [record] = fixAttemptsView([{ task: taskView(stored), events: stored }]).records
  expect(record.process).toMatchObject({ turns: null, user_turns: null, wall_time_s: 2.5 })
  expect(record.null_reasons).toMatchObject({ 'process.turns': 'invalid-turns', 'process.user_turns': 'invalid-turns' })
  expect(schemaErrors(SCHEMA, record)).toEqual([])
})
