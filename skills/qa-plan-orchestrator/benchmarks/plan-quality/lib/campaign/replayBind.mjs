import { execFile as execFileCallback } from 'node:child_process'
import { createHash } from 'node:crypto'
import { access, copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { promisify } from 'node:util'
import { runDirFor } from '../../../../../../lib/run-trace/layout.mjs'
import { SKILL, runIdFor } from '../../../dynamic-template-v5/lib/runContext.mjs'
import { verifyRun } from '../../../dynamic-template-v5/lib/verification.mjs'
import { campaignPaths } from './campaignPaths.mjs'
import { closeReplayTrial } from './replayOperatorClose.mjs'
import { ensureReplayPointerLock } from './replayPointerLock.mjs'

const execFile = promisify(execFileCallback)
const TEMPLATE_SHA = '7900a598e3ad481ff778be8ead61808513fa5a460f6db3741b28cf2ab1f8e3a2'
const GENERATOR_FILES = Object.freeze(['qa_plan_final.md', 'run.json', 'task.json', 'source_snapshot.json', 'run_report.json', 'trace.jsonl'])
const SOURCE_LOCK = 'skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/golden-backtest-v1/inputs.lock.json'
const failure = message => { throw new Error(`REPLAY_BIND: ${message}`) }
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex')
const exists = path => access(path).then(() => true, () => false)
const readJson = path => readFile(path, 'utf8').then(JSON.parse)
const attemptKey = identity => `${identity.case_id}/${identity.lane}/${identity.trial}/${identity.attempt}`
const trialKey = identity => `${identity.case_id}/${identity.lane}/${identity.trial}`
const requireFn = (value, name) => {
  if (typeof value !== 'function') failure(`${name} trusted boundary is required`)
  return value
}

export const liveReplayRunDir = ({ liveMainRoot, caseId, trial, attempt }) => (
  runDirFor(liveMainRoot, SKILL, caseId, runIdFor(`replay-${caseId}-t${trial}-a${attempt}`))
)

export const createReplayServices = (deps = {}) => Object.freeze({
  bindReplay: args => bindReplayAttempt({ ...deps, ...args }),
  operatorClose: args => closeReplayTrial({ ...deps, ...args }),
})

const requireV5 = config => {
  if (config?.modelPolicy?.generator !== 'dynamic-template-v5') failure('requires modelPolicy.generator dynamic-template-v5')
}

export const dispatchReplayCampaignCommand = async ({ parsed, config, services, eventStore, leaseFor }) => {
  if (parsed.command === 'bind') {
    requireV5(config)
    return requireFn(services.bindReplay, 'bindReplay')({
      identity: { campaign: config.id, ...parsed.identity }, config, eventStore, leaseFor,
    })
  }
  if (parsed.command === 'operator-close') {
    requireV5(config)
    return requireFn(services.operatorClose, 'operatorClose')({ identity: parsed.identity, eventStore })
  }
  return null
}

const resolveLiveMainRoot = async ({ liveMainRoot, repoRoot }) => {
  if (liveMainRoot) return liveMainRoot
  if (!repoRoot) failure('liveMainRoot or repoRoot is required')
  const { stdout } = await execFile('git', ['-C', repoRoot, 'rev-parse', '--path-format=absolute', '--git-common-dir'])
  return dirname(stdout.trim())
}

const defaultReadSourceLock = repoRoot => readJson(join(repoRoot, SOURCE_LOCK))

const refuseBind = async ({ identity, eventStore, liveDir }) => {
  const state = await eventStore.replay()
  if (state.trials?.[trialKey(identity)]) failure(`operator closed trial ${trialKey(identity)}`)
  if (state.attempts?.[attemptKey(identity)]) failure(`attempt ${attemptKey(identity)} already bound`)
  if (!await exists(liveDir)) failure(`live run dir missing: ${liveDir}`)
  const missing = (await Promise.all(GENERATOR_FILES.map(async name => await exists(join(liveDir, name)) ? null : name))).filter(Boolean)
  if (missing.length) failure(`live run missing ${missing.join(', ')}`)
}

const readReceiptSha = async ({ outputRoot, caseId }) => {
  const path = join(outputRoot, caseId, 'source-run.receipt.json')
  if (!await exists(path)) failure(`adapter receipt missing: ${path}`)
  const receipt = await readJson(path)
  if (!/^[0-9a-f]{64}$/.test(receipt?.sha256 ?? '')) failure('adapter receipt sha256 is required')
  return receipt.sha256
}

const copyGenerator = async (liveDir, generatorDir) => {
  await mkdir(generatorDir, { recursive: true })
  await Promise.all(GENERATOR_FILES.map(name => copyFile(join(liveDir, name), join(generatorDir, name))))
}

const sourceEntry = async path => Object.freeze({ path, digest: sha256(await readFile(path)) })

const writeBinding = async ({ identity, generatorDir, lockPath, attemptRoot }) => {
  const binding = {
    ok: true,
    identity: {
      campaign: identity.campaign, case_id: identity.case_id, lane: identity.lane, trial: identity.trial, attempt: identity.attempt,
    },
    sources: {
      plan: await sourceEntry(join(generatorDir, 'qa_plan_final.md')),
      input_lock: await sourceEntry(lockPath),
      run: await sourceEntry(join(generatorDir, 'run.json')),
      task: await sourceEntry(join(generatorDir, 'task.json')),
      source_snapshot: await sourceEntry(join(generatorDir, 'source_snapshot.json')),
      run_report: await sourceEntry(join(generatorDir, 'run_report.json')),
      trace: await sourceEntry(join(generatorDir, 'trace.jsonl')),
    },
  }
  const path = join(attemptRoot, 'generator-binding.json')
  const bytes = Buffer.from(`${JSON.stringify(binding, null, 2)}\n`)
  await writeFile(path, bytes, { flag: 'wx' })
  return Object.freeze({ path, digest: sha256(bytes) })
}

const journalGenerator = async ({ eventStore, identity, digest }) => {
  const eventIdentity = {
    campaign: identity.campaign, case_id: identity.case_id, lane: identity.lane, trial: identity.trial, attempt: identity.attempt,
  }
  const suffix = `${identity.case_id}-${identity.lane}-${identity.trial}-${identity.attempt}`
  await eventStore.append({ event_id: `generator_bound-${suffix}`, type: 'generator_bound', identity: eventIdentity, binding_digest: digest })
  await eventStore.append({ event_id: `generator_completed-${suffix}`, type: 'generator_completed', identity: eventIdentity, binding_digest: digest })
}

const withAttemptLease = async (leaseFor, identity, work) => {
  const lease = await requireFn(leaseFor, 'leaseFor')(identity)
  if (!lease || typeof lease.acquire !== 'function' || typeof lease.release !== 'function') failure('attempt-qualified lease is required')
  await lease.acquire({ identity })
  try { return await work() } finally {
    try { await lease.release() } catch (error) {
      if (typeof lease.abort !== 'function') throw error
      await lease.abort()
    }
  }
}

export const bindReplayAttempt = async ({
  identity, config, eventStore, leaseFor, outputRoot, repoRoot, liveMainRoot, readSourceLock,
}) => {
  if (!outputRoot) failure('outputRoot is required')
  if (!eventStore || typeof eventStore.replay !== 'function' || typeof eventStore.append !== 'function') failure('event store is required')
  return withAttemptLease(leaseFor, identity, async () => {
    const liveDir = liveReplayRunDir({
      liveMainRoot: await resolveLiveMainRoot({ liveMainRoot, repoRoot }),
      caseId: identity.case_id, trial: identity.trial, attempt: identity.attempt,
    })
    await refuseBind({ identity, eventStore, liveDir })
    const expectedSourceSha = await readReceiptSha({ outputRoot, caseId: identity.case_id })
    const attemptRoot = campaignPaths(outputRoot, identity).trial
    const generatorDir = join(attemptRoot, 'generator')
    await copyGenerator(liveDir, generatorDir)
    const verified = await verifyRun(generatorDir, { expectedSourceSha, expectedTemplateSha: TEMPLATE_SHA })
    if (verified?.ok !== true) failure(`verifyRun failed: ${(verified?.violations ?? []).join('; ')}`)
    const lock = await ensureReplayPointerLock({
      outputRoot, campaignId: identity.campaign ?? config?.id,
      readSourceLock: readSourceLock ?? (() => defaultReadSourceLock(repoRoot)),
    })
    const issued = await writeBinding({ identity, generatorDir, lockPath: lock.path, attemptRoot })
    await journalGenerator({ eventStore, identity, digest: issued.digest })
    return Object.freeze({ status: 'GENERATOR_COMPLETE', text: 'GENERATOR_COMPLETE', identity, binding_digest: issued.digest, binding_path: issued.path })
  })
}
