import { describe, it, expect, afterEach } from 'vitest'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { resolveDecisionContext, buildCapabilityLifecycleFingerprint } from '../lib/featureRouting/decisionContext.mjs'
import { NODE_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'

// File-relative so the path is identical whether the run starts at the repository
// root or in skills/qa-plan-orchestrator (drift-remediation plan §3.2).
const REFINE_BIN = fileURLToPath(new URL('../lib/refine.mjs', import.meta.url))
const FEATURE_ID = 'BCIN-9101'

const WELL_INDENTED_PLAN = [
  'Plan',
  '- Cat',
  '    - Sub',
  '        - <P1> Existing scenario',
  '            - step one',
].join('\n')

describe('runRefine — REFINE_NOOP subprocess smoke (Task 5.5 Step 5)', () => {
  let runDir

  afterEach(() => {
    if (runDir) {
      rmSync(runDir, { recursive: true, force: true })
      runDir = undefined
    }
  })

  it('exits 0 with REFINE_NOOP when the evidence hash set is unchanged', async () => {
    runDir = mkdtempSync(join(tmpdir(), 'qpo-refine-noop-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })

    const contextContent = '# Jira Issue\n\nsummary body'
    writeFileSync(join(runDir, 'context', `jira_issue_${FEATURE_ID}.md`), contextContent)

    writeFileSync(join(runDir, 'qa_plan_final.md'), WELL_INDENTED_PLAN)
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: FEATURE_ID }, null, 2))

    // ADR 0025: the decision gate now resolves BEFORE the no-op check, so this
    // no-op fixture needs a complete decision too — an isolated shard (never
    // the committed references/parity-map/) is the simplest supply that
    // doesn't touch task.json's shape. capability_applicability=not-applicable
    // keeps this fixture out of the capability lane, which isn't its subject.
    const parityMapDir = mkdtempSync(join(tmpdir(), 'fqpo-parity-map-noop-'))
    writeFileSync(join(parityMapDir, `${FEATURE_ID}.json`), JSON.stringify({
      schema_version: 1,
      feature_key: FEATURE_ID,
      entry: { feature_type: 'enhancement', capability_applicability: 'not-applicable' },
    }, null, 2))
    const env = { ...process.env, FQPO_PARITY_MAP_DIR: parityMapDir }

    const hash = createHash('sha256').update(Buffer.from(contextContent)).digest('hex')
    // Since revision 25 the run's full evidence-hash set also carries a
    // `capability:lifecycle` key (decision + article state) — a baseline
    // manifest that omits it would make isRefineNoop see a changed key SET
    // and (correctly) refuse to treat this as a no-op. Computed honestly via
    // the real resolver (not hand-typed) so it can never silently drift from
    // runRefine's own logic.
    const decisionContext = await resolveDecisionContext({
      featureId: FEATURE_ID, task: {}, env, allowTaskSelfHeal: true,
    })
    const lifecycleHash = await buildCapabilityLifecycleFingerprint({ decisionContext })
    writeFileSync(
      join(runDir, 'refine_evidence_manifest.json'),
      JSON.stringify({
        hashes: {
          [`context/jira_issue_${FEATURE_ID}.md`]: hash,
          'capability:lifecycle': lifecycleHash,
        },
      }, null, 2),
    )

    const result = spawnSync(process.execPath, [REFINE_BIN, FEATURE_ID, runDir], { timeout: NODE_TIMEOUT_MS, encoding: 'utf8', env })

    expect(result.status, `stdout:\n${result.stdout}\nstderr:\n${result.stderr}`).toBe(0)
    expect(result.stdout).toMatch(/REFINE_NOOP/)
  })
})
