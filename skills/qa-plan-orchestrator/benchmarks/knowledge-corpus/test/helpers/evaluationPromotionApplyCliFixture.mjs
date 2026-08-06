import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, realpath, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { promisify } from 'node:util'
import {
  createPromotionDecision,
  createPromotionPacket,
} from '../../../../../../tools/knowledge-dashboard/lib/evaluationPromotionModel.mjs'
import {
  createEffectFromPacket,
  decisionEffectFromRecord,
} from '../../../../../../tools/knowledge-dashboard/lib/evaluationPromotionPolicy.mjs'
import { requestEffect } from '../../../../../../tools/knowledge-dashboard/lib/evaluationReplayModel.mjs'
import { suiteDefinitionBinding } from '../../../../../../tools/knowledge-dashboard/lib/evaluationReplayInput.mjs'
import { definitionDigest } from '../../lib/evaluationCaseDefinition.mjs'
import { stableStringify } from '../../lib/suite.mjs'
import { commonDefinition } from '../evaluationCaseDefinition.fixture.mjs'

const execute = promisify(execFile)
const targetFor = suite => `skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/cases/${suite}-retrieval.json`
const definition = (caseId, query) => ({ ...commonDefinition(), case_id: caseId, query })

const draftRecord = ({ suite, kind, base, proposed }) => Object.freeze({
  schema_version: 2, definition_schema_version: 1, draft_id: 'draft-cli', kind,
  case_id: proposed.case_id, target_suite: suite, definition: proposed,
  definition_digest: definitionDigest(proposed), enabled: false, application_state: 'not-enabled',
  completeness: 'complete', replay_eligibility: { eligible: true, refusal: null },
  actor: 'cli-author', created_at: '2026-08-06T00:00:00.000Z',
  series_id: `${kind}:${suite}:${proposed.case_id}`,
  ...(kind === 'edit' ? { base_case_id: base.case_id, base_case_digest: definitionDigest(base) } : {}),
})

const replayRecord = (draft, outputPath, resultDigest) => Object.freeze({
  schema_version: 2, run_id: `eval-${draft.target_suite}-cli`,
  request_id: '11111111-1111-4111-8111-111111111111', definition_origin: 'draft',
  case_id: draft.case_id, draft_id: draft.draft_id, suite: draft.target_suite,
  definition_digest: draft.definition_digest,
  ...(draft.base_case_id ? { base_case_id: draft.base_case_id, base_case_digest: draft.base_case_digest } : {}),
  status: 'completed', retryable: false, percent: 100, progress: [],
  output_path: outputPath, retry_of: null,
  created_at: '2026-08-06T01:00:00.000Z', updated_at: '2026-08-06T01:01:00.000Z',
  ended_at: '2026-08-06T01:01:00.000Z', error: null,
  result_digest: resultDigest, passed: true,
  case_count: 1, mutation_count: 0, network_attempts: 0,
})

const replayManifest = (draft, replay) => ({
  schema_version: 1, suite: draft.target_suite, definition_origin: 'draft',
  case_id: draft.case_id, draft_id: draft.draft_id, definition_digest: draft.definition_digest,
  suite_definition_binding: suiteDefinitionBinding(draft.target_suite, draft.definition_digest),
  ...(draft.base_case_id ? { base_case_id: draft.base_case_id, base_case_digest: draft.base_case_digest } : {}),
  source_snapshot_id: draft.definition.source_snapshot_id,
  knowledge_snapshot_id: draft.definition.knowledge_snapshot_id,
  runner_version: 'knowledge-corpus-v1', request_id: replay.request_id,
})
const replayResult = (draft, replay) => ({
  schema_version: 1, suite: draft.target_suite, offline: true,
  definition_digest: draft.definition_digest,
  suites: [{ suite: draft.target_suite, summary: { failed: 0 }, cases: [{ case_id: draft.case_id, passed: true }] }],
  mutations: [], network_attempts: [], passed: true, definition_origin: 'draft',
  draft_id: draft.draft_id,
  ...(draft.base_case_digest ? { base_case_digest: draft.base_case_digest } : {}),
  request_id: replay.request_id,
})

const saveEvidence = async ({ stateRoot, draft, replay, base, decision }) => {
  const packet = createPromotionPacket({
    promotionId: 'promotion-cli',
    request: { request_id: '22222222-2222-4222-8222-222222222222', actor: 'cli-author' },
    draft, replays: [replay], governed: draft.kind === 'edit' ? { definition: base } : null,
    createdAt: '2026-08-06T02:00:00.000Z',
  })
  const terminal = createPromotionDecision({
    packet,
    request: {
      request_id: '33333333-3333-4333-8333-333333333333', decision,
      reviewer: 'cli-reviewer', reason: decision === 'approved' ? null : 'Terminal review.',
    },
    decidedAt: '2026-08-06T03:00:00.000Z',
  })
  const paths = {
    promotion: join(stateRoot, 'evaluation-promotions/promotions/promotion-cli.json'),
    creationRequest: join(stateRoot, `evaluation-promotions/requests/${packet.request_id}.json`),
    decision: join(stateRoot, 'evaluation-promotions/decisions/promotion-cli.jsonl'),
    decisionRequest: join(stateRoot, `evaluation-promotions/requests/${terminal.request_id}.json`),
    draft: join(stateRoot, 'evaluation-drafts/draft-cli.json'),
    replay: join(stateRoot, `evaluation-replays/jobs/${replay.run_id}.json`),
    replayRequest: join(stateRoot, `evaluation-replays/requests/${replay.request_id}.json`),
    manifest: join(replay.output_path, 'input/manifest.json'),
    definition: join(replay.output_path, 'input/definition.json'),
    result: join(replay.output_path, 'result.json'),
    resultDigest: join(replay.output_path, 'result-digest.txt'),
  }
  await Promise.all(Object.values(paths).map(path => mkdir(dirname(path), { recursive: true })))
  await Promise.all([
    writeFile(paths.promotion, `${JSON.stringify(packet, null, 2)}\n`),
    writeFile(paths.creationRequest, `${JSON.stringify({
      schema_version: 1, request_id: packet.request_id,
      effect: createEffectFromPacket(packet), promotion_id: packet.promotion_id,
    }, null, 2)}\n`),
    writeFile(paths.decision, `${JSON.stringify(terminal)}\n`),
    writeFile(paths.decisionRequest, `${JSON.stringify({
      schema_version: 1, request_id: terminal.request_id,
      effect: decisionEffectFromRecord(terminal), promotion_id: packet.promotion_id,
    }, null, 2)}\n`),
    writeFile(paths.draft, `${JSON.stringify(draft, null, 2)}\n`),
    writeFile(paths.replay, `${JSON.stringify(replay, null, 2)}\n`),
    writeFile(paths.replayRequest, `${JSON.stringify({
      schema_version: 1, request_id: replay.request_id,
      effect: requestEffect(replay), run_id: replay.run_id,
    }, null, 2)}\n`),
    writeFile(paths.manifest, `${JSON.stringify(replayManifest(draft, replay), null, 2)}\n`),
    writeFile(paths.definition, `${JSON.stringify(draft.definition, null, 2)}\n`),
    writeFile(paths.result, stableStringify(replayResult(draft, replay))),
    writeFile(paths.resultDigest, `${replay.result_digest}\n`),
  ])
  return { packet, paths }
}

export const createCliApplyFixture = async ({
  suite = 'phase0', kind = 'edit', branch = 'feature/cli-apply', decision = 'approved',
  otherSuiteCollision = false,
} = {}) => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'evaluation-promotion-cli-')))
  const repoRoot = join(root, 'repo')
  const stateRoot = join(root, 'state')
  const evaluationRoot = join(root, 'evaluation')
  await mkdir(repoRoot)
  await execute('git', ['init', '-q', '-b', branch], { cwd: repoRoot })
  const caseId = suite === 'phase0' ? 'P0-cli' : 'XF-cli'
  const base = definition(caseId, 'base query')
  const proposed = definition(caseId, 'promoted query')
  const draft = draftRecord({ suite, kind, base, proposed })
  const runId = `eval-${draft.target_suite}-cli`
  const provisional = { request_id: '11111111-1111-4111-8111-111111111111' }
  const resultBytes = stableStringify(replayResult(draft, provisional))
  const resultDigest = `sha256:${createHash('sha256').update(resultBytes).digest('hex')}`
  const replay = replayRecord(draft, join(evaluationRoot, runId), resultDigest)
  const targetFile = join(repoRoot, targetFor(suite))
  const otherSuite = suite === 'phase0' ? 'phase45' : 'phase0'
  const originalCases = kind === 'edit' ? [base] : []
  const otherCases = otherSuiteCollision ? [proposed] : []
  await mkdir(dirname(targetFile), { recursive: true })
  await Promise.all([
    writeFile(targetFile, stableStringify({ schema_version: 1, suite, cases: originalCases })),
    writeFile(join(repoRoot, targetFor(otherSuite)), stableStringify({
      schema_version: 1, suite: otherSuite, cases: otherCases,
    })),
  ])
  await execute('git', ['add', '.'], { cwd: repoRoot })
  await execute('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', 'commit', '-qm', 'fixture'], { cwd: repoRoot })
  const evidence = await saveEvidence({ stateRoot, draft, replay, base, decision })
  return {
    root, repoRoot, stateRoot, evaluationRoot, targetFile, base, proposed, draft, replay, ...evidence,
    args: ['--state-root', stateRoot, '--promotion', 'promotion-cli', '--repo-root', repoRoot],
    targetBytes: () => readFile(targetFile, 'utf8'),
  }
}
