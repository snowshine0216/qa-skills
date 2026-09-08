import { afterEach, describe, expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runReviewRefactorRound } from '../../lib/reviewLoop/runReviewRefactorRound.mjs'
import { reviewRoundPaths } from '../../lib/reviewLoop/reviewRoundPaths.mjs'
import { prepareRefactorOnlyRepair } from '../../lib/reviewLoop/refactorRepairPaths.mjs'

const FEATURE_ID = 'TEST-5B-ACCEPT-SKIP'
const DRAFT_BODY = [
  '- Core',
  '    - Flow',
  '        - <P1> original',
  '            - verify original',
  '',
].join('\n')

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex')
}

async function buildPhase5bRoundFixture({ disposition }) {
  const runDir = await mkdtemp(join(tmpdir(), 'phase5b-accept-skip-'))
  await mkdir(join(runDir, 'context'), { recursive: true })
  await mkdir(join(runDir, 'drafts'), { recursive: true })
  const inputDraft = join(runDir, 'drafts', 'qa_plan_phase4_5_r1.md')
  await writeFile(inputDraft, DRAFT_BODY, 'utf8')
  const paths = reviewRoundPaths({
    phaseId: 'phase5b', featureId: FEATURE_ID, runDir, round: 1,
  })
  await writeFile(paths.reviewOutput, '## Review Summary\n- findings only\n', 'utf8')
  await writeFile(paths.reviewNotes, '## Checkpoint Audit\nfindings only\n', 'utf8')
  await writeFile(paths.reviewDelta, `## Final Disposition\n- ${disposition}\n`, 'utf8')
  await writeFile(join(runDir, 'context', `artifact_lookup_${FEATURE_ID}.md`), '# Lookup\n', 'utf8')
  const task = {
    feature_id: FEATURE_ID,
    generator: 'simplified',
    phase5b_round: 0,
    latest_draft_path: inputDraft,
  }
  await writeFile(join(runDir, 'task.json'), `${JSON.stringify(task, null, 2)}\n`, 'utf8')
  return { runDir, task, paths, inputDraft }
}

describe('runReviewRefactorRound — phase5b accept skips qa-refactor', () => {
  let runDir

  afterEach(async () => {
    if (runDir) await rm(runDir, { recursive: true, force: true })
    runDir = undefined
  })

  it('does not dispatch qa-refactor on accept and copies the input draft bytes', async () => {
    const fixture = await buildPhase5bRoundFixture({ disposition: 'accept' })
    runDir = fixture.runDir
    const dispatched = []

    await runReviewRefactorRound({
      phaseId: 'phase5b',
      featureId: FEATURE_ID,
      runDir,
      task: fixture.task,
      runSingleAgentFn: async (_id, _prompt, _output, meta) => {
        dispatched.push(meta.agentName)
      },
    })

    expect(dispatched).not.toContain('qa-refactor')
    const inputBytes = await readFile(fixture.inputDraft)
    const outputBytes = await readFile(fixture.paths.draft)
    expect(sha256(outputBytes)).toBe(sha256(inputBytes))
  })

  it('still dispatches qa-refactor on return phase5b', async () => {
    const fixture = await buildPhase5bRoundFixture({ disposition: 'return phase5b' })
    runDir = fixture.runDir
    const dispatched = []

    await runReviewRefactorRound({
      phaseId: 'phase5b',
      featureId: FEATURE_ID,
      runDir,
      task: fixture.task,
      runSingleAgentFn: async (_id, _prompt, _output, meta) => {
        dispatched.push(meta.agentName)
      },
    })

    expect(dispatched).toContain('qa-refactor')
  })

  it('dispatches qa-refactor on accept when a pending refactor-only repair exists', async () => {
    const fixture = await buildPhase5bRoundFixture({ disposition: 'accept' })
    runDir = fixture.runDir
    await writeFile(fixture.paths.refactorOutput, 'bad refactor\n', 'utf8')
    await writeFile(fixture.paths.draft, 'bad draft\n', 'utf8')
    await prepareRefactorOnlyRepair({
      phaseId: 'phase5b',
      runDir,
      outputFiles: Object.values(fixture.paths),
      findings: [{
        id: 'rvw_fixed',
        owner: 'phase5b-refactor',
        label: 'phase5b executable steps',
        failure: 'missing observable oracle',
      }],
    })
    const dispatched = []

    await runReviewRefactorRound({
      phaseId: 'phase5b',
      featureId: FEATURE_ID,
      runDir,
      task: fixture.task,
      runSingleAgentFn: async (_id, _prompt, _output, meta) => {
        dispatched.push(meta.agentName)
      },
    })

    expect(dispatched).toContain('qa-refactor')
  })
})
