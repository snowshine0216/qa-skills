import { appendFile, copyFile, mkdir, mkdtemp, open, readFile, rename, rm, truncate, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createCampaignCli } from '../../lib/campaign/campaignCli.mjs'
import { parseCampaignArgs } from '../../lib/campaign/cliArgs.mjs'
import { createEventStore } from '../../lib/campaign/eventStore.mjs'
import { createFilesystemProjectionLock } from '../../lib/campaign/projectionLock.mjs'
import { createReplayServices, liveReplayRunDir } from '../../lib/campaign/replayBind.mjs'

const CASE = 'BCVE-6124'
const SOURCE_SHA = 'a'.repeat(64)
const TEMPLATE_SHA = '7900a598e3ad481ff778be8ead61808513fa5a460f6db3741b28cf2ab1f8e3a2'
const temps = []
const json = value => `${JSON.stringify(value, null, 2)}\n`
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
  files: [],
})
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

const writeLiveRun = async (liveMainRoot, attempt) => {
  const liveDir = liveReplayRunDir({ liveMainRoot, caseId: CASE, trial: 1, attempt })
  await mkdir(liveDir, { recursive: true })
  await writeFile(join(liveDir, 'qa_plan_final.md'), '# plan\n')
  await writeJson(join(liveDir, 'run.json'), { experiment: { source_snapshot_sha256: SOURCE_SHA, template_sha256: TEMPLATE_SHA, subagent_calls_used: 1 } })
  await writeJson(join(liveDir, 'task.json'), { dynamic_state: { calls: [{ action: 'draft' }], validation: { blocking_gaps: [] } } })
  await writeJson(join(liveDir, 'source_snapshot.json'), { sha256: SOURCE_SHA })
  await writeJson(join(liveDir, 'run_report.json'), { experiment: { source_snapshot_sha256: SOURCE_SHA } })
  await writeFile(join(liveDir, 'trace.jsonl'), `${JSON.stringify({ kind: 'llm', lifecycle: 'completed', call_id: 'draft-1', tokens: { measurable: true }, token_source: 'exact' })}\n`)
}

const openCampaign = async () => {
  const liveMainRoot = await scratch('qpo-v5-replay-close-live-')
  const outputRoot = await scratch('qpo-v5-replay-close-campaign-')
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

const journalEvents = async outputRoot => (await readFile(join(outputRoot, 'events.jsonl'), 'utf8'))
  .trim().split('\n').filter(Boolean).map(line => JSON.parse(line))

afterEach(() => Promise.all(temps.splice(0).map(root => rm(root, { recursive: true, force: true }))))

describe('replay operator-close', () => {
  it('appends operator_closed with a trial identity that has no attempt key', async () => {
    const ctx = await openCampaign()
    const result = await ctx.services.operatorClose({
      identity: { case_id: CASE, lane: 'unified', trial: 1 },
      eventStore: ctx.eventStore,
    })
    const events = await journalEvents(ctx.outputRoot)
    expect(result).toMatchObject({ status: 'OPERATOR_CLOSED', text: 'OPERATOR_CLOSED' })
    expect(events).toHaveLength(1)
    expect(events[0].type).toBe('operator_closed')
    expect(events[0].event_id).toBe(`operator_closed-${CASE}-unified-1`)
    expect(events[0].identity).toEqual({ case_id: CASE, lane: 'unified', trial: 1 })
    expect(Object.hasOwn(events[0].identity, 'attempt')).toBe(false)
  })

  it('refuses a later bind of attempt 1 or 2 after operator-close', async () => {
    const ctx = await openCampaign()
    await ctx.services.operatorClose({ identity: { case_id: CASE, lane: 'unified', trial: 1 }, eventStore: ctx.eventStore })
    await writeLiveRun(ctx.liveMainRoot, 1)
    await writeLiveRun(ctx.liveMainRoot, 2)
    const bind = attempt => ctx.services.bindReplay({
      identity: { campaign: campaign.id, case_id: CASE, lane: 'unified', trial: 1, attempt },
      config: campaign,
      eventStore: ctx.eventStore,
      leaseFor,
    })
    await expect(bind(1)).rejects.toThrow(/operator closed/i)
    await expect(bind(2)).rejects.toThrow(/operator closed/i)
  })

  it('allows operator-close with no prior generate', async () => {
    const ctx = await openCampaign()
    await expect(ctx.eventStore.replay()).resolves.toEqual({ attempts: {} })
    await expect(ctx.services.operatorClose({
      identity: { case_id: CASE, lane: 'unified', trial: 2 },
      eventStore: ctx.eventStore,
    })).resolves.toMatchObject({ status: 'OPERATOR_CLOSED' })
    const state = await ctx.eventStore.replay()
    expect(state.trials[`${CASE}/unified/2`].stage).toBe('operator_closed')
    expect(state.attempts).toEqual({})
  })

  it('dispatches operator-close through createCampaignCli with no --attempt', async () => {
    const ctx = await openCampaign()
    const cli = createCampaignCli({
      readConfig: async () => campaign,
      parseArgs: parseCampaignArgs,
      mode: 'fixture',
      services: ctx.services,
      eventStore: ctx.eventStore,
      leaseFor,
    })
    const result = await cli.execute(['operator-close', '--campaign', campaign.id, '--case', CASE, '--lane', 'unified', '--trial', '1'])
    expect(result).toMatchObject({ status: 'OPERATOR_CLOSED' })
    const events = await journalEvents(ctx.outputRoot)
    expect(events[0].type).toBe('operator_closed')
    expect(Object.hasOwn(events[0].identity, 'attempt')).toBe(false)
  })
})
