import { afterEach, expect, it } from 'vitest'
import { readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { prepareEditedPlan, commitEditedPlan } from '../../lib/edited-plan/runner.mjs'
import { credentialRun, persistedArtifacts, readPrepared, writeResult } from './credentialFixtures.mjs'
import { seedFrom } from './findingsFixtures.mjs'
import { captureExecutionFinding } from '../../lib/execution-findings/lifecycle.mjs'
import { readExecutionHandoff } from '../../lib/execution-findings/resume.mjs'

const roots = []
afterEach(async () => Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true }))))
async function run(credentials, options) {
  const fixture = await credentialRun(credentials, options)
  roots.push(fixture.input.runDir)
  return fixture
}

it('redacts an authored H3 credential from the persisted ledger and dispatched finding seed', async () => {
  const secret = 'probe-private-title-47'
  const { input, source } = await run(`QA_LANE_1_PASS=${secret}`, { title: `Reject password ${secret}` })
  const prepared = await prepareEditedPlan(input)
  const artifacts = await readPrepared(prepared, input.runDir)
  expect(artifacts.snapshot).not.toContain(secret)
  expect(JSON.stringify(artifacts.manifest)).not.toContain(secret)
  expect(JSON.stringify(artifacts.ledger)).not.toContain(secret)
  expect(seedFrom(prepared).affected_cases[0].name).not.toContain(secret)
  expect(await readFile(join(input.runDir, 'test_progress/shards/source.md'), 'utf8')).toBe(source)
})

it('redacts an explicit-file URL-encoded credential through prepare and successful terminal commit', async () => {
  const secret = 'trial$value'
  const encoded = 'trial%24value'
  const { input } = await run(`QA_LANE_1_PASS=${secret}`, { setup: `Open https://qa.example/Library?return=${encoded}.` })
  const prepared = await prepareEditedPlan(input)
  const before = await readPrepared(prepared, input.runDir)
  await writeResult(prepared, { observed: `Observed https://qa.example/Library?return=${encoded}` })
  await expect(commitEditedPlan(input)).resolves.toMatchObject({ status: 'pass' })
  const after = await persistedArtifacts(input.runDir)
  expect(before.snapshot).not.toContain(encoded)
  expect(JSON.stringify(before.manifest)).not.toContain(encoded)
  expect(after).not.toContain(encoded)
  expect(after).not.toContain(secret)
})

it.each(['AUTHORIZATION', 'API_KEY', 'WEBHOOK_URL', 'COOKIE', 'SESSION', 'SID', 'AUTH', 'CODE', 'KEY', 'PASSWD'])(
  'redacts known explicit-file %s values without treating safe account names as secrets', async (key) => {
    const secret = 'explicit/$private#value'
    const encoded = encodeURIComponent(secret)
    const { input } = await run(`QA_LANE_1_PASS=separate-secret\n${key}=${secret}`, {
      title: `Reject ${encoded}`, setup: `Open https://qa.example/Library?return=${encoded} as test-user for Quarterly Revenue Overview.`,
    })
    const prepared = await prepareEditedPlan(input)
    await writeResult(prepared, { observed: `test-user opened Quarterly Revenue Overview. ${secret} ${encoded}` })
    await commitEditedPlan(input)
    const artifacts = await persistedArtifacts(input.runDir)
    expect(artifacts).not.toContain(secret)
    expect(artifacts).not.toContain(encoded)
    expect(artifacts).toContain('test-user')
    expect(artifacts).toContain('Quarterly Revenue Overview')
  },
)

it.each(['i', 'a', 'p'])('preserves canonical dispatch and validated result fields with one-character credential %s', async (secret) => {
  const { input } = await run(`QA_LANE_1_PASS=${secret}`, { title: `Reject ${secret}`, setup: `Open https://qa.example/Library?return=${secret}.` })
  const prepared = await prepareEditedPlan(input)
  const before = await readPrepared(prepared, input.runDir)
  const resumed = await prepareEditedPlan({ runDir: input.runDir, shard: input.shard })
  expect(resumed.request).toEqual(prepared.request)
  expect(before.snapshot).not.toContain(`?return=${secret}`)
  const step = before.snapshot.match(/- \[ \] (.+)/)[1]
  await writeResult(prepared, { step, observed: secret })
  expect(await commitEditedPlan(input)).toMatchObject({ status: 'pass', scenarioId: 'case-safe', tally: { pass: 1 } })
  const stored = JSON.parse(await readFile(prepared.request.dispatch.args.output_file, 'utf8'))
  expect(stored).toMatchObject({ scenario_id: 'case-safe', execution_mode: 'edited_plan', status: 'pass',
    verification: [{ step, status: 'pass', observed: '[REDACTED_CREDENTIAL]' }] })
  const after = await readPrepared(prepared, input.runDir)
  expect(after.manifest.source_sha256).toBe(before.manifest.source_sha256)
  expect(after.ledger.shards['source.md'].units[0]).toMatchObject({ scenario_id: 'case-safe',
    source_digest: before.ledger.shards['source.md'].units[0].source_digest, attempt: 1, max_attempt: 1, status: 'pass' })
  expect(await commitEditedPlan(input)).toMatchObject({ status: 'pass', alreadyCommitted: true })
  expect(await prepareEditedPlan(input)).toMatchObject({ state: 'complete', tally: { pass: 1 } })
})

it.each(['$', '/', '#', '&', '='])('redacts the reversible URL form of a one-character punctuation credential', async (secret) => {
  const encoded = encodeURIComponent(secret)
  const { input } = await run(`QA_LANE_1_PASS=${secret}`, { setup: `Open https://qa.example/Library?return=${encoded}.` })
  const prepared = await prepareEditedPlan(input)
  await writeResult(prepared, { observed: `https://qa.example/Library?return=${encoded}` })
  await commitEditedPlan(input)
  const { snapshot } = await readPrepared(prepared, input.runDir)
  expect(snapshot).not.toContain(`return=${encoded}`)
  const stored = JSON.parse(await readFile(prepared.request.dispatch.args.output_file, 'utf8'))
  expect(stored.verification[0].observed).not.toContain(`return=${encoded}`)
})

it('scrubs titles retained in a prior ledger when resuming without changing identity or attempts', async () => {
  const secret = 'probe-private-title-47'
  const { input } = await run(`QA_LANE_1_PASS=${secret}`, { title: `Reject password ${secret}` })
  const first = await prepareEditedPlan(input)
  const { ledger } = await readPrepared(first, input.runDir)
  const prior = ledger.shards['source.md'].units[0]
  ledger.shards['source.md'].units = [{ ...prior, title: `Reject password ${secret}` },
    { scenario_id: 'removed-case', title: `Old ${secret}`, source_digest: 'a'.repeat(64), status: 'tombstoned',
      exclusion_reason: `Skip ${secret}`, tombstoned_status: 'excluded', attempt: 0, max_attempt: 0 }]
  await writeFile(join(input.runDir, 'edited-plan/ledger.json'), JSON.stringify(ledger))
  const resumed = await prepareEditedPlan({ runDir: input.runDir, shard: 'source.md' })
  const next = await readPrepared(resumed, input.runDir)
  expect(JSON.stringify(next.ledger)).not.toContain(secret)
  expect(next.ledger.shards['source.md'].units[0]).toMatchObject({ scenario_id: prior.scenario_id,
    source_digest: prior.source_digest, attempt: prior.attempt, output_file: prior.output_file })
  expect(next.ledger.shards['source.md'].units[1]).toMatchObject({ scenario_id: 'removed-case',
    source_digest: 'a'.repeat(64), status: 'tombstoned', attempt: 0, max_attempt: 0 })
  expect(resumed.request).toEqual(first.request)
})

it.each([
  { scenario_id: 'another-case' }, { execution_mode: 'normal' }, { status: 'passing' },
  { verification: [{ step: 'Changed check', expected: 'Visible', observed: 'Visible', status: 'pass', evidence: ['Visible'] }] },
])('rejects unvalidated terminal identity, enum or check changes before preserving metadata: %j', async (extra) => {
  const { input } = await run('QA_LANE_1_PASS=i')
  const prepared = await prepareEditedPlan(input)
  await writeResult(prepared, extra)
  await expect(commitEditedPlan(input)).rejects.toThrow('EDITED_PLAN_RESULT_INVALID')
  const { ledger } = await readPrepared(prepared, input.runDir)
  expect(ledger.shards['source.md'].units[0].status).toBe('pending')
})

it('scrubs arbitrary path, hash and metadata properties rather than granting field-name exemptions', async () => {
  const secret = 'trial$value'
  const encoded = 'trial%24value'
  const { input } = await run(`QA_LANE_1_PASS=${secret}`)
  const prepared = await prepareEditedPlan(input)
  await writeResult(prepared, { source_sha256: secret, output_file: `/tmp/${encoded}`, context: { username: 'test-user', token_note: secret } })
  await commitEditedPlan(input)
  const stored = await readFile(prepared.request.dispatch.args.output_file, 'utf8')
  expect(stored).not.toContain(secret)
  expect(stored).not.toContain(encoded)
  expect(stored).toContain('test-user')
})

it('replays the canonical finding seed without duplicating history when its freeform title is scrubbed', async () => {
  const secret = 'probe-private-title-47'
  const { input } = await run(`QA_LANE_1_PASS=${secret}`, { title: `Reject password ${secret}` })
  const first = await prepareEditedPlan(input)
  const seed = seedFrom(first)
  const finding = { ...seed, observation: 'Library did not open.', next_action: 'Select Library again.' }
  const captured = await captureExecutionFinding({ runDir: input.runDir, secrets: [secret], finding })
  const resumed = await prepareEditedPlan({ runDir: input.runDir, shard: input.shard })
  expect(seedFrom(resumed)).toEqual(seed)
  expect(seed.context).toMatchObject({ unit_id: 'case-safe', source_shard: 'source.md', attempt: 1, mode: 'edited_plan' })
  expect(await captureExecutionFinding({ runDir: input.runDir, secrets: [secret], finding }))
    .toMatchObject({ record_id: captured.record_id, record_path: captured.record_path })
  const handoff = await readExecutionHandoff({ runDir: input.runDir })
  expect(handoff.records).toHaveLength(1)
  expect(handoff.records[0].history).toHaveLength(1)
  expect(JSON.stringify(handoff)).not.toContain(secret)
  await writeResult(resumed)
  expect(await commitEditedPlan(input)).toMatchObject({ status: 'pass' })
})
