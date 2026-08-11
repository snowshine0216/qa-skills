import { createHash } from 'node:crypto'
import * as fs from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createCampaignCli } from '../../lib/campaign/campaignCli.mjs'
import { createEventStore } from '../../lib/campaign/eventStore.mjs'
import { createOperatorDecisionReader } from '../../lib/campaign/operatorDecision.mjs'

const identity = { case_id: 'BCVE-6124', lane: 'cutoff_clean', trial: 1, attempt: 1 }
const digest = 'a'.repeat(64)
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const roots = []
const key = 'BCVE-6124/cutoff_clean/1/1'

afterEach(() => Promise.all(roots.splice(0).map(root => fs.rm(root, { recursive: true, force: true }))))

describe('campaign bound recovery', () => {
  it('catches the production break where a hard kill after authorization cannot resume the same persisted QPO run', async () => {
    const calls = []
    const parentReceiptPath = '/attempt/parent-receipt.json'
    const cli = createCampaignCli({ mode: 'live', readConfig: async () => ({ id: 'golden-backtest-v1' }), parseArgs: () => ({ command: 'resume', campaign: 'golden-backtest-v1', identity, parentReceiptPath }), eventStore: { replay: async () => ({ attempts: { [key]: { stage: 'qpo_running', qpo_run_id: '/attempt/qpo', receipt_digest: digest } } }), append: async () => {} }, leaseFor: () => ({ acquire: async () => {}, release: async () => {} }), services: { resumeQpo: async ({ resumeIdentity, parentReceiptPath: received }) => { calls.push({ ...resumeIdentity, parentReceiptPath: received }); return { state: 'paused', qpo_run_id: '/attempt/qpo' } } } })
    await expect(cli.execute([])).resolves.toMatchObject({ status: 'QPO_PAUSED' })
    expect(calls).toEqual([expect.objectContaining({ ...identity, parentReceiptPath })])
  })

  it('revalidates persisted authorization on every retry and carries its digest through binding', async () => {
    const events = []; const reads = []
    const cli = createCampaignCli({
      mode: 'live', readConfig: async () => ({ id: 'golden-backtest-v1' }), parseArgs: () => ({ command: 'resume', campaign: 'golden-backtest-v1', identity, parentReceiptPath: '/attempt/parent-receipt.json', operatorDecisionReceipt: '/attempt/authorization.json' }),
      eventStore: { replay: async () => ({ attempts: { [key]: { stage: 'qpo_authorized', qpo_run_id: '/attempt/qpo', receipt_digest: digest, authorization_halted_event_id: 'halted-event' } } }), append: async event => events.push(event) },
      leaseFor: () => ({ acquire: async () => {}, release: async () => {} }),
      services: {
        readResumeAuthorization: async value => { reads.push(value); return { receipt_digest: digest } },
        resumeQpo: async () => ({ state: 'completed' }), bindQpo: async () => ({ ok: true, binding_digest: 'b'.repeat(64) }), verifyBinding: async () => ({ ok: true }),
      },
    })

    await expect(cli.execute([])).resolves.toMatchObject({ status: 'QPO_TRIAL_COMPLETE' })
    expect(reads).toEqual([expect.objectContaining({ qpoRunId: '/attempt/qpo', haltedEventId: 'halted-event', receiptPath: '/attempt/authorization.json' })])
    expect(events.filter(row => ['qpo_bound', 'qpo_completed'].includes(row.type))).toEqual([
      expect.objectContaining({ type: 'qpo_bound', receipt_digest: digest }),
      expect.objectContaining({ type: 'qpo_completed', receipt_digest: digest }),
    ])
  })

  it('recovers a legacy paused run coordinate before reading its replacement authorization receipt', async () => {
    const events = []; const calls = []
    const cli = createCampaignCli({
      mode: 'live', readConfig: async () => ({ id: 'golden-backtest-v1' }), parseArgs: () => ({ command: 'resume', campaign: 'golden-backtest-v1', identity, parentReceiptPath: '/attempt/parent-receipt.json', operatorDecisionReceipt: '/output/trials/BCVE-6124/cutoff_clean/trial-1/attempt-1/qpo/operator-decisions/legacy-pause.json' }),
      eventStore: { replay: async () => ({ attempts: { [key]: { stage: 'qpo_paused', lastEventId: 'legacy-pause' } } }), append: async event => events.push(event) },
      leaseFor: () => ({ acquire: async () => {}, release: async () => {} }),
      services: {
        resolveQpoRunId: async value => { calls.push(['resolve', value]); return '/output/trials/BCVE-6124/cutoff_clean/trial-1/attempt-1/qpo' },
        readResumeAuthorization: async value => {
          calls.push(['read', value])
          if (value.haltedEventId !== 'legacy-pause' || value.receiptPath !== '/output/trials/BCVE-6124/cutoff_clean/trial-1/attempt-1/qpo/operator-decisions/legacy-pause.json') throw new Error('receipt must bind the existing pause event')
          return { receipt_digest: digest }
        },
        resumeQpo: async () => ({ state: 'completed' }), bindQpo: async () => ({ ok: true, binding_digest: 'b'.repeat(64) }), verifyBinding: async () => ({ ok: true }),
      },
    })

    await expect(cli.execute([])).resolves.toMatchObject({ status: 'QPO_TRIAL_COMPLETE' })
    expect(events[0]).toMatchObject({ type: 'qpo_resume_authorized', qpo_run_id: '/output/trials/BCVE-6124/cutoff_clean/trial-1/attempt-1/qpo', halted_event_id: 'legacy-pause' })
    expect(calls).toEqual([
      ['resolve', { identity: { campaign: 'golden-backtest-v1', ...identity } }],
      ['read', expect.objectContaining({ qpoRunId: '/output/trials/BCVE-6124/cutoff_clean/trial-1/attempt-1/qpo', haltedEventId: 'legacy-pause' })],
    ])
  })

  it('finishes a bound attempt without invoking QPO', async () => {
    const calls = []; const events = []
    const cli = createCampaignCli({ mode: 'fixture', readConfig: async () => ({ id: 'golden-backtest-v1' }), parseArgs: () => ({ command: 'resume', campaign: 'golden-backtest-v1', identity }), eventStore: { replay: async () => ({ attempts: { 'BCVE-6124/cutoff_clean/1/1': { stage: 'qpo_bound', binding_digest: digest } } }), append: async event => events.push(event) }, leaseFor: () => ({ acquire: async () => {}, release: async () => {} }), services: { runQpo: async () => { calls.push('run') }, resumeQpo: async () => { calls.push('resume') }, verifyBinding: async () => ({ ok: true }), disposeBoundWorkspace: async () => ({ disposed: true }) } })
    await expect(cli.execute([])).resolves.toMatchObject({ status: 'QPO_TRIAL_COMPLETE' })
    expect(calls).toEqual([])
    expect(events.map(event => event.type)).toEqual(['qpo_completed'])
  })

  it('persists a real adjudicated relay halt, then only resumes after a current operator receipt', async () => {
    const root = await fs.realpath(await fs.mkdtemp(join(tmpdir(), 'campaign-recovery-'))); roots.push(root)
    await fs.writeFile(join(root, 'events.jsonl'), '')
    const store = createEventStore({ fs, root, now: () => '2026-08-09T00:00:00.000Z', withProjectionLock: async work => work(), uniqueToken: () => `recovery-${Math.random()}` })
    let ordinal = 0; const eventId = ({ type }) => `${type}-event-${++ordinal}`
    const qpoRunId = join(root, 'qpo')
    await store.append({ event_id: 'attempt-started', type: 'attempt_started', identity })
    await store.append({ event_id: 'paused-event', type: 'qpo_paused', identity, reason: 'spawn manifest' })
    const leaseFor = () => ({ acquire: async () => {}, release: async () => {} })
    const haltedCli = createCampaignCli({ mode: 'live', readConfig: async () => ({ id: 'golden-backtest-v1' }), parseArgs: () => ({ command: 'resume', campaign: 'golden-backtest-v1', identity, parentReceiptPath: '/attempt/parent-receipt.json' }), eventStore: store, leaseFor, eventId, services: { resolveQpoRunId: async () => qpoRunId, readResumeAuthorization: async () => ({ receipt_digest: digest }), resumeQpo: async () => ({ state: 'halted', reason: 'confirmed_not_dispatched', claim_digest: 'b'.repeat(64), qpo_run_id: qpoRunId }) } })
    await expect(haltedCli.execute([])).resolves.toMatchObject({ status: 'QPO_HALTED' })
    expect((await store.replay()).attempts[key]).toMatchObject({ stage: 'qpo_halted' })

    const haltedEventId = (await store.replay()).attempts[key].lastEventId
    const artifactPath = join(qpoRunId, 'operator-decisions', 'decision.md'); const receiptPath = join(qpoRunId, 'operator-decisions', `${haltedEventId}.json`)
    await fs.mkdir(join(qpoRunId, 'operator-decisions'), { recursive: true }); await fs.writeFile(artifactPath, 'retry authorized')
    const receipt = { schema_version: 1, issuer: 'plan-quality-parent-operator-boundary', status: 'authorized', identity: { campaign: 'golden-backtest-v1', ...identity }, qpo_run_id: qpoRunId, halted_event_id: haltedEventId, no_replace: true, operator_id: 'operator', authority_source: 'incident', decided_at: '2026-08-09T00:00:00.000Z', decision_artifact: { path: artifactPath, digest: sha(await fs.readFile(artifactPath)) } }
    await fs.writeFile(receiptPath, JSON.stringify(receipt))
    const reader = createOperatorDecisionReader({ fs, hashBytes: sha, validateOperatorDecisionReceipt: async value => ({ ok: value.issuer === 'plan-quality-parent-operator-boundary' }) })
    const resumeQpo = vi.fn(async () => ({ state: 'completed' }))
    const completeCli = createCampaignCli({ mode: 'live', readConfig: async () => ({ id: 'golden-backtest-v1' }), parseArgs: () => ({ command: 'resume', campaign: 'golden-backtest-v1', identity, parentReceiptPath: '/attempt/parent-receipt.json', operatorDecisionReceipt: receiptPath }), eventStore: store, leaseFor, eventId, services: { readResumeAuthorization: reader.readResumeAuthorization, resumeQpo, bindQpo: async () => ({ ok: true, binding_digest: digest }), verifyBinding: async () => ({ ok: true }) } })
    await expect(completeCli.execute([])).resolves.toMatchObject({ status: 'QPO_TRIAL_COMPLETE' })
    expect(resumeQpo).toHaveBeenCalledOnce()
    expect((await store.replay()).attempts[key]).toMatchObject({ stage: 'qpo_completed' })
  })
})
