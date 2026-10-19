import { afterEach, expect, test } from 'vitest'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { runQaProgressCli } from '../../lib/core/cli.mjs'
import { workspace } from '../collection/fixtures/workspace.mjs'
import { OWNER, event, roadmapAttempt, roadmapBatch, roadmapCandidate, roadmapScan, roadmapStart } from '../recorder/fixtures/events.mjs'

// T11-03 (spec R-T11-06): the owner's 1-minute verdict on a fix, bound to its candidate revision.
const REVIEWER = 'synthetic-reviewer'
const APPROVED_REVIEWER_KEY = 'QA_PROGRESS_APPROVED_REVIEWER'
const SOURCE_REF = 'chat:synthetic-thread/message-1'
const AGENT = 'grok-fix-session'
const REVIEWED_AT = '2026-10-15T11:00:00+08:00'
const AS_OF = '2026-10-16T00:00:00+08:00'

const spaces = []
afterEach(() => spaces.splice(0).forEach(space => space.cleanup()))

// The approved reviewer comes from an injected env and local config only, never the machine's own.
function reviewerConfig({ env, local = {} } = { env: REVIEWER }) {
  const injected = { ...process.env }
  delete injected[APPROVED_REVIEWER_KEY]
  if (env !== undefined) injected[APPROVED_REVIEWER_KEY] = env
  return { env: injected, localConfig: () => local }
}

function open(config = reviewerConfig()) {
  const space = workspace(); spaces.push(space)
  let sequence = 0
  const file = value => { sequence += 1; const path = join(space.root, `review-${sequence}.json`); writeFileSync(path, JSON.stringify(value)); return path }
  const run = (operation, value) => runQaProgressCli([operation, '--input', file(value), '--fixture-root', space.store], config)
  const recordAll = async events => { for (const item of events) expect((await run('record', item)).exitCode).toBe(0) }
  const queue = async () => (await space.status({ views: ['review-queue'], asOf: AS_OF }))['review-queue']
  return { ...space, run, recordAll, queue, review: value => run('review-fix', value) }
}

const oneFix = (key, flags = ['test_skipped']) => [roadmapStart(key, 0), roadmapAttempt(key, 1), roadmapCandidate(key, 2),
  roadmapScan(key, 3, 1, { flags }), roadmapBatch(key, 4)]
const secondCandidate = key => [roadmapAttempt(key, 5, 2), roadmapCandidate(key, 6, 2)]
const answer = (key, fields = {}) => ({ now: REVIEWED_AT, actor: REVIEWER, owner: OWNER, taskKey: key,
  candidateRevision: `${key}-c1`, expectedRevision: null, reviewer: REVIEWER, verdict: 'accepted', rootCause: 'locator',
  fixQuality: 'same_as_i_would', reviewSeconds: 48, sourceRef: SOURCE_REF, ...fields })
const without = (value, key) => Object.fromEntries(Object.entries(value).filter(([name]) => name !== key))
const entryOf = (list, key) => list.find(item => item.taskKey === key)

test('R-T11-06 an unanswered fix waits in the review queue with a card in checklist order', async () => {
  const space = open()
  await space.recordAll([...oneFix('LibraryHomePage'), roadmapStart('Unscanned', 7), roadmapAttempt('Unscanned', 8),
    roadmapCandidate('Unscanned', 9), roadmapStart('NoCandidate', 10)])
  const queue = await space.queue()
  expect(queue.counts).toEqual({ pending: 2, reviewed: 0 })
  expect(queue.pending.map(item => item.taskKey)).toEqual(['LibraryHomePage', 'Unscanned'])
  const { card, ...item } = entryOf(queue.pending, 'LibraryHomePage')
  expect(item).toEqual({ owner: OWNER, taskKey: 'LibraryHomePage', verdict: 'pending', candidateRevision: 'LibraryHomePage-c1',
    expectedRevision: null })
  const order = ['1. Flags: test_skipped', '2. Diff: 1 file, +2/-2', '3. Reruns: 3/3 clean; siblings pass',
    '4. Verdict: accepted | edited | rejected']
  const positions = order.map(line => card.indexOf(line))
  expect(positions.every(position => position >= 0)).toBe(true)
  expect([...positions].sort((left, right) => left - right)).toEqual(positions)
  expect(card).toMatch(/reject by default unless justified/)
  expect(card).toMatch(/root cause: locator \| timing \| test_data \| product_bug \| env \| script_logic \| unknown/)
  expect(card).toMatch(/fix quality: same_as_i_would \| valid_alternative \| hacky \| wrong/)
  expect(card).toMatch(/product_bug: a test change counts as wrong/)
  const unscanned = entryOf(queue.pending, 'Unscanned').card
  expect(unscanned).toMatch(/1\. Flags: not scanned/)
  expect(unscanned).toMatch(/3\. Reruns: no rerun batch/)
  expect(card).not.toMatch(/share-btn|not displayed/)
})

test('R-T11-06 the owner answer is recorded bound to the candidate revision, with review seconds captured', async () => {
  const space = open()
  await space.recordAll(oneFix('LibraryHomePage'))
  const saved = await space.review(answer('LibraryHomePage', { note: 'Locator now targets the share button by id.' }))
  expect(saved).toMatchObject({ exitCode: 0, operation: 'review-fix', save: { status: 'saved', verified: true, replay: false },
    review: { kind: 'human-review', owner: OWNER, taskKey: 'LibraryHomePage', candidateRevision: 'LibraryHomePage-c1', revision: 1,
      expectedRevision: null, reviewer: REVIEWER, verdict: 'accepted', rootCause: 'locator', fixQuality: 'same_as_i_would',
      reviewSeconds: 48, reviewSecondsSource: 'agent-measured', sourceRef: SOURCE_REF, note: 'Locator now targets the share button by id.',
      eventTime: REVIEWED_AT } })
  const queue = await space.queue()
  expect(queue.counts).toEqual({ pending: 0, reviewed: 1 })
  expect(entryOf(queue.reviewed, 'LibraryHomePage')).toMatchObject({ verdict: 'accepted', revision: 1, reviewSeconds: 48,
    reviewSecondsSource: 'agent-measured', sourceRef: SOURCE_REF, reviewer: REVIEWER, candidateRevision: 'LibraryHomePage-c1' })
})

test('R-T11-06 review seconds must be a measured positive duration and a note stays within 200 characters', async () => {
  const space = open()
  await space.recordAll(oneFix('LibraryHomePage'))
  for (const fields of [{ reviewSeconds: 0 }, { reviewSeconds: -5 }, { reviewSeconds: '48' }, { note: 'x'.repeat(201) }]) {
    expect(await space.review(answer('LibraryHomePage', fields))).toMatchObject({ exitCode: 1, error: 'INVALID_REQUEST',
      save: { status: 'not-saved' } })
  }
  expect(await space.review(without(answer('LibraryHomePage'), 'reviewSeconds'))).toMatchObject({ exitCode: 1, error: 'INVALID_REQUEST' })
  expect(await space.review(answer('LibraryHomePage', { reviewSecondsSource: 'agent-measured' })))
    .toMatchObject({ exitCode: 1, error: 'INVALID_REQUEST' })
  expect((await space.queue()).counts).toEqual({ pending: 1, reviewed: 0 })
})

test('R-T11-06 the agent cannot record a verdict: the actor must be a human reviewer giving every answer', async () => {
  const space = open()
  await space.recordAll(oneFix('LibraryHomePage'))
  const refusedReviewer = { exitCode: 1, error: 'HUMAN_REVIEWER_REQUIRED', save: { status: 'not-saved' } }
  expect(await space.review(answer('LibraryHomePage', { actor: AGENT }))).toMatchObject(refusedReviewer)
  expect(await space.review(answer('LibraryHomePage', { actor: AGENT, reviewer: AGENT }))).toMatchObject(refusedReviewer)
  expect(await space.review(answer('LibraryHomePage', { actor: OWNER, reviewer: OWNER }))).toMatchObject(refusedReviewer)
  expect(await space.review(answer('LibraryHomePage', { sourceRef: '' }))).toMatchObject({ exitCode: 1, error: 'INVALID_REQUEST' })
  for (const field of ['verdict', 'rootCause', 'fixQuality', 'reviewer', 'sourceRef']) {
    expect(await space.review(without(answer('LibraryHomePage'), field))).toMatchObject({ exitCode: 1, error: 'INVALID_REQUEST' })
  }
  const viaRecord = await space.run('record', event('LibraryHomePage', 'review-1', 'human-review', 30, { candidateRevision: 'LibraryHomePage-c1',
    revision: 1, expectedRevision: null, reviewer: REVIEWER, verdict: 'accepted', rootCause: 'locator', fixQuality: 'same_as_i_would',
    reviewSeconds: 48, reviewSecondsSource: 'agent-measured', sourceRef: SOURCE_REF }))
  expect(viaRecord).toMatchObject({ exitCode: 1, error: 'INVALID_REQUEST', save: { status: 'not-saved' } })
  expect((await space.queue()).counts).toEqual({ pending: 1, reviewed: 0 })
})

test('R4 Q1 the reviewer must be the approved reviewer the owner configured; none configured is refused', async () => {
  const refused = { exitCode: 1, error: 'HUMAN_REVIEWER_REQUIRED', save: { status: 'not-saved' } }
  for (const config of [reviewerConfig({}), reviewerConfig({ env: '' }), reviewerConfig({ env: 'another-reviewer' }),
    reviewerConfig({ local: { [APPROVED_REVIEWER_KEY]: 'another-reviewer' } })]) {
    const space = open(config)
    await space.recordAll(oneFix('LibraryHomePage'))
    expect(await space.review(answer('LibraryHomePage'))).toMatchObject(refused)
    expect((await space.queue()).counts).toEqual({ pending: 1, reviewed: 0 })
  }
  const fromLocalConfig = open(reviewerConfig({ local: { [APPROVED_REVIEWER_KEY]: REVIEWER } }))
  await fromLocalConfig.recordAll(oneFix('LibraryHomePage'))
  expect((await fromLocalConfig.review(answer('LibraryHomePage'))).exitCode).toBe(0)
  const envWins = open(reviewerConfig({ env: REVIEWER, local: { [APPROVED_REVIEWER_KEY]: 'another-reviewer' } }))
  await envWins.recordAll(oneFix('LibraryHomePage'))
  expect((await envWins.review(answer('LibraryHomePage'))).exitCode).toBe(0)
})

test('R4 Q1 the approved reviewer is matched exactly; a blank environment value never matches', async () => {
  const refused = { exitCode: 1, error: 'HUMAN_REVIEWER_REQUIRED' }
  const exact = open()
  await exact.recordAll(oneFix('LibraryHomePage'))
  for (const reviewer of ['Synthetic-Reviewer', `${REVIEWER} `]) {
    expect(await exact.review(answer('LibraryHomePage', { actor: reviewer, reviewer }))).toMatchObject(refused)
  }
  const emptyEnv = open(reviewerConfig({ env: '', local: { [APPROVED_REVIEWER_KEY]: REVIEWER } }))
  await emptyEnv.recordAll(oneFix('LibraryHomePage'))
  expect((await emptyEnv.review(answer('LibraryHomePage'))).exitCode).toBe(0)
  const blankEnv = open(reviewerConfig({ env: '  ', local: { [APPROVED_REVIEWER_KEY]: REVIEWER } }))
  await blankEnv.recordAll(oneFix('LibraryHomePage'))
  expect(await blankEnv.review(answer('LibraryHomePage'))).toMatchObject(refused)
  expect(await blankEnv.review(answer('LibraryHomePage', { actor: '  ', reviewer: '  ' })))
    .toMatchObject({ exitCode: 1, error: 'INVALID_REQUEST' })
})

test('R4 Q1 the approved reviewer still cannot be an owner skill or an actor of the task', async () => {
  for (const reviewer of [OWNER, AGENT, OWNER.toUpperCase(), 'Grok-Fix-Session']) {
    const space = open(reviewerConfig({ env: reviewer }))
    await space.recordAll(oneFix('LibraryHomePage'))
    expect(await space.review(answer('LibraryHomePage', { actor: reviewer, reviewer })))
      .toMatchObject({ exitCode: 1, error: 'HUMAN_REVIEWER_REQUIRED' })
  }
})

test('R-T11-06 a stale candidate revision or expected revision is refused; a new candidate is pending again', async () => {
  const space = open()
  await space.recordAll(oneFix('LibraryHomePage'))
  expect(await space.review(answer('LibraryHomePage', { candidateRevision: 'LibraryHomePage-c9' })))
    .toMatchObject({ exitCode: 3, error: 'STALE_REVISION' })
  expect(await space.review(answer('LibraryHomePage', { expectedRevision: 1 }))).toMatchObject({ exitCode: 3, error: 'STALE_REVISION' })
  expect((await space.review(answer('LibraryHomePage'))).exitCode).toBe(0)
  expect(await space.review(answer('LibraryHomePage', { verdict: 'rejected' }))).toMatchObject({ exitCode: 3, error: 'STALE_REVISION' })
  await space.recordAll(secondCandidate('LibraryHomePage'))
  expect(await space.review(answer('LibraryHomePage', { expectedRevision: 1 }))).toMatchObject({ exitCode: 3, error: 'STALE_REVISION' })
  const queue = await space.queue()
  expect(queue.counts).toEqual({ pending: 1, reviewed: 0 })
  expect(entryOf(queue.pending, 'LibraryHomePage')).toMatchObject({ candidateRevision: 'LibraryHomePage-c2', expectedRevision: null })
  expect((await space.review(answer('LibraryHomePage', { candidateRevision: 'LibraryHomePage-c2' }))).review)
    .toMatchObject({ candidateRevision: 'LibraryHomePage-c2', revision: 1 })
})

test('R-T11-06 an unstarted task cannot be reviewed', async () => {
  const space = open()
  expect(await space.review(answer('NeverStarted'))).toMatchObject({ exitCode: 1, error: 'TASK_NOT_STARTED' })
})

test('checklist step 8: product_bug plus the agent test change forces fix_quality wrong', async () => {
  const space = open()
  await space.recordAll([...oneFix('ProductBug'), ...oneFix('ProductBugWrong')])
  const forced = await space.review(answer('ProductBug', { verdict: 'rejected', rootCause: 'product_bug', fixQuality: 'valid_alternative' }))
  expect(forced.review).toMatchObject({ rootCause: 'product_bug', fixQuality: 'wrong', fixQualityRule: 'product-bug-test-change',
    answeredFixQuality: 'valid_alternative' })
  expect(await space.review(without(answer('ProductBug', { expectedRevision: 1, rootCause: 'product_bug' }), 'fixQuality')))
    .toMatchObject({ exitCode: 1, error: 'INVALID_REQUEST' })
  const plain = await space.review(answer('ProductBugWrong', { verdict: 'rejected', rootCause: 'product_bug', fixQuality: 'wrong' }))
  expect(plain.review).toMatchObject({ fixQuality: 'wrong', fixQualityRule: 'product-bug-test-change', answeredFixQuality: 'wrong' })
  expect(entryOf((await space.queue()).reviewed, 'ProductBug')).toMatchObject({ fixQuality: 'wrong' })
})

test('checklist step 8: any other root cause keeps the owner fix quality as answered', async () => {
  const space = open()
  await space.recordAll(oneFix('Timing'))
  const { review } = await space.review(answer('Timing', { verdict: 'edited', rootCause: 'timing', fixQuality: 'hacky' }))
  expect(review).toMatchObject({ rootCause: 'timing', fixQuality: 'hacky' })
  expect(review).not.toHaveProperty('fixQualityRule')
  expect(review).not.toHaveProperty('answeredFixQuality')
})

test('R-T11-06 a correction appends a revision and keeps the earlier one; a retried answer is a no-op', async () => {
  const space = open()
  await space.recordAll(oneFix('LibraryHomePage'))
  const first = answer('LibraryHomePage')
  expect((await space.review(first)).exitCode).toBe(0)
  expect(await space.review(first)).toMatchObject({ exitCode: 0, save: { replay: true }, review: { revision: 1 } })
  expect(await space.review({ ...first, now: '2026-10-15T11:05:00+08:00' })).toMatchObject({ exitCode: 3, error: 'STALE_REVISION' })
  const corrected = await space.review(answer('LibraryHomePage', { now: '2026-10-15T12:00:00+08:00', expectedRevision: 1,
    verdict: 'edited', fixQuality: 'valid_alternative', reviewSeconds: 30 }))
  expect(corrected).toMatchObject({ exitCode: 0, review: { revision: 2, expectedRevision: 1, verdict: 'edited' } })
  const queue = await space.queue()
  expect(entryOf(queue.reviewed, 'LibraryHomePage')).toMatchObject({ revision: 2, verdict: 'edited', fixQuality: 'valid_alternative', reviewSeconds: 30 })
  expect(entryOf(queue.reviewed, 'LibraryHomePage').revisions).toEqual([
    { revision: 1, verdict: 'accepted', fixQuality: 'same_as_i_would', eventTime: REVIEWED_AT },
    { revision: 2, verdict: 'edited', fixQuality: 'valid_alternative', eventTime: '2026-10-15T12:00:00+08:00' }])
})

test('R-T11-06 a busy store keeps the answer as a pending import with its retry key', async () => {
  const space = open()
  await space.recordAll(oneFix('LibraryHomePage'))
  mkdirSync(join(space.store, '.writer-lock'))
  expect(await space.review(answer('LibraryHomePage'))).toMatchObject({ exitCode: 3, error: 'STORE_BUSY', save: { status: 'not-saved' },
    pendingImport: { retryKey: 'recorder:qa-wdio-fix-jobs:LibraryHomePage:review:LibraryHomePage-c1:1', event: { kind: 'human-review' } } })
})

test('R-T11-06 after a failed save the original review-fix input is re-sent, not the pending import', async () => {
  const space = open()
  await space.recordAll(oneFix('LibraryHomePage'))
  mkdirSync(join(space.store, '.writer-lock'))
  const { pendingImport } = await space.review(answer('LibraryHomePage'))
  rmSync(join(space.store, '.writer-lock'), { recursive: true })
  expect(await space.review(pendingImport.event)).toMatchObject({ exitCode: 1, error: 'INVALID_REQUEST' })
  expect(await space.review(answer('LibraryHomePage'))).toMatchObject({ exitCode: 0, save: { replay: false }, review: { revision: 1 } })
  const skill = readFileSync(new URL('../../../SKILL.md', import.meta.url), 'utf8')
  expect(skill).toMatch(/re-send the original `review-fix` input/)
  expect(skill).toMatch(/unchanged, including `now`/)
  expect(skill).toMatch(/a rebuilt input with a new `now` is refused with\s+`STALE_REVISION`/)
})

test('fix-jobs step 7: the documented review-queue status input runs as written', async () => {
  const fixJobs = readFileSync(new URL('../../../../qa-wdio-fix-jobs/SKILL.md', import.meta.url), 'utf8')
  const step = fixJobs.match(/## 7\. Owner review([\s\S]*?)## Telemetry/)?.[1] ?? ''
  const documented = JSON.parse(step.match(/```json\n(\{"views"[^\n]*\})\n```/)?.[1] ?? 'null')
  const space = open()
  await space.recordAll(oneFix('LibraryHomePage'))
  const shown = await space.status(documented)
  expect(shown).toMatchObject({ exitCode: 0, 'review-queue': { counts: { pending: 1, reviewed: 0 } } })
  expect(await space.status({ views: ['review-queue'] })).toMatchObject({ exitCode: 1, error: 'INVALID_REQUEST' })
})

test('R-T11-06 the qa-progress SKILL documents review-fix and the review-queue view', () => {
  const skill = readFileSync(new URL('../../../SKILL.md', import.meta.url), 'utf8')
  expect(skill).toMatch(/`review-fix --input <JSON>`/)
  expect(skill).toMatch(/"review-queue"/)
  expect(skill).toMatch(/HUMAN_REVIEWER_REQUIRED/)
  expect(skill).toMatch(/STALE_REVISION/)
  expect(skill).toMatch(/`QA_PROGRESS_APPROVED_REVIEWER`/)
  expect(skill).toMatch(/`sourceRef`/)
  expect(skill).toMatch(/`reviewSecondsSource: agent-measured`/)
  expect(skill).toMatch(/proves policy, not identity/)
  expect(skill).toMatch(/O3a/)
  expect(skill).toMatch(/`answeredFixQuality`/)
  expect(skill).toMatch(/~\/\.qa-skills\/\.env` is read only when the primary checkout has no `\.env`/)
  expect(skill).toMatch(/~\/Documents\/Repository\/qa-skills\/\.env/)
  expect(skill).toMatch(/a value there overrides an exported\s+`QA_PROGRESS_APPROVED_REVIEWER`/)
  expect(skill).toMatch(/the\s+environment wins only when\s+run directly/)
  expect(skill).toMatch(/O3a[^.]*: set\s+`QA_PROGRESS_APPROVED_REVIEWER=<your-reviewer-id>`[^.]*in the primary checkout's\s+gitignored `\.env`/)
  expect(skill).not.toMatch(/O3a[^.]*in the environment or/)
})

test('R4 Q1 .env.example documents the approved reviewer with a placeholder only', () => {
  const example = readFileSync(new URL('../../../../../.env.example', import.meta.url), 'utf8')
  expect(example).toMatch(/^# QA_PROGRESS_APPROVED_REVIEWER=<your-reviewer-id>$/m)
  expect(example).not.toMatch(/^QA_PROGRESS_APPROVED_REVIEWER=/m)
  expect(example).toMatch(/bin\/qa-skills sources this file before node starts/)
})
