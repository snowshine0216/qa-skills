import { describe, it, expect, afterEach } from 'vitest'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const REFINE_BIN = resolve('skills/qa-plan-orchestrator/scripts/lib/refine.mjs')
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

  it('exits 0 with REFINE_NOOP when the evidence hash set is unchanged', () => {
    runDir = mkdtempSync(join(tmpdir(), 'qpo-refine-noop-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })

    const contextContent = '# Jira Issue\n\nsummary body'
    writeFileSync(join(runDir, 'context', `jira_issue_${FEATURE_ID}.md`), contextContent)

    writeFileSync(join(runDir, 'qa_plan_final.md'), WELL_INDENTED_PLAN)
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: FEATURE_ID }, null, 2))

    const hash = createHash('sha256').update(Buffer.from(contextContent)).digest('hex')
    writeFileSync(
      join(runDir, 'refine_evidence_manifest.json'),
      JSON.stringify({ hashes: { [`context/jira_issue_${FEATURE_ID}.md`]: hash } }, null, 2),
    )

    const result = spawnSync(process.execPath, [REFINE_BIN, FEATURE_ID, runDir], { encoding: 'utf8' })

    expect(result.status).toBe(0)
    expect(result.stdout).toMatch(/REFINE_NOOP/)
  })
})
