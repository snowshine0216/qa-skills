import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, readFile, realpath, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { promisify } from 'node:util'
import {
  createPromotionDecision,
  createPromotionPacket,
} from '../../../../../../tools/knowledge-dashboard/lib/evaluationPromotionModel.mjs'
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

const replayRecord = draft => Object.freeze({
  schema_version: 2, run_id: `eval-${draft.target_suite}-cli`,
  request_id: '11111111-1111-4111-8111-111111111111', definition_origin: 'draft',
  case_id: draft.case_id, draft_id: draft.draft_id, suite: draft.target_suite,
  definition_digest: draft.definition_digest,
  ...(draft.base_case_id ? { base_case_id: draft.base_case_id, base_case_digest: draft.base_case_digest } : {}),
  status: 'completed', retryable: false, percent: 100, progress: [],
  output_path: '/untrusted/evaluation/eval-cli', retry_of: null,
  created_at: '2026-08-06T01:00:00.000Z', updated_at: '2026-08-06T01:01:00.000Z',
  ended_at: '2026-08-06T01:01:00.000Z', error: null,
  result_digest: `sha256:${'a'.repeat(64)}`, passed: true,
  case_count: 1, mutation_count: 0, network_attempts: 0,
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
    decision: join(stateRoot, 'evaluation-promotions/decisions/promotion-cli.jsonl'),
    draft: join(stateRoot, 'evaluation-drafts/draft-cli.json'),
    replay: join(stateRoot, `evaluation-replays/jobs/${replay.run_id}.json`),
  }
  await Promise.all(Object.values(paths).map(path => mkdir(dirname(path), { recursive: true })))
  await Promise.all([
    writeFile(paths.promotion, `${JSON.stringify(packet, null, 2)}\n`),
    writeFile(paths.decision, `${JSON.stringify(terminal)}\n`),
    writeFile(paths.draft, `${JSON.stringify(draft, null, 2)}\n`),
    writeFile(paths.replay, `${JSON.stringify(replay, null, 2)}\n`),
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
  await mkdir(repoRoot)
  await execute('git', ['init', '-q', '-b', branch], { cwd: repoRoot })
  const caseId = suite === 'phase0' ? 'P0-cli' : 'XF-cli'
  const base = definition(caseId, 'base query')
  const proposed = definition(caseId, 'promoted query')
  const draft = draftRecord({ suite, kind, base, proposed })
  const replay = replayRecord(draft)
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
  const evidence = await saveEvidence({ stateRoot, draft, replay, base, decision })
  return {
    root, repoRoot, stateRoot, targetFile, base, proposed, draft, replay, ...evidence,
    args: ['--state-root', stateRoot, '--promotion', 'promotion-cli', '--repo-root', repoRoot],
    targetBytes: () => readFile(targetFile, 'utf8'),
  }
}
