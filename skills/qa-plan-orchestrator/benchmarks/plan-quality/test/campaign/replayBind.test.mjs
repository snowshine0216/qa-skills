import { createHash } from 'node:crypto'
import { access, appendFile, copyFile, mkdir, mkdtemp, open, readFile, rename, rm, truncate, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createCampaignCli } from '../../lib/campaign/campaignCli.mjs'
import { parseCampaignArgs } from '../../lib/campaign/cliArgs.mjs'
import { createEventStore } from '../../lib/campaign/eventStore.mjs'
import { createFilesystemProjectionLock } from '../../lib/campaign/projectionLock.mjs'
import { createReplayServices, liveReplayRunDir } from '../../lib/campaign/replayBind.mjs'
import { buildReplayPointerLock } from '../../lib/campaign/replayPointerLock.mjs'

const CASE = 'BCVE-6124'
const SOURCE_SHA = 'a'.repeat(64)
const TEMPLATE_SHA = '7900a598e3ad481ff778be8ead61808513fa5a460f6db3741b28cf2ab1f8e3a2'
const LIVE_SKILL = 'qa-plan-orchestrator-dynamic-template-v5'
const SHA = /^[0-9a-f]{64}$/
const temps = []
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex')
const json = value => `${JSON.stringify(value, null, 2)}\n`
const exists = path => access(path).then(() => true, () => false)
const campaign = {
  id: 'dynamic-template-v5-replay',
  cases: [CASE],
  lanes: ['unified'],
  laneTrialCount: () => 3,
  laneMaxTrialCount: () => 3,
  modelPolicy: { generator: 'dynamic-template-v5' },
}
const sourceLock = Object.freeze({
  schema_version: 2,
  kind: 'qpo-portable-frozen-input-lock',
  campaign_id: 'golden-backtest-v1',
  frozen_root: 'skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/golden-backtest-v1/frozen-inputs',
  files: [{ path: 'skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/golden-backtest-v1/frozen-inputs/BCVE-6124/unified/source/jira.json', sha256: 'b'.repeat(64), byte_size: 2 }],
})
const identityFor = (trial, attempt) => ({ campaign: campaign.id, case_id: CASE, lane: 'unified', trial, attempt })
const leaseFor = () => ({ acquire: async () => {}, release: async () => {} })

const scratch = async prefix => {
  const root = await mkdtemp(join(tmpdir(), prefix))
  temps.push(root)
  return root
}

const writeJson = async (path, value) => {
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, json(value))
}

const writeLiveRun = async (liveMainRoot, { trial, attempt, sourceSha = SOURCE_SHA, experiment = true }) => {
  const liveDir = liveReplayRunDir({ liveMainRoot, caseId: CASE, trial, attempt })
  await mkdir(liveDir, { recursive: true })
  await writeFile(join(liveDir, 'qa_plan_final.md'), '# plan\n')
  await writeJson(join(liveDir, 'run.json'), experiment
    ? { experiment: { source_snapshot_sha256: sourceSha, template_sha256: TEMPLATE_SHA, subagent_calls_used: 1 } }
    : {})
  await writeJson(join(liveDir, 'task.json'), { dynamic_state: { calls: [{ action: 'draft' }], validation: { blocking_gaps: [] } } })
  await writeJson(join(liveDir, 'source_snapshot.json'), { sha256: sourceSha })
  await writeJson(join(liveDir, 'run_report.json'), { experiment: { source_snapshot_sha256: sourceSha } })
  await writeFile(join(liveDir, 'trace.jsonl'), `${JSON.stringify({ kind: 'llm', lifecycle: 'completed', call_id: 'draft-1', tokens: { measurable: true }, token_source: 'exact' })}\n`)
  return liveDir
}

const openCampaign = async () => {
  const liveMainRoot = await scratch('qpo-v5-replay-live-')
  const outputRoot = await scratch('qpo-v5-replay-campaign-')
  await writeFile(join(outputRoot, 'events.jsonl'), '')
  await writeJson(join(outputRoot, CASE, 'source-run.receipt.json'), { sha256: SOURCE_SHA })
  const eventStore = createEventStore({
    fs: { readFile, appendFile, writeFile, rename, open, copyFile, truncate },
    root: outputRoot,
    now: () => '2026-08-17T00:00:00.000Z',
    withProjectionLock: createFilesystemProjectionLock({ root: outputRoot, mkdir, rm }).withLock,
  })
  const services = createReplayServices({
    outputRoot, repoRoot: outputRoot, liveMainRoot, readSourceLock: async () => sourceLock,
  })
  return { liveMainRoot, outputRoot, eventStore, services }
}

const bindArgs = (services, eventStore, identity = identityFor(1, 1)) => ({
  identity, config: campaign, eventStore, leaseFor, ...services,
})

const journalEvents = async outputRoot => (await readFile(join(outputRoot, 'events.jsonl'), 'utf8'))
  .trim().split('\n').filter(Boolean).map(line => JSON.parse(line))

afterEach(() => Promise.all(temps.splice(0).map(root => rm(root, { recursive: true, force: true }))))

describe('replay bind', () => {
  it('copies the six generator files, verifies, writes the pointer lock and binding, and journals both stages', async () => {
    const ctx = await openCampaign()
    await writeLiveRun(ctx.liveMainRoot, { trial: 1, attempt: 1 })
    const result = await ctx.services.bindReplay(bindArgs(ctx.services, ctx.eventStore))
    const attemptRoot = join(ctx.outputRoot, 'trials', CASE, 'unified', 'trial-1', 'attempt-1')
    const generatorDir = join(attemptRoot, 'generator')
    const bindingPath = join(attemptRoot, 'generator-binding.json')
    const lockPath = join(ctx.outputRoot, 'inputs.lock.json')
    const bindingBytes = await readFile(bindingPath)
    const binding = JSON.parse(bindingBytes.toString('utf8'))
    const events = await journalEvents(ctx.outputRoot)
    const expectedLock = buildReplayPointerLock(sourceLock, campaign.id)

    expect(result).toMatchObject({ status: 'GENERATOR_COMPLETE', text: 'GENERATOR_COMPLETE' })
    await expect(readFile(join(generatorDir, 'qa_plan_final.md'), 'utf8')).resolves.toBe('# plan\n')
    for (const name of ['run.json', 'task.json', 'source_snapshot.json', 'run_report.json', 'trace.jsonl']) {
      expect(await exists(join(generatorDir, name))).toBe(true)
    }
    expect(JSON.parse(await readFile(lockPath, 'utf8'))).toEqual(expectedLock)
    expect(binding.ok).toBe(true)
    expect(binding.identity).toEqual({ campaign: campaign.id, case_id: CASE, lane: 'unified', trial: 1, attempt: 1 })
    expect(Object.keys(binding.sources)).toEqual(['plan', 'input_lock', 'run', 'task', 'source_snapshot', 'run_report', 'trace'])
    expect(binding.sources.plan.path).toBe(join(generatorDir, 'qa_plan_final.md'))
    expect(binding.sources.input_lock.path).toBe(lockPath)
    expect(binding.sources.input_lock.digest).toBe(sha256(await readFile(lockPath)))
    expect(bindingBytes.toString('utf8')).not.toContain(LIVE_SKILL)
    expect(await exists(join(attemptRoot, 'qpo-binding.json'))).toBe(false)
    expect(await exists(join(attemptRoot, 'qpo'))).toBe(false)
    expect(events.map(event => event.type)).toEqual(['generator_bound', 'generator_completed'])
    expect(events[0].event_id).toBe(`generator_bound-${CASE}-unified-1-1`)
    expect(events[1].event_id).toBe(`generator_completed-${CASE}-unified-1-1`)
    expect(events[0].identity).toMatchObject({ case_id: CASE, lane: 'unified', trial: 1, attempt: 1 })
    expect(events[0].binding_digest).toBe(sha256(bindingBytes))
    expect(events[1].binding_digest).toBe(sha256(bindingBytes))
    expect(SHA.test(events[0].binding_digest)).toBe(true)
  })

  it('writes the pointer lock on first bind and requires the same bytes on a later attempt', async () => {
    const ctx = await openCampaign()
    await writeLiveRun(ctx.liveMainRoot, { trial: 1, attempt: 1 })
    await writeLiveRun(ctx.liveMainRoot, { trial: 1, attempt: 2 })
    await ctx.services.bindReplay(bindArgs(ctx.services, ctx.eventStore, identityFor(1, 1)))
    const lockPath = join(ctx.outputRoot, 'inputs.lock.json')
    const firstBytes = await readFile(lockPath)
    await ctx.services.bindReplay(bindArgs(ctx.services, ctx.eventStore, identityFor(1, 2)))
    expect(Buffer.from(await readFile(lockPath)).equals(firstBytes)).toBe(true)
    await writeFile(lockPath, Buffer.from('{"tampered":true}\n'))
    await writeLiveRun(ctx.liveMainRoot, { trial: 2, attempt: 1 })
    await expect(ctx.services.bindReplay(bindArgs(ctx.services, ctx.eventStore, identityFor(2, 1)))).rejects.toThrow(/REPLAY_POINTER_LOCK|lock bytes/i)
  })

  it('refuses bind when the Trial is operator_closed', async () => {
    const ctx = await openCampaign()
    await writeLiveRun(ctx.liveMainRoot, { trial: 1, attempt: 1 })
    await ctx.services.operatorClose({ identity: { case_id: CASE, lane: 'unified', trial: 1 }, eventStore: ctx.eventStore })
    await expect(ctx.services.bindReplay(bindArgs(ctx.services, ctx.eventStore))).rejects.toThrow(/operator closed/i)
    expect(await exists(join(ctx.outputRoot, 'trials', CASE, 'unified', 'trial-1', 'attempt-1', 'generator-binding.json'))).toBe(false)
  })

  it('refuses bind when that five-tuple is already bound', async () => {
    const ctx = await openCampaign()
    await writeLiveRun(ctx.liveMainRoot, { trial: 1, attempt: 1 })
    await ctx.services.bindReplay(bindArgs(ctx.services, ctx.eventStore))
    await expect(ctx.services.bindReplay(bindArgs(ctx.services, ctx.eventStore))).rejects.toThrow(/already bound/i)
  })

  it('refuses a missing live run dir or required live file before journaling', async () => {
    const ctx = await openCampaign()
    await expect(ctx.services.bindReplay(bindArgs(ctx.services, ctx.eventStore))).rejects.toThrow(/live run dir missing/i)
    const liveDir = await writeLiveRun(ctx.liveMainRoot, { trial: 1, attempt: 1 })
    await rm(join(liveDir, 'qa_plan_final.md'))
    await expect(ctx.services.bindReplay(bindArgs(ctx.services, ctx.eventStore))).rejects.toThrow(/qa_plan_final\.md/i)
    expect(await journalEvents(ctx.outputRoot)).toEqual([])
  })

  it('does not write the binding or journal when verifyRun fails', async () => {
    const ctx = await openCampaign()
    await writeLiveRun(ctx.liveMainRoot, { trial: 1, attempt: 1, experiment: false })
    await expect(ctx.services.bindReplay(bindArgs(ctx.services, ctx.eventStore))).rejects.toThrow(/verifyRun/i)
    const attemptRoot = join(ctx.outputRoot, 'trials', CASE, 'unified', 'trial-1', 'attempt-1')
    expect(await exists(join(attemptRoot, 'generator-binding.json'))).toBe(false)
    expect(await exists(join(ctx.outputRoot, 'inputs.lock.json'))).toBe(false)
    expect(await journalEvents(ctx.outputRoot)).toEqual([])
  })

  it('dispatches bind through createCampaignCli so a forgotten dispatch cannot hide', async () => {
    const ctx = await openCampaign()
    await writeLiveRun(ctx.liveMainRoot, { trial: 1, attempt: 1 })
    const cli = createCampaignCli({
      readConfig: async () => campaign,
      parseArgs: parseCampaignArgs,
      mode: 'fixture',
      services: ctx.services,
      eventStore: ctx.eventStore,
      leaseFor,
    })
    const result = await cli.execute(['bind', '--campaign', campaign.id, '--case', CASE, '--lane', 'unified', '--trial', '1', '--attempt', '1'])
    expect(result).toMatchObject({ status: 'GENERATOR_COMPLETE' })
    const binding = JSON.parse(await readFile(join(ctx.outputRoot, 'trials', CASE, 'unified', 'trial-1', 'attempt-1', 'generator-binding.json'), 'utf8'))
    expect(JSON.stringify(binding)).not.toContain(LIVE_SKILL)
    expect(binding.sources.plan.path).toContain(`${join('trials', CASE, 'unified', 'trial-1', 'attempt-1', 'generator')}`)
    expect(await journalEvents(ctx.outputRoot).then(events => events.map(event => event.type))).toEqual(['generator_bound', 'generator_completed'])
  })
})
