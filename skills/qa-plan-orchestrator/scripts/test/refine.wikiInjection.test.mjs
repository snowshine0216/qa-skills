// S10 finding #3, the integration half: `--refine` is a second, complete
// finalization path, and before S10 it ran NONE of phase7's post-finalization
// work. Verified at the time by `grep -c "wiki\|injectKnowledge"` returning 0
// for scripts/lib/refine.mjs and for every module under scripts/lib/refine/.
// The consequence: BCIN-8194 finalized through --refine and left no
// knowledge/raw/qa-plan-orchestrator/BCIN-8194/ at all — the run's own lessons
// never reached the wiki.
//
// Subprocess, because the claim is about the real refine binary's behaviour,
// not about a function this test could call directly. Modelled on the apply
// smoke in refine.runSmoke.test.mjs.
//
// Hermetic via KNOWLEDGE_DIR: the hook collects from the run dir (which always
// holds qa_plan_final.md), so it WILL write. Every subprocess here is pointed
// at a throwaway knowledge base, and the repo's own knowledge/ tree is asserted
// untouched.
import { describe, it, expect, afterEach } from 'vitest'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { NODE_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'

const REFINE_BIN = fileURLToPath(new URL('../lib/refine.mjs', import.meta.url))
const REPO_ROOT = fileURLToPath(new URL('../../../../', import.meta.url))
const FEATURE_ID = 'BCIN-9401'

const BASELINE_PLAN = [
  'Plan',
  '- Cat',
  '    - Sub',
  '        - <P1> Existing scenario A',
  '            - Applies to: Library-Report/authoring',
  '                - Open the report editor and save scenario A.',
  '                    - The saved report retains scenario A configuration.',
  '        - <P2> Existing scenario B',
  '            - Applies to: Library-Report/authoring',
  '                - Open the report editor and save scenario B.',
  '                    - The saved report retains scenario B configuration.',
].join('\n')

const hashOf = (content) => createHash('sha256').update(Buffer.from(content)).digest('hex')

function declareDecision(featureId) {
  const mapDir = mkdtempSync(join(tmpdir(), 'fqpo-parity-map-'))
  writeFileSync(join(mapDir, `${featureId}.json`), JSON.stringify({
    schema_version: 1,
    feature_key: featureId,
    entry: { feature_type: 'enhancement', capability_applicability: 'not-applicable' },
  }, null, 2))
  return mapDir
}

function seedRefineReadyRun(runDir) {
  mkdirSync(join(runDir, 'context'), { recursive: true })
  mkdirSync(join(runDir, 'clarification'), { recursive: true })
  writeFileSync(join(runDir, 'clarification', 'candidate_claims.json'), '[]\n')
  const jiraContent = '# Jira Issue\n\nsummary'
  writeFileSync(join(runDir, 'context', `jira_issue_${FEATURE_ID}.md`), jiraContent)
  writeFileSync(join(runDir, 'context', `figma_capture_late_${FEATURE_ID}.md`), 'late figma capture body')
  writeFileSync(join(runDir, 'qa_plan_final.md'), BASELINE_PLAN)
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: FEATURE_ID }, null, 2))
  writeFileSync(
    join(runDir, 'refine_evidence_manifest.json'),
    JSON.stringify({ hashes: { [`context/jira_issue_${FEATURE_ID}.md`]: hashOf(jiraContent) } }, null, 2),
  )
  writeFileSync(join(runDir, 'refine_dispositions.json'), JSON.stringify({
    dispositions: [
      { scenario_title: '<P1> Existing scenario A', disposition: 'no-change', reason: 'untouched' },
      {
        scenario_title: '<P2> Existing scenario B',
        disposition: 'merge-into',
        target_title: '<P1> Existing scenario A',
        reason: 'late figma capture shows B folded into A',
      },
    ],
  }, null, 2))
}

describe('runRefine — post-finalization wiki hook (finding #3)', () => {
  let runDir
  let knowledgeDir

  const runRefine = (extraEnv = {}) => spawnSync(process.execPath, [REFINE_BIN, FEATURE_ID, runDir], {
    timeout: NODE_TIMEOUT_MS,
    encoding: 'utf8',
    env: {
      ...process.env,
      SPAWN_BRIDGE: 'orchestrator',
      KNOWLEDGE_DIR: knowledgeDir,
      FQPO_PARITY_MAP_DIR: declareDecision(FEATURE_ID),
      ...extraEnv,
    },
  })

  afterEach(() => {
    for (const dir of [runDir, knowledgeDir]) {
      if (dir) rmSync(dir, { recursive: true, force: true })
    }
    runDir = undefined
    knowledgeDir = undefined
  })

  function newRound(prefix) {
    runDir = mkdtempSync(join(tmpdir(), prefix))
    knowledgeDir = mkdtempSync(join(tmpdir(), 'qpo-refine-kb-'))
    seedRefineReadyRun(runDir)
  }

  it('runs the same wiki-injection hook phase7 runs, after the plan is committed', () => {
    newRound('qpo-refine-wiki-')

    const result = runRefine()

    expect(result.status, `stdout:\n${result.stdout}\nstderr:\n${result.stderr}`).toBe(0)
    expect(result.stdout).toMatch(/REFINE_APPLIED/)
    // The hook reached injectKnowledge and got far enough to need the
    // qa-wiki-compiler subagent. Before S10 no wiki work happened on this path
    // at all — refine.mjs and every module under refine/ contained zero
    // references to it.
    expect(result.stdout).toMatch(/SPAWN_MANIFEST: .*\.orch-phase7-wiki-compile-manifest\.json/)
    // Ordering matches phase7: hook strictly after the commit.
    expect(result.stdout.indexOf('REFINE_APPLIED')).toBeLessThan(result.stdout.indexOf('.orch-phase7-wiki-compile-manifest'))
  })

  it('collects this run own output into knowledge/raw under the run key', () => {
    newRound('qpo-refine-wiki-collect-')

    runRefine()

    const collected = join(runDir, '.staging', 'wiki', 'qa-plan-orchestrator', FEATURE_ID)
    expect(existsSync(collected)).toBe(true)
    expect(existsSync(join(collected, 'qa_plan_final.md'))).toBe(true)
  })

  it('writes nothing into the repo knowledge tree', () => {
    newRound('qpo-refine-wiki-clean-')

    runRefine()

    expect(existsSync(join(REPO_ROOT, 'knowledge', 'raw', 'qa-plan-orchestrator', FEATURE_ID))).toBe(false)
  })

  it('skips the hook in eval mode, matching phase7', () => {
    newRound('qpo-refine-wiki-eval-')

    const result = runRefine({ EVAL_FIXTURES_DIR: '/nonexistent/fixtures' })

    expect(result.stdout).toMatch(/REFINE_APPLIED/)
    expect(result.stdout).toMatch(/Skipping knowledge injection in eval mode/)
    expect(existsSync(join(knowledgeDir, 'raw', 'qa-plan-orchestrator', FEATURE_ID))).toBe(false)
  })
})
