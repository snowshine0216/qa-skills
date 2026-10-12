import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, cpSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { spawnSync } from 'node:child_process'
import { BASH_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { repoRoot } from '../../../../../test-support/testRoots.mjs'
import { CONSUME, overlaySpine, proposal } from './fixtures.mjs'

const REPO_ROOT = repoRoot()
const RUN_SH = join(REPO_ROOT, 'skills', 'qa-plan-orchestrator', 'scripts', 'run.sh')
const dirs = []

afterEach(() => {
  while (dirs.length) rmSync(dirs.pop(), { recursive: true, force: true })
})

function acceptedConsumeNotApplicable() {
  return {
    question_id: 'clq_overlay_consume',
    implicated_property: 'applicability',
    status: 'accepted',
    selected_choice_id: 'ch_not_applicable',
    coverage_coordinates: [{ ...CONSUME }],
    closing_value: { decision: 'not_applicable' },
    choices: [{
      choice_id: 'ch_not_applicable',
      closing_value: { decision: 'not_applicable' },
      impact: 'not_applicable',
    }],
  }
}

function seedRun(featureId) {
  const runDir = mkdtempSync(join(tmpdir(), 'qpo-clarification-s3-'))
  dirs.push(runDir)
  mkdirSync(join(runDir, 'context'), { recursive: true })
  mkdirSync(join(runDir, 'drafts'), { recursive: true })
  mkdirSync(join(runDir, 'clarification'), { recursive: true })
  writeFileSync(join(runDir, 'task.json'), `${JSON.stringify({
    feature_id: featureId,
    generator: 'simplified',
    current_phase: 'phase_2_5_coverage_spine',
    overall_status: 'in_progress',
  })}\n`)
  writeFileSync(join(runDir, 'run.json'), '{}\n')
  writeFileSync(join(runDir, 'coverage_spine.json'), `${JSON.stringify(overlaySpine(['compose', 'consume']), null, 2)}\n`)
  writeFileSync(
    join(runDir, 'clarification', 'candidate_claims.json'),
    `${JSON.stringify([
      proposal({ proposed_closing_values: [] }),
      proposal({
        implicated_property: 'precondition',
        claim_statement: 'The widget is already open.',
        question_text: 'What is the precondition?',
        proposed_closing_values: [],
      }),
    ], null, 2)}\n`,
  )
  writeFileSync(
    join(runDir, 'clarification', 'decisions.json'),
    `${JSON.stringify({ clq_overlay_consume: acceptedConsumeNotApplicable() }, null, 2)}\n`,
  )
  return runDir
}

describe('Stage 3 eyeball evidence', () => {
  it('captures halt stdout, outstanding.json, and overlaid spine from a real run.sh halt', { timeout: 70_000 }, () => {
    const EVIDENCE_DIR = mkdtempSync(join(tmpdir(), 'qpo-clarification-evidence-'))
    dirs.push(EVIDENCE_DIR)
    const featureId = 'WIDGET-S3'
    const runDir = seedRun(featureId)
    const result = spawnSync('bash', [RUN_SH, featureId, '--resume', '--dry-run'], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      timeout: BASH_TIMEOUT_MS,
      env: {
        ...process.env,
        FQPO_RUN_DIR: runDir,
        QA_SKILLS_MAIN_ROOT: runDir,
        TEST_SPAWN_OUTPUT_MODE: 'materialize',
        SPAWN_BRIDGE: 'stub',
      },
    })
    const combined = `${result.stdout}${result.stderr}\nexit: ${result.status}\n`
    expect(combined, combined).toContain('HALT_CLARIFICATION_UNRESOLVED')
    expect(combined).toContain('HALT_REASON:')
    expect(combined).toMatch(/NEXT_ACTION: Fill the original named above, then --resume/)
    expect(result.status, combined).toBe(9)
    expect(combined).not.toContain('Phase v5 analyze')
    expect(combined).not.toContain('Phase 3: Coverage Mapping')

    mkdirSync(EVIDENCE_DIR, { recursive: true })
    writeFileSync(join(EVIDENCE_DIR, 'halt-stdout.txt'), combined)
    cpSync(join(runDir, 'clarification', 'outstanding.json'), join(EVIDENCE_DIR, 'outstanding.json'))
    cpSync(join(runDir, 'coverage_spine.json'), join(EVIDENCE_DIR, 'spine-overlay.json'))

    const outstanding = JSON.parse(readFileSync(join(EVIDENCE_DIR, 'outstanding.json'), 'utf8'))
    expect(outstanding.packet_sha256).toMatch(/^[a-f0-9]{64}$/)
    expect(outstanding.asked_item_count).toBe(2)
    expect(outstanding.transport).toBe('workbook')
    expect(outstanding.workbook_path).toMatch(/clarification-workbook\.xlsx$/)
    const spine = JSON.parse(readFileSync(join(EVIDENCE_DIR, 'spine-overlay.json'), 'utf8'))
    expect(spine['out-of-scope']).toEqual([
      { kind: 'platform', token: CONSUME.token, mode: CONSUME.mode },
    ])
  })
})
