import { createHash } from 'node:crypto'
import { execFile, spawn } from 'node:child_process'
import { once } from 'node:events'
import { existsSync } from 'node:fs'
import {
  lstat, mkdir, mkdtemp, readFile, readdir, readlink, realpath, rename, rm, stat,
  symlink, unlink, writeFile,
} from 'node:fs/promises'
import { hostname, tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { promisify } from 'node:util'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { NODE_TIMEOUT_MS, SMALL_BINARY_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { commonDefinition } from './evaluationCaseDefinition.fixture.mjs'
import { definitionDigest } from '../lib/evaluationCaseDefinition.mjs'
import { stableStringify } from '../lib/suite.mjs'
import {
  createPromotionDecision,
  createPromotionPacket,
  decisionDigest,
  promotionDigest,
} from '../../../../../tools/knowledge-dashboard/lib/evaluationPromotionModel.mjs'
import { createPromotionDigest } from '../../../../../tools/knowledge-dashboard/lib/evaluationPromotionSchemas.mjs'
import {
  createEffectFromPacket,
  decisionEffectFromRecord,
} from '../../../../../tools/knowledge-dashboard/lib/evaluationPromotionPolicy.mjs'
import {
  requestEffect,
} from '../../../../../tools/knowledge-dashboard/lib/evaluationReplayModel.mjs'
import {
  suiteDefinitionBinding,
} from '../../../../../tools/knowledge-dashboard/lib/evaluationReplayInput.mjs'
import { createJourneyJournal } from '../../../../../tools/knowledge-dashboard/lib/journeyJournal.mjs'
import {
  createEvaluationPromotionApplyClaim,
  evaluationPromotionApplyIdentity,
} from '../lib/evaluationPromotionApplyClaim.mjs'
import {
  readEvaluationPromotionApplyAttemptEntries,
} from '../lib/evaluationPromotionApplyAttempt.mjs'
import { createEvaluationPromotionWorktreeFence } from '../lib/evaluationPromotionApplyFence.mjs'

const execute = promisify(execFile)
const roots = []
const digestBytes = value => `sha256:${createHash('sha256').update(value).digest('hex')}`
const promotionDigestFor = packet => packet.schema_version === 2 ? createPromotionDigest(packet) : promotionDigest(packet)
const targetFor = suite => `skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/cases/${suite}-retrieval.json`
const applyRoot = stateRoot => join(stateRoot, 'evaluation-promotion-applies')
const childApply = join(import.meta.dirname, 'helpers', 'applyEvaluationPromotionProcess.mjs')

let subject
beforeAll(async () => { subject = await import('../lib/evaluationPromotionApply.mjs').catch(() => ({})) })
const prepare = input => subject.prepareEvaluationPromotionApply
  ? subject.prepareEvaluationPromotionApply(input)
  : Promise.reject(new Error('prepareEvaluationPromotionApply is not implemented'))
const classify = (...args) => subject.classifyEvaluationPromotionTargetDigest
  ? subject.classifyEvaluationPromotionTargetDigest(...args)
  : 'not-implemented'
const apply = (input, options) => subject.applyEvaluationPromotion
  ? subject.applyEvaluationPromotion(input, options)
  : Promise.reject(new Error('applyEvaluationPromotion is not implemented'))

const git = async (root, ...args) => (await execute('git', args, {
  cwd: root, timeout: SMALL_BINARY_TIMEOUT_MS,
})).stdout.trim()
const definition = (caseId, query) => ({ ...commonDefinition(), case_id: caseId, query })
const replayJob = (draft, overrides = {}) => ({
  schema_version: 2,
  run_id: `eval-${draft.target_suite}-apply`,
  request_id: '11111111-1111-4111-8111-111111111111',
  definition_origin: 'draft',
  case_id: draft.case_id,
  draft_id: draft.draft_id,
  suite: draft.target_suite,
  definition_digest: draft.definition_digest,
  ...(draft.base_case_id ? { base_case_id: draft.base_case_id, base_case_digest: draft.base_case_digest } : {}),
  status: 'completed', retryable: false, percent: 100, progress: [],
  output_path: `/untrusted/evaluation/${`eval-${draft.target_suite}-apply`}`,
  retry_of: null, created_at: '2026-08-06T01:00:00.000Z',
  updated_at: '2026-08-06T01:01:00.000Z', ended_at: '2026-08-06T01:01:00.000Z',
  error: null, result_digest: `sha256:${'a'.repeat(64)}`, passed: true,
  case_count: 1, mutation_count: 0, network_attempts: 0,
  ...overrides,
})
const replayManifest = (draft, replay) => ({
  schema_version: 1, suite: draft.target_suite, definition_origin: 'draft',
  case_id: draft.case_id, draft_id: draft.draft_id, definition_digest: draft.definition_digest,
  suite_definition_binding: suiteDefinitionBinding(draft.target_suite, draft.definition_digest),
  ...(draft.base_case_id ? { base_case_id: draft.base_case_id, base_case_digest: draft.base_case_digest } : {}),
  source_snapshot_id: draft.definition.source_snapshot_id,
  knowledge_snapshot_id: draft.definition.knowledge_snapshot_id,
  runner_version: 'knowledge-corpus-v1', request_id: replay.request_id,
  ...(replay.retry_of ? { retry_of: replay.retry_of } : {}),
})
const replayResult = (draft, replay) => ({
  schema_version: 1, suite: draft.target_suite, offline: true,
  definition_digest: draft.definition_digest,
  suites: [{ suite: draft.target_suite, summary: { failed: 0 }, cases: [{ case_id: draft.case_id, passed: true }] }],
  mutations: [], network_attempts: [], passed: true, definition_origin: 'draft',
  draft_id: draft.draft_id,
  ...(draft.base_case_digest ? { base_case_digest: draft.base_case_digest } : {}),
  request_id: replay.request_id,
  ...(replay.retry_of ? { retry_of: replay.retry_of } : {}),
})
const persistedDraft = ({ suite, base, proposed, kind = 'edit' }) => ({
  schema_version: 2, definition_schema_version: 1, draft_id: 'draft-apply', kind,
  case_id: proposed.case_id, target_suite: suite, definition: proposed,
  definition_digest: definitionDigest(proposed), enabled: false, application_state: 'not-enabled',
  completeness: 'complete', replay_eligibility: { eligible: true, refusal: null },
  actor: 'author', created_at: '2026-08-06T00:00:00.000Z',
  series_id: `${kind}:${suite}:${proposed.case_id}`,
  ...(kind === 'edit' ? { base_case_id: base.case_id, base_case_digest: definitionDigest(base) } : {}),
})

const saveReplayEvidence = async ({ stateRoot, evaluationRoot, draft, replay }) => {
  const runRoot = join(evaluationRoot, replay.run_id)
  const resultBytes = stableStringify(replayResult(draft, replay))
  const paths = {
    replay: join(stateRoot, `evaluation-replays/jobs/${replay.run_id}.json`),
    replayRequest: join(stateRoot, `evaluation-replays/requests/${replay.request_id}.json`),
    manifest: join(runRoot, 'input/manifest.json'),
    definition: join(runRoot, 'input/definition.json'),
    result: join(runRoot, 'result.json'),
    resultDigest: join(runRoot, 'result-digest.txt'),
  }
  await Promise.all(Object.values(paths).map(path => mkdir(dirname(path), { recursive: true })))
  await Promise.all([
    writeFile(paths.replay, `${JSON.stringify(replay, null, 2)}\n`),
    writeFile(paths.replayRequest, `${JSON.stringify({
      schema_version: 1, request_id: replay.request_id,
      effect: requestEffect(replay), run_id: replay.run_id,
    }, null, 2)}\n`),
    writeFile(paths.manifest, `${JSON.stringify(replayManifest(draft, replay), null, 2)}\n`),
    writeFile(paths.definition, `${JSON.stringify(draft.definition, null, 2)}\n`),
    writeFile(paths.result, resultBytes),
    writeFile(paths.resultDigest, `${replay.result_digest}\n`),
  ])
  return paths
}

const saveRecords = async ({ stateRoot, evaluationRoot, draft, replay, decision = 'approved', mutatePacket }) => {
  const request = { request_id: '22222222-2222-4222-8222-222222222222', actor: 'author' }
  const rawPacket = createPromotionPacket({
    promotionId: 'promotion-apply', request, draft,
    replays: [replay], governed: draft.kind === 'edit'
      ? { definition: draft.base_case_id ? JSON.parse(JSON.stringify(mutatePacket?.base ?? {})) : null }
      : null,
    createdAt: '2026-08-06T02:00:00.000Z',
  })
  const current = draft.kind === 'edit'
    ? { ...rawPacket, definition_delta: { ...rawPacket.definition_delta, current: mutatePacket?.base } }
    : rawPacket
  let packet = current.promotion_digest === promotionDigestFor(current)
    ? current
    : { ...current, promotion_digest: promotionDigestFor(current) }
  if (mutatePacket?.apply) packet = mutatePacket.apply(packet)
  const decisionRecord = decision === null ? null : createPromotionDecision({
    packet,
    request: {
      request_id: '33333333-3333-4333-8333-333333333333', decision,
      reviewer: 'reviewer', reason: decision === 'approved' ? null : 'not approved',
    },
    decidedAt: '2026-08-06T03:00:00.000Z',
  })
  const decisionPaths = decisionRecord ? {
    decision: join(stateRoot, 'evaluation-promotions/decisions/promotion-apply.jsonl'),
    decisionRequest: join(stateRoot, `evaluation-promotions/requests/${decisionRecord.request_id}.json`),
  } : {}
  const paths = {
    promotion: join(stateRoot, 'evaluation-promotions/promotions/promotion-apply.json'),
    creationRequest: join(stateRoot, `evaluation-promotions/requests/${packet.request_id}.json`),
    ...decisionPaths,
    draft: join(stateRoot, 'evaluation-drafts/draft-apply.json'),
    ...await saveReplayEvidence({ stateRoot, evaluationRoot, draft, replay }),
  }
  await Promise.all(Object.values(paths).map(path => mkdir(dirname(path), { recursive: true })))
  await Promise.all([
    writeFile(paths.promotion, `${JSON.stringify(packet, null, 2)}\n`),
    writeFile(paths.creationRequest, `${JSON.stringify({
      schema_version: 1, request_id: packet.request_id,
      effect: createEffectFromPacket(packet), promotion_id: packet.promotion_id,
    }, null, 2)}\n`),
    writeFile(paths.draft, `${JSON.stringify(draft, null, 2)}\n`),
    ...(decisionRecord ? [
      writeFile(paths.decision, `${JSON.stringify(decisionRecord)}\n`),
      writeFile(paths.decisionRequest, `${JSON.stringify({
        schema_version: 1, request_id: decisionRecord.request_id,
        effect: decisionEffectFromRecord(decisionRecord), promotion_id: packet.promotion_id,
      }, null, 2)}\n`),
    ] : []),
  ])
  return { packet, decision: decisionRecord, paths }
}

const setup = async ({
  suite = 'phase0', kind = 'edit', branch = 'feature/apply', decision = 'approved', mutatePacket,
  serializeSuite = stableStringify,
} = {}) => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'evaluation-promotion-apply-')))
  roots.push(root)
  const repoRoot = join(root, 'repo')
  const stateRoot = join(root, 'state')
  const evaluationRoot = join(root, 'evaluation')
  await mkdir(repoRoot)
  await execute('git', ['init', '-q', '-b', branch], { cwd: repoRoot, timeout: SMALL_BINARY_TIMEOUT_MS })
  const base = definition(suite === 'phase0' ? 'P0-apply' : 'XF-apply', 'base query')
  const proposed = definition(base.case_id, 'promoted query')
  const draft = persistedDraft({ suite, base, proposed, kind })
  const runId = `eval-${draft.target_suite}-apply`
  const resultBytes = stableStringify(replayResult(draft, replayJob(draft)))
  const replay = replayJob(draft, {
    run_id: runId, output_path: join(evaluationRoot, runId), result_digest: digestBytes(resultBytes),
  })
  const targetFile = join(repoRoot, targetFor(suite))
  const other = definition(suite === 'phase0' ? 'P0-other' : 'XF-other', 'other query')
  const cases = kind === 'edit' ? [base, other] : [other]
  const originalBytes = serializeSuite({ schema_version: 1, suite, cases })
  await mkdir(dirname(targetFile), { recursive: true })
  await Promise.all([
    writeFile(targetFile, originalBytes),
    writeFile(join(repoRoot, targetFor(suite === 'phase0' ? 'phase45' : 'phase0')), stableStringify({
      schema_version: 1, suite: suite === 'phase0' ? 'phase45' : 'phase0', cases: [],
    })),
  ])
  await git(repoRoot, 'add', '.')
  await git(repoRoot, '-c', 'user.name=Test', '-c', 'user.email=test@example.com', 'commit', '-qm', 'fixture')
  const records = await saveRecords({
    stateRoot, evaluationRoot, draft, replay, decision, mutatePacket: { base, ...mutatePacket },
  })
  return {
    root, repoRoot, stateRoot, evaluationRoot, base, proposed, draft, replay,
    targetFile, originalBytes, ...records,
  }
}

const injectedRuntime = ({
  pid, processStart, host = 'test-host', observedStart = null, observedStarts = {}, alive = false,
}) => ({
  claimOptions: {
    host, pid, processStart,
    readProcessStart: async candidate => observedStarts[candidate] ?? (candidate === pid ? observedStart : null),
    processIsAlive: candidate => typeof alive === 'function' ? alive(candidate) : alive,
  },
})
const failAfter = (boundary, runtime) => ({
  ...runtime,
  afterBoundary: async observed => {
    if (observed === boundary) throw new Error(`injected failure after ${boundary}`)
  },
})
const stateFiles = async (stateRoot, kind) => {
  const root = join(applyRoot(stateRoot), kind)
  try { return (await readdir(root)).filter(name => !name.startsWith('.')).toSorted() } catch (error) {
    if (error.code === 'ENOENT') return []
    throw error
  }
}
const attemptEvents = async stateRoot => {
  const [name] = await stateFiles(stateRoot, 'attempts')
  if (!name) return []
  return (await readFile(join(applyRoot(stateRoot), 'attempts', name), 'utf8'))
    .trimEnd().split('\n').filter(Boolean).map(JSON.parse)
}
const stableValue = value => Array.isArray(value)
  ? `[${value.map(stableValue).join(',')}]`
  : value && typeof value === 'object'
    ? `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${stableValue(value[key])}`).join(',')}}`
    : JSON.stringify(value)
const attemptEventHash = value => `sha256:${createHash('sha256').update(stableValue(value)).digest('hex')}`
const rewriteAttemptEvents = async (fixture, transform) => {
  const [name] = await stateFiles(fixture.stateRoot, 'attempts')
  const root = join(applyRoot(fixture.stateRoot), 'attempts')
  const originalPath = join(root, name)
  const transformed = (await attemptEvents(fixture.stateRoot)).map(transform)
  const first = transformed[0]
  const identity = evaluationPromotionApplyIdentity({
    promotion_digest: first.promotion_digest,
    canonical_target_root: first.canonical_target_root,
    target_file: first.target_file,
  })
  let previousHash = null
  const rewritten = transformed.map(event => {
    const { event_hash: _eventHash, ...rest } = event
    const payload = {
      ...rest, attempt_id: identity.attempt_id,
      event_id: `${identity.attempt_id}:${event.phase}`, previous_hash: previousHash,
    }
    const event_hash = attemptEventHash(payload)
    previousHash = event_hash
    return { ...payload, event_hash }
  })
  const targetPath = join(root, `${identity.key}.jsonl`)
  if (targetPath !== originalPath) await unlink(originalPath)
  await writeFile(targetPath, `${rewritten.map(JSON.stringify).join('\n')}\n`)
}
const activityEvents = async stateRoot => {
  try {
    return (await readFile(join(stateRoot, 'journal/events.jsonl'), 'utf8'))
      .trimEnd().split('\n').filter(Boolean).map(JSON.parse)
  } catch (error) {
    if (error.code === 'ENOENT') return []
    throw error
  }
}
const snapshotTree = async root => {
  const names = (await readdir(root, { recursive: true })).toSorted()
  return Promise.all(names.map(async name => {
    const path = join(root, name)
    const entry = await lstat(path)
    if (entry.isSymbolicLink()) return [name, 'symlink', await readlink(path)]
    if (entry.isDirectory()) return [name, 'directory']
    return [name, 'file', (await readFile(path)).toString('base64')]
  }))
}
const waitForPath = path => expect.poll(() => existsSync(path), { timeout: NODE_TIMEOUT_MS }).toBe(true)
const spawnApply = (fixture, extraEnv = {}) => spawn(process.execPath, [
  childApply, fixture.stateRoot, 'promotion-apply', fixture.repoRoot,
], {
  env: { ...process.env, ...extraEnv }, stdio: ['ignore', 'pipe', 'pipe'],
  timeout: NODE_TIMEOUT_MS, killSignal: 'SIGKILL',
})
const childResult = async child => {
  const stdout = [], stderr = []
  child.stdout.on('data', bytes => stdout.push(bytes))
  child.stderr.on('data', bytes => stderr.push(bytes))
  const [code, signal] = await once(child, 'exit')
  const text = Buffer.concat(stdout).toString('utf8').trim()
  if (!text) throw new Error(`Apply child emitted no result (code ${code}, signal ${signal}): ${Buffer.concat(stderr)}`)
  return { code, signal, value: JSON.parse(text) }
}

afterEach(() => Promise.all(roots.splice(0).map(root => rm(root, { recursive: true, force: true }))))

describe('approved evaluation promotion apply preparation', () => {
  it('rejects a missing promotion creation request before creating apply state or changing governed bytes', async () => {
    const fixture = await setup()
    await unlink(fixture.paths.creationRequest)

    await expect(apply({
      stateRoot: fixture.stateRoot, promotionId: 'promotion-apply', repoRoot: fixture.repoRoot,
    })).rejects.toMatchObject({ code: 'INVALID_EVALUATION_INPUT' })
    expect(await readFile(fixture.targetFile, 'utf8')).toBe(fixture.originalBytes)
    expect(existsSync(applyRoot(fixture.stateRoot))).toBe(false)
    expect(await activityEvents(fixture.stateRoot)).toEqual([])
  })

  it.each([
    ['redirected decision request', async fixture => {
      const outside = join(fixture.root, 'redirected-decision-request.json')
      await writeFile(outside, await readFile(fixture.paths.decisionRequest))
      await unlink(fixture.paths.decisionRequest)
      await symlink(outside, fixture.paths.decisionRequest)
    }],
    ['malformed replay request', fixture => writeFile(fixture.paths.replayRequest, '{malformed')],
    ['tampered immutable input manifest', async fixture => {
      const manifest = JSON.parse(await readFile(fixture.paths.manifest, 'utf8'))
      await writeFile(fixture.paths.manifest, `${JSON.stringify({
        ...manifest, request_id: '44444444-4444-4444-8444-444444444444',
      })}\n`)
    }],
    ['tampered immutable input definition', async fixture => {
      const definition = JSON.parse(await readFile(fixture.paths.definition, 'utf8'))
      await writeFile(fixture.paths.definition, `${JSON.stringify({ ...definition, query: 'tampered query' })}\n`)
    }],
    ['tampered completed result', async fixture => {
      const result = JSON.parse(await readFile(fixture.paths.result, 'utf8'))
      await writeFile(fixture.paths.result, stableStringify({ ...result, passed: false }))
    }],
    ['malformed completed result digest', fixture => writeFile(fixture.paths.resultDigest, 'not-a-digest\n')],
  ])('rejects %s before any claim, attempt, Activity, target, or evidence mutation', async (_label, arrange) => {
    const fixture = await setup()
    await arrange(fixture)
    const beforeState = await snapshotTree(fixture.stateRoot)
    const beforeEvaluation = await snapshotTree(fixture.evaluationRoot)

    await expect(apply({
      stateRoot: fixture.stateRoot, promotionId: 'promotion-apply', repoRoot: fixture.repoRoot,
    })).rejects.toMatchObject({ code: 'INVALID_EVALUATION_INPUT' })
    expect(await readFile(fixture.targetFile, 'utf8')).toBe(fixture.originalBytes)
    expect(await snapshotTree(fixture.stateRoot)).toEqual(beforeState)
    expect(await snapshotTree(fixture.evaluationRoot)).toEqual(beforeEvaluation)
    expect(existsSync(applyRoot(fixture.stateRoot))).toBe(false)
    expect(await activityEvents(fixture.stateRoot)).toEqual([])
  })

  it('rejects a non-canonical state-root spelling through an intermediate symlink without mutation', async () => {
    const fixture = await setup()
    const alias = join(fixture.root, 'state-parent-link')
    await symlink(fixture.root, alias)

    await expect(prepare({
      stateRoot: join(alias, 'state'), promotionId: 'promotion-apply', repoRoot: fixture.repoRoot,
    })).rejects.toMatchObject({ code: 'INVALID_EVALUATION_INPUT' })
    expect(await readFile(fixture.targetFile, 'utf8')).toBe(fixture.originalBytes)
    expect(existsSync(applyRoot(fixture.stateRoot))).toBe(false)
  })

  it('prepares an immutable repeatable replacement without changing any persisted or governed bytes', async () => {
    const fixture = await setup()
    const before = await Promise.all([fixture.targetFile, ...Object.values(fixture.paths)].map(path => readFile(path, 'utf8')))

    const first = await prepare({
      stateRoot: fixture.stateRoot, promotionId: 'promotion-apply', repoRoot: fixture.repoRoot,
    })
    const second = await prepare({
      stateRoot: fixture.stateRoot, promotionId: 'promotion-apply', repoRoot: fixture.repoRoot,
    })

    const expectedBytes = stableStringify({
      schema_version: 1, suite: 'phase0', cases: [fixture.proposed, definition('P0-other', 'other query')],
    })
    expect(first).toEqual(second)
    expect(first).toMatchObject({
      promotion_id: 'promotion-apply', branch: 'feature/apply', target_file: fixture.targetFile,
      target_relative_file: targetFor('phase0'), base_digest: digestBytes(fixture.originalBytes),
      original_digest: digestBytes(fixture.originalBytes),
      promoted_definition_digest: definitionDigest(fixture.proposed),
      resulting_bytes: expectedBytes, resulting_digest: digestBytes(expectedBytes), digest_state: 'safe-to-apply',
    })
    expect(Object.isFrozen(first)).toBe(true)
    expect(await Promise.all([fixture.targetFile, ...Object.values(fixture.paths)].map(path => readFile(path, 'utf8')))).toEqual(before)
  })

  it('rejects packet fields outside the exact persisted envelope even when its semantic digest still matches', async () => {
    const fixture = await setup()
    const packet = JSON.parse(await readFile(fixture.paths.promotion, 'utf8'))
    await writeFile(fixture.paths.promotion, `${JSON.stringify({
      ...packet, state_root: '/forged/state', repo_root: '/forged/repository',
    })}\n`)

    await expect(prepare({
      stateRoot: fixture.stateRoot, promotionId: 'promotion-apply', repoRoot: fixture.repoRoot,
    })).rejects.toThrow(/packet.*field|envelope|unknown/i)
  })

  it('rejects a digest-valid decision field outside the exact persisted envelope', async () => {
    const fixture = await setup()
    const storedDecision = JSON.parse(await readFile(fixture.paths.decision, 'utf8'))
    const { decision_digest: _decisionDigest, ...decisionPayload } = storedDecision
    const extendedDecision = { ...decisionPayload, unexpected: true }
    await writeFile(fixture.paths.decision, `${JSON.stringify({
      ...extendedDecision, decision_digest: decisionDigest(extendedDecision),
    })}\n`)
    await expect(prepare({
      stateRoot: fixture.stateRoot, promotionId: 'promotion-apply', repoRoot: fixture.repoRoot,
    })).rejects.toThrow(/decision.*field|envelope|unknown/i)
  })

  it('rejects a digest-valid definition-delta field outside the exact persisted envelope', async () => {
    const fixture = await setup()
    const storedPacket = JSON.parse(await readFile(fixture.paths.promotion, 'utf8'))
    const changedPacket = {
      ...storedPacket, definition_delta: { ...storedPacket.definition_delta, unexpected: true },
    }
    const reboundPacket = { ...changedPacket, promotion_digest: promotionDigestFor(changedPacket) }
    await writeFile(fixture.paths.promotion, `${JSON.stringify(reboundPacket)}\n`)
    const oldDecision = JSON.parse(await readFile(fixture.paths.decision, 'utf8'))
    const { decision_digest: _oldDigest, ...oldDecisionPayload } = oldDecision
    const reboundDecision = { ...oldDecisionPayload, promotion_digest: reboundPacket.promotion_digest }
    await writeFile(fixture.paths.decision, `${JSON.stringify({
      ...reboundDecision, decision_digest: decisionDigest(reboundDecision),
    })}\n`)
    await expect(prepare({
      stateRoot: fixture.stateRoot, promotionId: 'promotion-apply', repoRoot: fixture.repoRoot,
    })).rejects.toThrow(/delta.*field|envelope|unknown/i)
  })

  it('rejects a field outside the exact governed suite envelope', async () => {
    const fixture = await setup()
    const suite = JSON.parse(await readFile(fixture.targetFile, 'utf8'))
    await writeFile(fixture.targetFile, stableStringify({ ...suite, unexpected: true }))
    await expect(prepare({
      stateRoot: fixture.stateRoot, promotionId: 'promotion-apply', repoRoot: fixture.repoRoot,
    })).rejects.toThrow(/suite.*field|envelope|unknown|malformed/i)
  })

  it.each([
    ['unknown field', replay => ({ ...replay, unexpected: true })],
    ['missing required field', replay => {
      const { retryable: _retryable, ...missing } = replay
      return missing
    }],
  ])('fully validates a non-latest replay with an %s', async (_label, tamper) => {
    const fixture = await setup()
    const validOlder = replayJob(fixture.draft, {
      run_id: 'eval-phase0-older', ended_at: '2026-08-06T00:30:00.000Z',
      output_path: join(fixture.evaluationRoot, 'eval-phase0-older'),
      result_digest: digestBytes(stableStringify(replayResult(fixture.draft, fixture.replay))),
    })
    const olderPaths = await saveReplayEvidence({
      stateRoot: fixture.stateRoot, evaluationRoot: fixture.evaluationRoot,
      draft: fixture.draft, replay: validOlder,
    })
    await writeFile(olderPaths.replay, `${JSON.stringify(tamper(validOlder))}\n`)
    const packet = JSON.parse(await readFile(fixture.paths.promotion, 'utf8'))
    const withOlder = { ...packet, replay_ids: ['eval-phase0-apply', 'eval-phase0-older'] }
    const reboundPacket = { ...withOlder, promotion_digest: promotionDigestFor(withOlder) }
    await writeFile(fixture.paths.promotion, `${JSON.stringify(reboundPacket)}\n`)
    const decision = JSON.parse(await readFile(fixture.paths.decision, 'utf8'))
    const { decision_digest: _storedDigest, ...decisionPayload } = decision
    const reboundDecision = { ...decisionPayload, promotion_digest: reboundPacket.promotion_digest }
    await writeFile(fixture.paths.decision, `${JSON.stringify({
      ...reboundDecision, decision_digest: decisionDigest(reboundDecision),
    })}\n`)

    await expect(prepare({
      stateRoot: fixture.stateRoot, promotionId: 'promotion-apply', repoRoot: fixture.repoRoot,
    })).rejects.toThrow(/replay.*field|envelope|schema|invalid/i)
  })

  it.each([
    ['proposed', null, /approved/i],
    ['rejected', 'rejected', /approved/i],
  ])('fails closed for a %s promotion', async (_label, decision, message) => {
    const fixture = await setup({ decision })
    await expect(prepare({ stateRoot: fixture.stateRoot, promotionId: 'promotion-apply', repoRoot: fixture.repoRoot }))
      .rejects.toThrow(message)
  })

  it('fails closed for legacy-incomplete, forged, and mismatched persisted relationships', async () => {
    const legacy = await setup()
    await writeFile(legacy.paths.draft, `${JSON.stringify({ schema_version: 1, draft_id: 'draft-apply' })}\n`)
    await expect(prepare({ stateRoot: legacy.stateRoot, promotionId: 'promotion-apply', repoRoot: legacy.repoRoot }))
      .rejects.toThrow(/draft|legacy|schema/i)

    const forged = await setup()
    const packet = JSON.parse(await readFile(forged.paths.promotion, 'utf8'))
    await writeFile(forged.paths.promotion, `${JSON.stringify({ ...packet, case_id: 'P0-forged' })}\n`)
    await expect(prepare({ stateRoot: forged.stateRoot, promotionId: 'promotion-apply', repoRoot: forged.repoRoot }))
      .rejects.toThrow(/digest|identity|invalid/i)

    const redirected = await setup()
    const original = JSON.parse(await readFile(redirected.paths.promotion, 'utf8'))
    const renamed = { ...original, promotion_id: 'promotion-other' }
    await writeFile(redirected.paths.promotion, `${JSON.stringify({
      ...renamed, promotion_digest: promotionDigestFor(renamed),
    })}\n`)
    await expect(prepare({ stateRoot: redirected.stateRoot, promotionId: 'promotion-apply', repoRoot: redirected.repoRoot }))
      .rejects.toThrow(/filename|promotion.*id|source/i)

    const mismatched = await setup()
    const replay = JSON.parse(await readFile(mismatched.paths.replay, 'utf8'))
    await writeFile(mismatched.paths.replay, `${JSON.stringify({ ...replay, draft_id: 'draft-other' })}\n`)
    await expect(prepare({ stateRoot: mismatched.stateRoot, promotionId: 'promotion-apply', repoRoot: mismatched.repoRoot }))
      .rejects.toThrow(/replay|draft|identity/i)
  }, 53000)

  it('rejects a digest-valid packet whose delta kind contradicts the exact persisted draft', async () => {
    const fixture = await setup({
      mutatePacket: {
        apply: packet => {
          const changed = { ...packet, definition_delta: { ...packet.definition_delta, kind: 'new' } }
          return { ...changed, promotion_digest: promotionDigestFor(changed) }
        },
      },
    })

    await expect(prepare({ stateRoot: fixture.stateRoot, promotionId: 'promotion-apply', repoRoot: fixture.repoRoot }))
      .rejects.toMatchObject({ code: 'INVALID_EVALUATION_INPUT' })
  })

  it.each([
    ['draft', packet => ({ ...packet, draft_id: '../escaped-draft' })],
    ['replay', packet => ({ ...packet, replay_ids: ['../escaped-replay'] })],
  ])('rejects an embedded slash-bearing %s ID before reading a derived path', async (label, mutate) => {
    const fixture = await setup({
      mutatePacket: {
        apply: packet => {
          const changed = mutate(packet)
          return { ...changed, promotion_digest: promotionDigestFor(changed) }
        },
      },
    })

    await expect(prepare({ stateRoot: fixture.stateRoot, promotionId: 'promotion-apply', repoRoot: fixture.repoRoot }))
      .rejects.toThrow(new RegExp(`${label}.*id.*invalid`, 'i'))
  })

  it('rejects negative replay evidence counters as malformed persisted evidence', async () => {
    const fixture = await setup()
    const replay = JSON.parse(await readFile(fixture.paths.replay, 'utf8'))
    await writeFile(fixture.paths.replay, `${JSON.stringify({ ...replay, mutation_count: -1 })}\n`)

    await expect(prepare({ stateRoot: fixture.stateRoot, promotionId: 'promotion-apply', repoRoot: fixture.repoRoot }))
      .rejects.toThrow(/replay.*promoted draft revision/i)
  })

  it.each(['../promotion-apply', '/tmp/promotion-apply', 'nested/promotion', 'nested\\promotion', '', '.'])
    ('rejects an unsafe opaque promotion ID %j before path resolution', async promotionId => {
      const fixture = await setup()
      await expect(prepare({ stateRoot: fixture.stateRoot, promotionId, repoRoot: fixture.repoRoot }))
        .rejects.toThrow(/promotion.*id|unsafe|invalid/i)
    })

  it('rejects unknown and symlinked promotion records', async () => {
    const unknown = await setup()
    await expect(prepare({ stateRoot: unknown.stateRoot, promotionId: 'promotion-unknown', repoRoot: unknown.repoRoot }))
      .rejects.toThrow(/unknown|missing|promotion/i)

    const escaped = await setup()
    const outside = join(escaped.root, 'outside.json')
    await writeFile(outside, await readFile(escaped.paths.promotion))
    await unlink(escaped.paths.promotion)
    await symlink(outside, escaped.paths.promotion)
    await expect(prepare({ stateRoot: escaped.stateRoot, promotionId: 'promotion-apply', repoRoot: escaped.repoRoot }))
      .rejects.toThrow(/symbolic|symlink|regular|unsafe/i)
  })

  it('maps only phase0 and phase45 to their exact governed files', async () => {
    for (const suite of ['phase0', 'phase45']) {
      const fixture = await setup({ suite })
      const prepared = await prepare({ stateRoot: fixture.stateRoot, promotionId: 'promotion-apply', repoRoot: fixture.repoRoot })
      expect(prepared.target_file).toBe(join(fixture.repoRoot, targetFor(suite)))
    }

    for (const suite of ['golden', 'all', 'retrieval-all', 'unknown']) {
      const fixture = await setup()
      const packet = JSON.parse(await readFile(fixture.paths.promotion, 'utf8'))
      const changed = { ...packet, target_suite: suite }
      await writeFile(fixture.paths.promotion, `${JSON.stringify({ ...changed, promotion_digest: promotionDigestFor(changed) })}\n`)
      await expect(prepare({ stateRoot: fixture.stateRoot, promotionId: 'promotion-apply', repoRoot: fixture.repoRoot }))
        .rejects.toThrow(/suite|target|unsupported/i)
    }
  }, 77000)

  it('appends a new case deterministically without changing existing semantic order', async () => {
    const inserted = await setup({ kind: 'new' })
    await writeFile(inserted.targetFile, stableStringify({
      schema_version: 1, suite: 'phase0', cases: [
        definition('P0-zulu', 'zulu query'), definition('P0-alpha', 'alpha query'),
      ],
    }))
    const prepared = await prepare({ stateRoot: inserted.stateRoot, promotionId: 'promotion-apply', repoRoot: inserted.repoRoot })
    expect(JSON.parse(prepared.resulting_bytes).cases.map(item => item.case_id))
      .toEqual(['P0-zulu', 'P0-alpha', 'P0-apply'])
  })

  it('rejects stale bases and new-case collisions', async () => {
    const stale = await setup()
    const document = JSON.parse(await readFile(stale.targetFile, 'utf8'))
    document.cases[0] = definition(stale.base.case_id, 'changed after approval')
    await writeFile(stale.targetFile, stableStringify(document))
    await expect(prepare({ stateRoot: stale.stateRoot, promotionId: 'promotion-apply', repoRoot: stale.repoRoot }))
      .rejects.toMatchObject({ code: 'GOVERNED_BASE_STALE' })

    const collision = await setup({ kind: 'new' })
    const collided = JSON.parse(await readFile(collision.targetFile, 'utf8'))
    collided.cases.push(definition(collision.proposed.case_id, 'unrelated collision'))
    await writeFile(collision.targetFile, stableStringify(collided))
    await expect(prepare({ stateRoot: collision.stateRoot, promotionId: 'promotion-apply', repoRoot: collision.repoRoot }))
      .rejects.toMatchObject({ code: 'NEW_CASE_ID_COLLISION' })
  })

  it.each(['main', 'master', 'm2021', 'm2608'])('rejects protected branch %s', async branch => {
    const fixture = await setup({ branch })
    await expect(prepare({ stateRoot: fixture.stateRoot, promotionId: 'promotion-apply', repoRoot: fixture.repoRoot }))
      .rejects.toMatchObject({ code: 'APPLY_TARGET_UNSAFE' })
  })

  it('rejects detached, non-Git, nested-root, symlink-root, and symlink-target inputs', async () => {
    const detached = await setup()
    await writeFile(join(detached.repoRoot, 'tracked'), 'tracked\n')
    await git(detached.repoRoot, 'add', 'tracked')
    await git(detached.repoRoot, '-c', 'user.name=Test', '-c', 'user.email=test@example.com', 'commit', '-qm', 'initial')
    await git(detached.repoRoot, 'checkout', '--detach', '-q')
    await expect(prepare({ stateRoot: detached.stateRoot, promotionId: 'promotion-apply', repoRoot: detached.repoRoot }))
      .rejects.toMatchObject({ code: 'APPLY_TARGET_UNSAFE' })

    const nonGit = await setup()
    await expect(prepare({ stateRoot: nonGit.stateRoot, promotionId: 'promotion-apply', repoRoot: nonGit.root }))
      .rejects.toMatchObject({ code: 'APPLY_TARGET_UNSAFE' })

    const bare = await setup()
    const bareRoot = join(bare.root, 'bare.git')
    await execute('git', ['init', '-q', '--bare', bareRoot], { timeout: SMALL_BINARY_TIMEOUT_MS })
    await expect(prepare({ stateRoot: bare.stateRoot, promotionId: 'promotion-apply', repoRoot: bareRoot }))
      .rejects.toMatchObject({ code: 'APPLY_TARGET_UNSAFE' })

    const nested = await setup()
    await expect(prepare({ stateRoot: nested.stateRoot, promotionId: 'promotion-apply', repoRoot: dirname(nested.targetFile) }))
      .rejects.toMatchObject({ code: 'APPLY_TARGET_UNSAFE' })

    const linkedRoot = await setup()
    const alias = join(linkedRoot.root, 'repo-link')
    await symlink(linkedRoot.repoRoot, alias)
    await expect(prepare({ stateRoot: linkedRoot.stateRoot, promotionId: 'promotion-apply', repoRoot: alias }))
      .rejects.toMatchObject({ code: 'APPLY_TARGET_UNSAFE' })

    const linkedAncestor = await setup()
    const aliasParent = join(linkedAncestor.root, 'ancestor-link')
    await symlink(linkedAncestor.root, aliasParent)
    await expect(prepare({
      stateRoot: linkedAncestor.stateRoot,
      promotionId: 'promotion-apply',
      repoRoot: join(aliasParent, 'repo'),
    })).rejects.toMatchObject({ code: 'APPLY_TARGET_UNSAFE' })

    const linkedTarget = await setup()
    const outside = join(linkedTarget.root, 'outside-suite.json')
    await writeFile(outside, linkedTarget.originalBytes)
    await unlink(linkedTarget.targetFile)
    await symlink(outside, linkedTarget.targetFile)
    await expect(prepare({ stateRoot: linkedTarget.stateRoot, promotionId: 'promotion-apply', repoRoot: linkedTarget.repoRoot }))
      .rejects.toMatchObject({ code: 'APPLY_TARGET_UNSAFE' })

    const escapedParent = await setup()
    const casesRoot = dirname(escapedParent.targetFile)
    const outsideCases = join(escapedParent.root, 'outside-cases')
    await mkdir(outsideCases)
    await Promise.all(['phase0', 'phase45'].map(suite => writeFile(
      join(outsideCases, `${suite}-retrieval.json`),
      suite === 'phase0' ? escapedParent.originalBytes : stableStringify({ schema_version: 1, suite, cases: [] }),
    )))
    await rm(casesRoot, { recursive: true })
    await symlink(outsideCases, casesRoot)
    await expect(prepare({ stateRoot: escapedParent.stateRoot, promotionId: 'promotion-apply', repoRoot: escapedParent.repoRoot }))
      .rejects.toMatchObject({ code: 'APPLY_TARGET_UNSAFE' })
  }, 117000)

  it('classifies base, resulting, and third target digests without mutating the prepared value', async () => {
    const fixture = await setup()
    const prepared = await prepare({ stateRoot: fixture.stateRoot, promotionId: 'promotion-apply', repoRoot: fixture.repoRoot })
    const snapshot = structuredClone(prepared)

    expect(classify(prepared.base_digest, prepared)).toBe('safe-to-apply')
    expect(classify(prepared.resulting_digest, prepared)).toBe('already-applied')
    expect(() => classify(`sha256:${'f'.repeat(64)}`, prepared)).toThrowError(expect.objectContaining({ code: 'APPLY_WRITE_CONFLICT' }))
    expect(prepared).toEqual(snapshot)
  })

  it('rejects a recomputed decision digest when the approval no longer binds to the packet digest', async () => {
    const fixture = await setup()
    const decision = JSON.parse(await readFile(fixture.paths.decision, 'utf8'))
    const changed = { ...decision, promotion_digest: `sha256:${'f'.repeat(64)}` }
    await writeFile(fixture.paths.decision, `${JSON.stringify({ ...changed, decision_digest: decisionDigest(changed) })}\n`)

    await expect(prepare({ stateRoot: fixture.stateRoot, promotionId: 'promotion-apply', repoRoot: fixture.repoRoot }))
      .rejects.toMatchObject({ code: 'INVALID_EVALUATION_INPUT' })
  })
})

describe('evaluation promotion write-ahead apply protocol', () => {
  it('rejects state-root retargeting at the final effect boundary without redirected mutation', async () => {
    const fixture = await setup()
    const relocated = join(fixture.root, 'effect-relocated-state')

    await expect(apply({
      stateRoot: fixture.stateRoot, promotionId: 'promotion-apply', repoRoot: fixture.repoRoot,
    }, {
      afterBoundary: async boundary => {
        if (boundary !== 'before-state-effects') return
        await rename(fixture.stateRoot, relocated)
        await symlink(relocated, fixture.stateRoot)
      },
    })).rejects.toMatchObject({ code: 'INVALID_EVALUATION_INPUT' })
    expect(await readFile(fixture.targetFile, 'utf8')).toBe(fixture.originalBytes)
    expect(existsSync(applyRoot(relocated))).toBe(false)
    expect(await activityEvents(relocated)).toEqual([])
  })

  it('rejects state-root retargeting between preparation and effects without mutation', async () => {
    const fixture = await setup()
    const relocated = join(fixture.root, 'relocated-state')

    await expect(apply({
      stateRoot: fixture.stateRoot, promotionId: 'promotion-apply', repoRoot: fixture.repoRoot,
    }, {
      afterPreparation: async () => {
        await rename(fixture.stateRoot, relocated)
        await symlink(relocated, fixture.stateRoot)
      },
    })).rejects.toMatchObject({ code: 'INVALID_EVALUATION_INPUT' })
    expect(await readFile(fixture.targetFile, 'utf8')).toBe(fixture.originalBytes)
    expect(existsSync(applyRoot(relocated))).toBe(false)
    expect(await activityEvents(relocated)).toEqual([])
  })

  it('preserves a contended conventional worktree fence and refuses publication', async () => {
    const fixture = await setup()
    const gitDir = await git(fixture.repoRoot, 'rev-parse', '--absolute-git-dir')
    const lockPath = join(gitDir, 'index.lock')
    const owner = {
      schema_version: 1, operation: 'evaluation-promotion-apply', host: 'foreign-host', pid: 424242,
      process_start: 'foreign-start', started_at: '2026-08-06T04:00:00.000Z',
      token: 'foreign-private-token', attempt_id: 'apply-foreign',
    }
    const lockBytes = `${JSON.stringify(owner)}\n`
    await writeFile(lockPath, lockBytes)

    await expect(apply({
      stateRoot: fixture.stateRoot, promotionId: 'promotion-apply', repoRoot: fixture.repoRoot,
    })).rejects.toMatchObject({ code: 'APPLY_IN_PROGRESS', retryable: true })
    expect(await readFile(lockPath, 'utf8')).toBe(lockBytes)
    expect(await readFile(fixture.targetFile, 'utf8')).toBe(fixture.originalBytes)
    expect(existsSync(applyRoot(fixture.stateRoot))).toBe(false)
  })

  it('durably reclaims stale owned fence debris and removes its retry fence after success', async () => {
    const fixture = await setup()
    const gitDir = await git(fixture.repoRoot, 'rev-parse', '--absolute-git-dir')
    const lockPath = join(gitDir, 'index.lock')
    await writeFile(lockPath, `${JSON.stringify({
      schema_version: 1, operation: 'evaluation-promotion-apply', host: hostname(), pid: 434343,
      process_start: 'prior-start', started_at: '2026-08-06T04:00:00.000Z',
      token: 'stale-private-token', attempt_id: 'apply-stale',
    })}\n`)

    await expect(apply({
      stateRoot: fixture.stateRoot, promotionId: 'promotion-apply', repoRoot: fixture.repoRoot,
    }, {
      fenceOptions: {
        processIsAlive: candidate => candidate === 434343,
        readProcessStart: async candidate => candidate === 434343 ? 'reused-process-start' : null,
      },
    })).resolves.toMatchObject({ status: 'applied-to-worktree' })
    expect(existsSync(lockPath)).toBe(false)
  })

  it('lets only one of two stale reclaimers replace the same worktree fence', async () => {
    const fixture = await setup()
    const gitDir = await git(fixture.repoRoot, 'rev-parse', '--absolute-git-dir')
    const lockPath = join(gitDir, 'index.lock')
    await writeFile(lockPath, `${JSON.stringify({
      schema_version: 1, operation: 'evaluation-promotion-apply', host: 'test-host', pid: 999,
      process_start: 'stale-start', started_at: '2026-08-06T04:00:00.000Z',
      token: 'stale-token', attempt_id: 'apply-stale',
    })}\n`)
    let waiting = 0
    let releaseBarrier
    const barrier = new Promise(resolve => { releaseBarrier = resolve })
    const options = (pid, processStart, token) => ({
      host: 'test-host', pid, processStart, token: () => token,
      readProcessStart: async candidate => candidate === 999 ? 'reused-start'
        : candidate === pid ? processStart : null,
      processIsAlive: () => true,
      afterOwnerRead: async () => {
        waiting += 1
        if (waiting === 2) releaseBarrier()
        await barrier
      },
    })
    const first = await createEvaluationPromotionWorktreeFence({
      targetIdentity: { gitDir }, attemptId: 'apply-first',
    }, options(1001, 'first-start', 'first-token'))
    const second = await createEvaluationPromotionWorktreeFence({
      targetIdentity: { gitDir }, attemptId: 'apply-second',
    }, options(1002, 'second-start', 'second-token'))

    const settled = await Promise.allSettled([first.acquire(), second.acquire()])
    expect(waiting).toBe(2)
    const winners = settled.filter(result => result.status === 'fulfilled')
    const losers = settled.filter(result => result.status === 'rejected')
    expect(winners).toHaveLength(1)
    expect(losers).toHaveLength(1)
    expect(losers[0].reason).toMatchObject({ code: 'APPLY_IN_PROGRESS' })
    const owner = JSON.parse(await readFile(lockPath, 'utf8'))
    expect(['first-token', 'second-token']).toContain(owner.token)
    expect(await winners[0].value.release()).toBe(true)
    expect(existsSync(lockPath)).toBe(false)
  })

  it('rejects a branch switch after preparation and before any apply-state or target mutation', async () => {
    const fixture = await setup()
    await git(fixture.repoRoot, 'branch', 'main')

    await expect(apply({
      stateRoot: fixture.stateRoot, promotionId: 'promotion-apply', repoRoot: fixture.repoRoot,
    }, {
      afterPreparation: () => git(fixture.repoRoot, 'checkout', '-q', 'main'),
    })).rejects.toMatchObject({ code: 'APPLY_TARGET_UNSAFE' })
    expect(await git(fixture.repoRoot, 'branch', '--show-current')).toBe('main')
    expect(await readFile(fixture.targetFile, 'utf8')).toBe(fixture.originalBytes)
    expect(existsSync(applyRoot(fixture.stateRoot))).toBe(false)
  })

  it('applies over the repository pretty-printed suite bytes validated during preparation', async () => {
    const fixture = await setup({ serializeSuite: value => `${JSON.stringify(value, null, 2)}\n` })

    const result = await apply({
      stateRoot: fixture.stateRoot, promotionId: 'promotion-apply', repoRoot: fixture.repoRoot,
    })

    expect(result).toMatchObject({ status: 'applied-to-worktree' })
    expect(JSON.parse(await readFile(fixture.targetFile, 'utf8')).cases)
      .toEqual([fixture.proposed, definition('P0-other', 'other query')])
    const events = await attemptEvents(fixture.stateRoot)
    expect(events[0].before_file_digest).toBe(digestBytes(fixture.originalBytes))
    expect(events.map(event => event.phase))
      .toEqual(['prepared', 'worktree-written', 'complete'])
  })

  it('durably applies once and reconciles an identical retry without duplicate audit effects', async () => {
    const fixture = await setup()

    const first = await apply({
      stateRoot: fixture.stateRoot, promotionId: 'promotion-apply', repoRoot: fixture.repoRoot,
    })
    const retry = await apply({
      stateRoot: fixture.stateRoot, promotionId: 'promotion-apply', repoRoot: fixture.repoRoot,
    })

    expect(first).toMatchObject({
      status: 'applied-to-worktree', attempt_id: expect.any(String),
      target_file: fixture.targetFile, resulting_digest: digestBytes(await readFile(fixture.targetFile)),
    })
    expect(retry).toEqual({ ...first, status: 'already-applied' })
    expect((await attemptEvents(fixture.stateRoot)).map(event => event.phase))
      .toEqual(['prepared', 'worktree-written', 'complete'])
    expect(await stateFiles(fixture.stateRoot, 'attempts')).toHaveLength(1)
    expect(await stateFiles(fixture.stateRoot, 'claims')).toEqual([])
    expect(await activityEvents(fixture.stateRoot)).toEqual([
      expect.objectContaining({
        event_id: `journey:evaluation-promotion-apply:${first.attempt_id}`,
        type: 'evaluation.promotion.applied-to-worktree', attempt_id: first.attempt_id,
        artifact_id: 'promotion-apply', artifact_digest: first.resulting_digest,
      }),
    ])
  })

  it.each([
    ['prepared', false],
    ['renamed', true],
    ['target-directory-fsynced', true],
    ['worktree-written', true],
    ['activity-appended', true],
    ['complete', true],
    ['claim-removal', true],
  ])('converges after a real failure injected after %s', async (boundary, targetWasReplaced) => {
    const fixture = await setup()
    const firstRuntime = injectedRuntime({ pid: 8101, processStart: 'owner-start' })

    await expect(apply({
      stateRoot: fixture.stateRoot, promotionId: 'promotion-apply', repoRoot: fixture.repoRoot,
    }, failAfter(boundary, firstRuntime))).rejects.toMatchObject({
      code: 'APPLY_PERSISTENCE_FAILED', retryable: true,
    })
    const interruptedDigest = digestBytes(await readFile(fixture.targetFile))
    if (targetWasReplaced) expect(interruptedDigest).not.toBe(digestBytes(fixture.originalBytes))
    else expect(interruptedDigest).toBe(digestBytes(fixture.originalBytes))
    expect(await stateFiles(fixture.stateRoot, 'claims'))
      [boundary === 'complete' || boundary === 'claim-removal' ? 'toEqual' : 'toHaveLength'](
        boundary === 'complete' || boundary === 'claim-removal' ? [] : 1,
      )

    const recovered = await apply({
      stateRoot: fixture.stateRoot, promotionId: 'promotion-apply', repoRoot: fixture.repoRoot,
    }, injectedRuntime({ pid: 8102, processStart: 'recovery-start' }))

    expect(recovered).toMatchObject({
      status: targetWasReplaced ? 'already-applied' : 'applied-to-worktree',
      attempt_id: expect.any(String), target_file: fixture.targetFile,
    })
    expect((await attemptEvents(fixture.stateRoot)).map(event => event.phase))
      .toEqual(['prepared', 'worktree-written', 'complete'])
    expect(await stateFiles(fixture.stateRoot, 'attempts')).toHaveLength(1)
    expect(await stateFiles(fixture.stateRoot, 'claims')).toEqual([])
    expect(await activityEvents(fixture.stateRoot)).toHaveLength(1)
  })

  it('preserves the prepared raw-byte baseline through post-rename recovery', async () => {
    const fixture = await setup({ serializeSuite: value => `${JSON.stringify(value, null, 2)}\n` })

    await expect(apply({
      stateRoot: fixture.stateRoot, promotionId: 'promotion-apply', repoRoot: fixture.repoRoot,
    }, failAfter('renamed', injectedRuntime({ pid: 8151, processStart: 'dead-owner' }))))
      .rejects.toMatchObject({ code: 'APPLY_PERSISTENCE_FAILED', retryable: true })

    await expect(apply({
      stateRoot: fixture.stateRoot, promotionId: 'promotion-apply', repoRoot: fixture.repoRoot,
    }, injectedRuntime({ pid: 8152, processStart: 'recovery-owner' })))
      .resolves.toMatchObject({ status: 'already-applied' })

    const events = await attemptEvents(fixture.stateRoot)
    expect(events.map(event => event.phase)).toEqual(['prepared', 'worktree-written', 'complete'])
    expect(events.map(event => event.before_file_digest))
      .toEqual(Array(3).fill(digestBytes(fixture.originalBytes)))
  })

  it('never steals a process-start-matching live owner and later recovers the same claim after PID reuse', async () => {
    const fixture = await setup()
    await expect(apply({
      stateRoot: fixture.stateRoot, promotionId: 'promotion-apply', repoRoot: fixture.repoRoot,
    }, failAfter('prepared', injectedRuntime({ pid: 8201, processStart: 'original-start' }))))
      .rejects.toMatchObject({ code: 'APPLY_PERSISTENCE_FAILED' })

    await expect(apply({
      stateRoot: fixture.stateRoot, promotionId: 'promotion-apply', repoRoot: fixture.repoRoot,
    }, injectedRuntime({
      pid: 8202, processStart: 'contender-start', observedStarts: { 8201: 'original-start' }, alive: true,
    }))).rejects.toMatchObject({
      code: 'APPLY_IN_PROGRESS', retryable: true,
      details: { attempt_id: expect.any(String), owner: { host: 'test-host', pid: 8201, process_start: 'original-start' } },
    })
    expect((await attemptEvents(fixture.stateRoot)).map(event => event.phase)).toEqual(['prepared'])
    expect(await activityEvents(fixture.stateRoot)).toEqual([])

    await expect(apply({
      stateRoot: fixture.stateRoot, promotionId: 'promotion-apply', repoRoot: fixture.repoRoot,
    }, injectedRuntime({
      pid: 8203, processStart: 'recovery-start', observedStarts: { 8201: 'reused-process-start' }, alive: true,
    }))).resolves.toMatchObject({ status: 'applied-to-worktree' })
    expect(await stateFiles(fixture.stateRoot, 'claims')).toEqual([])
  })

  it('preserves cross-host ownership as unverifiable and exposes only safe recovery metadata', async () => {
    const fixture = await setup()
    await expect(apply({
      stateRoot: fixture.stateRoot, promotionId: 'promotion-apply', repoRoot: fixture.repoRoot,
    }, failAfter('prepared', injectedRuntime({ pid: 8301, processStart: 'remote-start', host: 'remote-host' }))))
      .rejects.toMatchObject({ code: 'APPLY_PERSISTENCE_FAILED' })
    const before = await readFile(fixture.targetFile)

    await expect(apply({
      stateRoot: fixture.stateRoot, promotionId: 'promotion-apply', repoRoot: fixture.repoRoot,
    }, injectedRuntime({ pid: 8302, processStart: 'local-start', host: 'local-host' })))
      .rejects.toMatchObject({
        code: 'APPLY_CLAIM_OWNER_UNVERIFIABLE', retryable: false,
        details: { owner: {
          host: 'remote-host', pid: 8301, process_start: 'remote-start',
          started_at: expect.any(String), promotion_id: 'promotion-apply', attempt_id: expect.any(String),
        } },
      })
    const [claimName] = await stateFiles(fixture.stateRoot, 'claims')
    const error = await apply({
      stateRoot: fixture.stateRoot, promotionId: 'promotion-apply', repoRoot: fixture.repoRoot,
    }, injectedRuntime({ pid: 8303, processStart: 'local-start', host: 'local-host' })).catch(value => value)
    expect(error.details.owner).not.toHaveProperty('token')
    expect(await readFile(fixture.targetFile)).toEqual(before)
    expect(await stateFiles(fixture.stateRoot, 'claims')).toEqual([claimName])
    expect(await activityEvents(fixture.stateRoot)).toEqual([])
  })

  it('gives unverifiable ownership precedence when the target already has the intended digest', async () => {
    const fixture = await setup()
    await expect(apply({
      stateRoot: fixture.stateRoot, promotionId: 'promotion-apply', repoRoot: fixture.repoRoot,
    }, failAfter('renamed', injectedRuntime({
      pid: 8351, processStart: 'remote-start', host: 'remote-host',
    })))).rejects.toMatchObject({ code: 'APPLY_PERSISTENCE_FAILED' })
    const [claimName] = await stateFiles(fixture.stateRoot, 'claims')
    const intendedBytes = await readFile(fixture.targetFile)

    await expect(apply({
      stateRoot: fixture.stateRoot, promotionId: 'promotion-apply', repoRoot: fixture.repoRoot,
    }, injectedRuntime({ pid: 8352, processStart: 'local-start', host: 'local-host' })))
      .rejects.toMatchObject({
        code: 'APPLY_CLAIM_OWNER_UNVERIFIABLE', retryable: false,
        details: { owner: { host: 'remote-host', pid: 8351, attempt_id: expect.any(String) } },
      })
    expect(await readFile(fixture.targetFile)).toEqual(intendedBytes)
    expect(await stateFiles(fixture.stateRoot, 'claims')).toEqual([claimName])
    expect((await attemptEvents(fixture.stateRoot)).map(event => event.phase)).toEqual(['prepared'])
    expect(await activityEvents(fixture.stateRoot)).toEqual([])
  })

  it('never steals a stale claim or overwrites the worktree when the target has a third digest', async () => {
    const fixture = await setup()
    await expect(apply({
      stateRoot: fixture.stateRoot, promotionId: 'promotion-apply', repoRoot: fixture.repoRoot,
    }, failAfter('prepared', injectedRuntime({ pid: 8401, processStart: 'dead-start' }))))
      .rejects.toMatchObject({ code: 'APPLY_PERSISTENCE_FAILED' })
    const thirdBytes = `${fixture.originalBytes} `
    await writeFile(fixture.targetFile, thirdBytes)

    await expect(apply({
      stateRoot: fixture.stateRoot, promotionId: 'promotion-apply', repoRoot: fixture.repoRoot,
    }, injectedRuntime({ pid: 8402, processStart: 'recovery-start' }))).rejects.toMatchObject({
      code: 'APPLY_WRITE_CONFLICT', retryable: false,
      details: { observed_digest: digestBytes(thirdBytes) },
    })
    expect(await readFile(fixture.targetFile, 'utf8')).toBe(thirdBytes)
    expect(await stateFiles(fixture.stateRoot, 'claims')).toHaveLength(1)
    expect((await attemptEvents(fixture.stateRoot)).map(event => event.phase)).toEqual(['prepared'])
  })

  it('binds recovery digests in a claim published before prepared and rejects a changed target as unverifiable', async () => {
    const fixture = await setup()
    await expect(apply({
      stateRoot: fixture.stateRoot, promotionId: 'promotion-apply', repoRoot: fixture.repoRoot,
    }, failAfter('claim-published', injectedRuntime({ pid: 8451, processStart: 'dead-owner' }))))
      .rejects.toMatchObject({ code: 'APPLY_PERSISTENCE_FAILED', retryable: true })
    expect(await stateFiles(fixture.stateRoot, 'attempts')).toEqual([])
    const [claimName] = await stateFiles(fixture.stateRoot, 'claims')
    const claimPath = join(applyRoot(fixture.stateRoot), 'claims', claimName)
    const claim = JSON.parse(await readFile(claimPath, 'utf8'))
    const prepared = await prepare({
      stateRoot: fixture.stateRoot, promotionId: 'promotion-apply', repoRoot: fixture.repoRoot,
    })
    expect(claim).toMatchObject({
      before_file_digest: prepared.base_digest,
      intended_after_file_digest: prepared.resulting_digest,
      resulting_definition_digest: prepared.resulting_definition_digest,
    })

    const thirdDocument = JSON.parse(fixture.originalBytes)
    thirdDocument.cases[1] = definition('P0-other', 'changed after claim publication')
    const thirdBytes = stableStringify(thirdDocument)
    await writeFile(fixture.targetFile, thirdBytes)
    await expect(apply({
      stateRoot: fixture.stateRoot, promotionId: 'promotion-apply', repoRoot: fixture.repoRoot,
    }, injectedRuntime({ pid: 8452, processStart: 'recovery-owner' })))
      .rejects.toMatchObject({
        code: 'APPLY_CLAIM_OWNER_UNVERIFIABLE', retryable: false,
        details: { malformed: true },
      })
    expect(await readFile(fixture.targetFile, 'utf8')).toBe(thirdBytes)
    expect(await stateFiles(fixture.stateRoot, 'claims')).toEqual([claimName])
    expect(await stateFiles(fixture.stateRoot, 'attempts')).toEqual([])
    expect(await activityEvents(fixture.stateRoot)).toEqual([])
  })

  it.each([
    ['torn', text => text.slice(0, -1)],
    ['duplicate', text => `${text}${text}`],
    ['reordered', text => `${JSON.stringify({ ...JSON.parse(text), phase: 'worktree-written' })}\n`],
    ['unknown phase', text => `${JSON.stringify({ ...JSON.parse(text), phase: 'unknown' })}\n`],
    ['redirected target', text => `${JSON.stringify({ ...JSON.parse(text), target_file: '/tmp/redirected.json' })}\n`],
    ['identity mismatch', text => `${JSON.stringify({ ...JSON.parse(text), promotion_id: 'promotion-other' })}\n`],
    ['hash mismatch', text => `${JSON.stringify({ ...JSON.parse(text), event_hash: `sha256:${'f'.repeat(64)}` })}\n`],
  ])('fails closed for a %s attempt record without touching the target', async (_label, corrupt) => {
    const fixture = await setup()
    await expect(apply({
      stateRoot: fixture.stateRoot, promotionId: 'promotion-apply', repoRoot: fixture.repoRoot,
    }, failAfter('prepared', injectedRuntime({ pid: 8501, processStart: 'dead-start' }))))
      .rejects.toMatchObject({ code: 'APPLY_PERSISTENCE_FAILED' })
    const [name] = await stateFiles(fixture.stateRoot, 'attempts')
    const path = join(applyRoot(fixture.stateRoot), 'attempts', name)
    await writeFile(path, corrupt(await readFile(path, 'utf8')))
    const before = await readFile(fixture.targetFile)

    await expect(apply({
      stateRoot: fixture.stateRoot, promotionId: 'promotion-apply', repoRoot: fixture.repoRoot,
    }, injectedRuntime({ pid: 8502, processStart: 'recovery-start' }))).rejects.toMatchObject({
      code: 'APPLY_PERSISTENCE_FAILED', retryable: true,
    })
    expect(await readFile(fixture.targetFile)).toEqual(before)
    expect(await stateFiles(fixture.stateRoot, 'claims')).toHaveLength(1)
    expect(await activityEvents(fixture.stateRoot)).toEqual([])
  })

  it('fails closed when the stable Activity ID already owns a different payload', async () => {
    const fixture = await setup()
    await expect(apply({
      stateRoot: fixture.stateRoot, promotionId: 'promotion-apply', repoRoot: fixture.repoRoot,
    }, failAfter('prepared', injectedRuntime({ pid: 8601, processStart: 'dead-start' }))))
      .rejects.toMatchObject({ code: 'APPLY_PERSISTENCE_FAILED' })
    const [prepared] = await attemptEvents(fixture.stateRoot)
    await createJourneyJournal(join(fixture.stateRoot, 'journal')).append({
      event_id: `journey:evaluation-promotion-apply:${prepared.attempt_id}`,
      type: 'evaluation.promotion.applied-to-worktree', actor: 'forged-actor', summary: 'different payload',
      attempt_id: prepared.attempt_id, artifact_id: 'promotion-apply',
      artifact_digest: prepared.intended_after_file_digest,
    })

    await expect(apply({
      stateRoot: fixture.stateRoot, promotionId: 'promotion-apply', repoRoot: fixture.repoRoot,
    }, injectedRuntime({ pid: 8602, processStart: 'recovery-start' }))).rejects.toMatchObject({
      code: 'APPLY_PERSISTENCE_FAILED', retryable: true,
    })
    expect(await activityEvents(fixture.stateRoot)).toHaveLength(1)
    expect((await attemptEvents(fixture.stateRoot)).map(event => event.phase))
      .toEqual(['prepared', 'worktree-written'])
    expect(await stateFiles(fixture.stateRoot, 'claims')).toHaveLength(1)
  })

  it('detects a third digest after the sibling temp fsync without overwriting it and releases its owned claim', async () => {
    const fixture = await setup()
    const thirdBytes = `${fixture.originalBytes}\n`

    await expect(apply({
      stateRoot: fixture.stateRoot, promotionId: 'promotion-apply', repoRoot: fixture.repoRoot,
    }, {
      afterBoundary: async boundary => {
        if (boundary === 'temporary-file-fsynced') await writeFile(fixture.targetFile, thirdBytes)
      },
    })).rejects.toMatchObject({
      code: 'APPLY_WRITE_CONFLICT', retryable: false,
      details: { observed_digest: digestBytes(thirdBytes) },
    })
    expect(await readFile(fixture.targetFile, 'utf8')).toBe(thirdBytes)
    expect((await attemptEvents(fixture.stateRoot)).map(event => event.phase)).toEqual(['prepared'])
    expect(await stateFiles(fixture.stateRoot, 'claims')).toEqual([])
    expect(await activityEvents(fixture.stateRoot)).toEqual([])
  })

  it('detects a third digest at the final pre-replace barrier without overwriting it', async () => {
    const fixture = await setup()
    const thirdBytes = `${fixture.originalBytes}\n`

    await expect(apply({
      stateRoot: fixture.stateRoot, promotionId: 'promotion-apply', repoRoot: fixture.repoRoot,
    }, {
      afterBoundary: async boundary => {
        if (boundary === 'before-target-replace') await writeFile(fixture.targetFile, thirdBytes)
      },
    })).rejects.toMatchObject({
      code: 'APPLY_WRITE_CONFLICT', retryable: false,
      details: { observed_digest: digestBytes(thirdBytes) },
    })
    expect(await readFile(fixture.targetFile, 'utf8')).toBe(thirdBytes)
    expect((await attemptEvents(fixture.stateRoot)).map(event => event.phase)).toEqual(['prepared'])
    expect(await stateFiles(fixture.stateRoot, 'claims')).toEqual([])
    expect(await activityEvents(fixture.stateRoot)).toEqual([])
  })

  it('detects a third digest after final validation without overwriting it', async () => {
    const fixture = await setup()
    const thirdBytes = `${fixture.originalBytes}\n`

    await expect(apply({
      stateRoot: fixture.stateRoot, promotionId: 'promotion-apply', repoRoot: fixture.repoRoot,
    }, {
      afterBoundary: async boundary => {
        if (boundary === 'after-target-digest-validation') await writeFile(fixture.targetFile, thirdBytes)
      },
    })).rejects.toMatchObject({
      code: 'APPLY_WRITE_CONFLICT', retryable: false,
      details: { observed_digest: digestBytes(thirdBytes) },
    })
    expect(await readFile(fixture.targetFile, 'utf8')).toBe(thirdBytes)
  })

  it('rejects a new-case collision introduced in the other suite after preparation', async () => {
    const fixture = await setup({ kind: 'new' })
    const otherFile = join(fixture.repoRoot, targetFor('phase45'))
    const other = JSON.parse(await readFile(otherFile, 'utf8'))
    const collidedBytes = stableStringify({
      ...other,
      cases: [...other.cases, definition(fixture.proposed.case_id, 'concurrent collision')],
    })

    await expect(apply({
      stateRoot: fixture.stateRoot, promotionId: 'promotion-apply', repoRoot: fixture.repoRoot,
    }, {
      afterBoundary: async boundary => {
        if (boundary === 'before-target-replace') await writeFile(otherFile, collidedBytes)
      },
    })).rejects.toMatchObject({ code: 'APPLY_WRITE_CONFLICT' })
    expect(await readFile(otherFile, 'utf8')).toBe(collidedBytes)
    expect(await readFile(fixture.targetFile, 'utf8')).toBe(fixture.originalBytes)
  })

  it('skips a second target replacement when recovery observes the intended digest', async () => {
    const fixture = await setup()
    await expect(apply({
      stateRoot: fixture.stateRoot, promotionId: 'promotion-apply', repoRoot: fixture.repoRoot,
    }, failAfter('renamed', injectedRuntime({ pid: 8651, processStart: 'dead-owner' }))))
      .rejects.toMatchObject({ code: 'APPLY_PERSISTENCE_FAILED' })
    const renamed = await stat(fixture.targetFile)

    await expect(apply({
      stateRoot: fixture.stateRoot, promotionId: 'promotion-apply', repoRoot: fixture.repoRoot,
    }, injectedRuntime({ pid: 8652, processStart: 'recovery-owner' })))
      .resolves.toMatchObject({ status: 'already-applied' })
    const recovered = await stat(fixture.targetFile)
    expect(recovered.ino).toBe(renamed.ino)
    expect(recovered.birthtimeMs).toBe(renamed.birthtimeMs)
  })

  it('fsyncs the target parent before recording worktree-written after a rename interruption', async () => {
    const fixture = await setup()
    await expect(apply({
      stateRoot: fixture.stateRoot, promotionId: 'promotion-apply', repoRoot: fixture.repoRoot,
    }, failAfter('renamed', injectedRuntime({ pid: 8661, processStart: 'dead-owner' }))))
      .rejects.toMatchObject({ code: 'APPLY_PERSISTENCE_FAILED' })
    const boundaries = []

    await expect(apply({
      stateRoot: fixture.stateRoot, promotionId: 'promotion-apply', repoRoot: fixture.repoRoot,
    }, {
      ...injectedRuntime({ pid: 8662, processStart: 'recovery-owner' }),
      afterBoundary: async boundary => { boundaries.push(boundary) },
    })).resolves.toMatchObject({ status: 'already-applied' })
    expect(boundaries.indexOf('target-directory-fsynced')).toBeGreaterThanOrEqual(0)
    expect(boundaries.indexOf('target-directory-fsynced')).toBeLessThan(boundaries.indexOf('worktree-written'))
    expect((await attemptEvents(fixture.stateRoot)).map(event => event.phase))
      .toEqual(['prepared', 'worktree-written', 'complete'])
  })

  it('rejects a symlinked Activity root before creating a claim or touching the worktree', async () => {
    const fixture = await setup()
    const outside = join(fixture.root, 'outside-journal')
    await mkdir(outside)
    await symlink(outside, join(fixture.stateRoot, 'journal'))
    const before = await readFile(fixture.targetFile)

    await expect(apply({
      stateRoot: fixture.stateRoot, promotionId: 'promotion-apply', repoRoot: fixture.repoRoot,
    })).rejects.toMatchObject({ code: 'APPLY_PERSISTENCE_FAILED', retryable: true })
    expect(await readFile(fixture.targetFile)).toEqual(before)
    expect(await readdir(outside)).toEqual([])
    expect(await stateFiles(fixture.stateRoot, 'claims')).toEqual([])
    expect(await stateFiles(fixture.stateRoot, 'attempts')).toEqual([])
  })

  it('rejects a redirected Activity event file before creating a claim or touching the worktree', async () => {
    const fixture = await setup()
    const journalRoot = join(fixture.stateRoot, 'journal')
    const outside = join(fixture.root, 'outside-events.jsonl')
    await mkdir(journalRoot, { recursive: true })
    await writeFile(outside, '')
    await symlink(outside, join(journalRoot, 'events.jsonl'))
    const before = await readFile(fixture.targetFile)

    await expect(apply({
      stateRoot: fixture.stateRoot, promotionId: 'promotion-apply', repoRoot: fixture.repoRoot,
    })).rejects.toMatchObject({ code: 'APPLY_PERSISTENCE_FAILED', retryable: true })
    expect(await readFile(fixture.targetFile)).toEqual(before)
    expect(await readFile(outside, 'utf8')).toBe('')
    expect(await stateFiles(fixture.stateRoot, 'claims')).toEqual([])
    expect(await stateFiles(fixture.stateRoot, 'attempts')).toEqual([])
  })

  it('rejects malformed committed Activity before mutation and recovers a torn tail during preflight', async () => {
    const malformed = await setup()
    const malformedRoot = join(malformed.stateRoot, 'journal')
    await mkdir(malformedRoot, { recursive: true })
    await writeFile(join(malformedRoot, 'events.jsonl'), '{"malformed":}\n')
    const before = await readFile(malformed.targetFile)
    await expect(apply({
      stateRoot: malformed.stateRoot, promotionId: 'promotion-apply', repoRoot: malformed.repoRoot,
    })).rejects.toMatchObject({ code: 'APPLY_PERSISTENCE_FAILED', retryable: true })
    expect(await readFile(malformed.targetFile)).toEqual(before)
    expect(await stateFiles(malformed.stateRoot, 'claims')).toEqual([])
    expect(await stateFiles(malformed.stateRoot, 'attempts')).toEqual([])

    const torn = await setup()
    const tornRoot = join(torn.stateRoot, 'journal')
    const tornPath = join(tornRoot, 'events.jsonl')
    await mkdir(tornRoot, { recursive: true })
    await writeFile(tornPath, '{"partial":')
    await expect(apply({
      stateRoot: torn.stateRoot, promotionId: 'promotion-apply', repoRoot: torn.repoRoot,
    }, failAfter('prepared', injectedRuntime({ pid: 8681, processStart: 'dead-owner' }))))
      .rejects.toMatchObject({ code: 'APPLY_PERSISTENCE_FAILED' })
    expect(await readFile(tornPath, 'utf8')).toBe('')
    expect(await readFile(torn.targetFile, 'utf8')).toBe(torn.originalBytes)
  })

  it('does not treat an already-matching target as reconciled through a malformed claim', async () => {
    const fixture = await setup()
    await apply({ stateRoot: fixture.stateRoot, promotionId: 'promotion-apply', repoRoot: fixture.repoRoot })
    const [attemptName] = await stateFiles(fixture.stateRoot, 'attempts')
    const claimPath = join(applyRoot(fixture.stateRoot), 'claims', attemptName.replace(/\.jsonl$/, '.json'))
    await writeFile(claimPath, '{"schema_version":')

    await expect(apply({
      stateRoot: fixture.stateRoot, promotionId: 'promotion-apply', repoRoot: fixture.repoRoot,
    })).rejects.toMatchObject({
      code: 'APPLY_CLAIM_OWNER_UNVERIFIABLE', retryable: false,
      details: { malformed: true },
    })
    expect(await stateFiles(fixture.stateRoot, 'claims')).toHaveLength(1)
    expect(await activityEvents(fixture.stateRoot)).toHaveLength(1)
  })

  it('keeps a replacement claim when a second stale reclaimer starts after the first token read', async () => {
    const fixture = await setup()
    const prepared = await prepare({
      stateRoot: fixture.stateRoot, promotionId: 'promotion-apply', repoRoot: fixture.repoRoot,
    })
    await expect(apply({
      stateRoot: fixture.stateRoot, promotionId: 'promotion-apply', repoRoot: fixture.repoRoot,
    }, failAfter('prepared', injectedRuntime({ pid: 8701, processStart: 'dead-owner' }))))
      .rejects.toMatchObject({ code: 'APPLY_PERSISTENCE_FAILED' })
    let ownerRead
    const ownerWasRead = new Promise(resolve => { ownerRead = resolve })
    let continueRemoval
    const mayRemove = new Promise(resolve => { continueRemoval = resolve })
    let replacementAttempted
    const replacementDidAttempt = new Promise(resolve => { replacementAttempted = resolve })
    const first = await createEvaluationPromotionApplyClaim({ stateRoot: fixture.stateRoot, prepared }, {
      host: 'test-host', pid: 8702, processStart: 'first-reclaimer',
      readProcessStart: async () => null, processIsAlive: () => false,
      afterOwnerRead: async ({ purpose }) => {
        if (purpose === 'reclaim') { ownerRead(); await mayRemove }
      },
    })
    const stale = await first.acquire()
    expect(stale.state).toBe('stale')
    const reclaimed = stale.reclaim()
    await ownerWasRead
    const replacement = await createEvaluationPromotionApplyClaim({ stateRoot: fixture.stateRoot, prepared }, {
      host: 'test-host', pid: 8703, processStart: 'replacement-owner',
      readProcessStart: async pid => pid === 8703 ? 'replacement-owner' : null, processIsAlive: () => false,
      beforeAcquireAttempt: async () => replacementAttempted(),
    })
    const replacementLease = replacement.acquire()
    await replacementDidAttempt
    continueRemoval()

    expect(await reclaimed).toBe(true)
    const lease = await replacementLease
    expect(lease.acquired).toBe(true)
    expect(await replacement.inspect()).toMatchObject({
      state: 'live', owner: { token: lease.owner.token, pid: 8703 },
    })
    await lease.release()
  })

  it('lists validated attempts but rejects a symlinked attempt record with a classified failure', async () => {
    const fixture = await setup()
    await apply({ stateRoot: fixture.stateRoot, promotionId: 'promotion-apply', repoRoot: fixture.repoRoot })
    await expect(readEvaluationPromotionApplyAttemptEntries(fixture.stateRoot)).resolves.toEqual([
      expect.objectContaining({ records: [
        expect.objectContaining({ phase: 'prepared' }),
        expect.objectContaining({ phase: 'worktree-written' }),
        expect.objectContaining({ phase: 'complete' }),
      ] }),
    ])
    const [name] = await stateFiles(fixture.stateRoot, 'attempts')
    const path = join(applyRoot(fixture.stateRoot), 'attempts', name)
    const outside = join(fixture.root, 'outside-attempt.jsonl')
    await rename(path, outside)
    await symlink(outside, path)

    await expect(readEvaluationPromotionApplyAttemptEntries(fixture.stateRoot)).rejects.toMatchObject({
      code: 'APPLY_PERSISTENCE_FAILED', retryable: true,
    })
  })

  it.each(['', '   '])('rejects a hash-valid attempt journal with an empty branch (%j)', async branch => {
    const fixture = await setup()
    await apply({ stateRoot: fixture.stateRoot, promotionId: 'promotion-apply', repoRoot: fixture.repoRoot })
    await rewriteAttemptEvents(fixture, event => ({ ...event, branch }))

    await expect(readEvaluationPromotionApplyAttemptEntries(fixture.stateRoot)).rejects.toMatchObject({
      code: 'APPLY_PERSISTENCE_FAILED', retryable: true,
    })
  })

  it.each([
    'promotion_digest', 'before_file_digest', 'intended_after_file_digest', 'resulting_definition_digest',
  ])('rejects a hash-valid attempt journal with malformed %s', async field => {
    const fixture = await setup()
    await apply({ stateRoot: fixture.stateRoot, promotionId: 'promotion-apply', repoRoot: fixture.repoRoot })
    await rewriteAttemptEvents(fixture, event => ({
      ...event, [field]: 'not-a-sha256-digest',
      ...(field === 'intended_after_file_digest' && event.phase !== 'prepared'
        ? { observed_after_file_digest: 'not-a-sha256-digest' } : {}),
    }))

    await expect(readEvaluationPromotionApplyAttemptEntries(fixture.stateRoot)).rejects.toMatchObject({
      code: 'APPLY_PERSISTENCE_FAILED', retryable: true,
    })
  })

  it('rejects a hash-valid attempt journal whose later phases diverge from the prepared baseline', async () => {
    const fixture = await setup()
    await apply({ stateRoot: fixture.stateRoot, promotionId: 'promotion-apply', repoRoot: fixture.repoRoot })
    await rewriteAttemptEvents(fixture, event => event.phase === 'prepared'
      ? event
      : { ...event, before_file_digest: event.intended_after_file_digest })

    await expect(readEvaluationPromotionApplyAttemptEntries(fixture.stateRoot)).rejects.toMatchObject({
      code: 'APPLY_PERSISTENCE_FAILED', retryable: true,
    })
  })

  it('rejects a hash-valid attempt journal with an unsafe promotion ID', async () => {
    const fixture = await setup()
    await apply({ stateRoot: fixture.stateRoot, promotionId: 'promotion-apply', repoRoot: fixture.repoRoot })
    await rewriteAttemptEvents(fixture, event => ({ ...event, promotion_id: '../../private-promotion' }))

    await expect(readEvaluationPromotionApplyAttemptEntries(fixture.stateRoot)).rejects.toMatchObject({
      code: 'APPLY_PERSISTENCE_FAILED', retryable: true,
    })
  })

  it.each([
    ['relative canonical target root', fixture => ({ canonical_target_root: 'relative/private-root' })],
    ['non-canonical absolute target root', fixture => ({ canonical_target_root: `${fixture.repoRoot}/../private-root` })],
    ['relative target file', fixture => ({ target_file: 'relative/private-target.json' })],
    ['target file outside its canonical root', fixture => ({ target_file: join(fixture.root, 'outside-target.json') })],
  ])('rejects a hash-valid attempt journal with a %s', async (_label, mutation) => {
    const fixture = await setup()
    await apply({ stateRoot: fixture.stateRoot, promotionId: 'promotion-apply', repoRoot: fixture.repoRoot })
    await rewriteAttemptEvents(fixture, event => ({ ...event, ...mutation(fixture) }))

    await expect(readEvaluationPromotionApplyAttemptEntries(fixture.stateRoot)).rejects.toMatchObject({
      code: 'APPLY_PERSISTENCE_FAILED', retryable: true,
    })
  })

  it('rejects a hash-valid attempt journal with an invalid timestamp', async () => {
    const fixture = await setup()
    await apply({ stateRoot: fixture.stateRoot, promotionId: 'promotion-apply', repoRoot: fixture.repoRoot })
    await rewriteAttemptEvents(fixture, event => ({ ...event, created_at: 'not-an-iso-timestamp' }))

    await expect(readEvaluationPromotionApplyAttemptEntries(fixture.stateRoot)).rejects.toMatchObject({
      code: 'APPLY_PERSISTENCE_FAILED', retryable: true,
    })
  })

  it('uses one effective claim, journal, and Activity when independent Node processes leave one shared start barrier', async () => {
    const fixture = await setup()
    const startReleasePath = join(fixture.root, 'start-release')
    const winnerReadyPath = join(fixture.root, 'winner-ready')
    const winnerReleasePath = join(fixture.root, 'winner-release')
    const children = Array.from({ length: 3 }, (_value, index) => spawnApply(fixture, {
      APPLY_TEST_START_READY_PATH: join(fixture.root, `child-${index}-ready`),
      APPLY_TEST_START_RELEASE_PATH: startReleasePath,
      APPLY_TEST_PAUSE_BOUNDARY: 'prepared',
      APPLY_TEST_READY_PATH: winnerReadyPath,
      APPLY_TEST_RELEASE_PATH: winnerReleasePath,
    }))
    const results = children.map(childResult)
    const observed = []
    results.forEach(result => { result.then(value => observed.push(value)) })
    try {
      await Promise.all(Array.from({ length: 3 }, (_value, index) => waitForPath(join(fixture.root, `child-${index}-ready`))))
      await writeFile(startReleasePath, 'release\n')
      await waitForPath(winnerReadyPath)
      await expect.poll(() => observed.length, { timeout: NODE_TIMEOUT_MS }).toBe(2)
      const losers = [...observed]
      expect(losers).toHaveLength(2)
      expect(losers).toEqual(losers.map(() => expect.objectContaining({
        code: 0, value: expect.objectContaining({
          ok: false, error: expect.objectContaining({
            code: 'APPLY_IN_PROGRESS', retryable: true,
            details: expect.objectContaining({ attempt_id: expect.any(String) }),
          }),
        }),
      })))
      expect(await activityEvents(fixture.stateRoot)).toEqual([])

      await writeFile(winnerReleasePath, 'release\n')
      const settled = await Promise.all(results)
      const [won] = settled.filter(value => value.value.ok)
      expect(won).toMatchObject({ code: 0, value: { ok: true, result: { status: 'applied-to-worktree' } } })
      const retry = spawnApply(fixture)
      children.push(retry)
      await expect(childResult(retry)).resolves.toMatchObject({
        code: 0, value: { ok: true, result: {
          status: 'already-applied', attempt_id: won.value.result.attempt_id,
        } },
      })

      expect(await stateFiles(fixture.stateRoot, 'attempts')).toHaveLength(1)
      expect((await attemptEvents(fixture.stateRoot)).map(event => event.phase))
        .toEqual(['prepared', 'worktree-written', 'complete'])
      expect(await stateFiles(fixture.stateRoot, 'claims')).toEqual([])
      expect(await activityEvents(fixture.stateRoot)).toEqual([
        expect.objectContaining({
          event_id: `journey:evaluation-promotion-apply:${won.value.result.attempt_id}`,
        }),
      ])
    } finally {
      children.forEach(child => {
        if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL')
      })
    }
  }, 75000)
})
