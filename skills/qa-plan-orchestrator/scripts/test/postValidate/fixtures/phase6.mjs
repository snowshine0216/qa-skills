import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { postValidatePhase6 } from "../../../lib/postValidate/postValidatePhase6.mjs"
import { loadState } from "../../../lib/workflowState/runStateIO.mjs"
import { mkdtemp, rm, writeFile, mkdir, readFile } from 'node:fs/promises'
import { writeProjectionPacket } from "../../spineEvidence/fixtures/projectionFixture.mjs"

const DRAFT_WITH_NONCANONICAL_TOP_LAYER = [
  '- Sorting',
  '    - Ascending',
  '        - <P1> scenario alpha',
  '            - Applies to: Library-Report/grid',
  '            - step alpha',
  '',
].join('\n')

const QUALITY_DELTA = '## Verdict\n- return phase6\n'

async function buildFixture(featureId) {
  const runDir = mkdtempSync(join(tmpdir(), 'phase6-layering-'))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  mkdirSync(join(runDir, 'drafts'), { recursive: true })
  writeFileSync(join(runDir, 'drafts', 'qa_plan_phase5b_r1.md'), DRAFT_WITH_NONCANONICAL_TOP_LAYER)
  writeFileSync(join(runDir, 'drafts', 'qa_plan_phase6_r1.md'), DRAFT_WITH_NONCANONICAL_TOP_LAYER)
  writeFileSync(join(runDir, 'context', `quality_delta_${featureId}.md`), QUALITY_DELTA)
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: featureId }, null, 2))
  return runDir
}

const PRE_REQUISITES_TABLE = [
  '## Pre-Requisites',
  '',
  '### Test Fixtures',
  '| Name | Shape | Purpose |',
  '| --- | --- | --- |',
].join('\n')

const DRAFT_UNSATISFIED_CAPABILITY = [
  PRE_REQUISITES_TABLE,
  '| DSH_BasicGrid | grid | tests |',
  'Fixture: DSH_BasicGrid',
  'Provides fixture capabilities: column-axis',
  '',
  '- EndToEnd',
  '    * <P1> Reorder rows on DSH_BasicGrid',
  '        - Requires fixture capabilities: row-axis',
  '        - Open DSH_BasicGrid',
  '            - Drag a row',
  '                - Row order updates',
  '',
].join('\n')

const DRAFT_SATISFIED_CAPABILITY = [
  PRE_REQUISITES_TABLE,
  '| DSH_BasicGrid | grid | tests |',
  'Fixture: DSH_BasicGrid',
  'Provides fixture capabilities: column-axis; axis-cardinality=3',
  '',
  '- EndToEnd',
  '    * <P1> Reorder columns on DSH_BasicGrid',
  '        - Requires fixture capabilities: column-axis; axis-cardinality>=2',
  '        - Open DSH_BasicGrid',
  '            - Drag the third column left',
  '                - Column order updates',
  '',
].join('\n')

const DRAFT_NO_ANNOTATIONS = [
  '- EndToEnd',
  '    * <P1> Open the dashboard',
  '        - Open the dashboard',
  '            - Dashboard loads',
  '',
].join('\n')

async function buildFixtureCompatFixture(featureId, draft) {
  const runDir = mkdtempSync(join(tmpdir(), 'phase6-fixture-compat-'))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  mkdirSync(join(runDir, 'drafts'), { recursive: true })
  writeFileSync(join(runDir, 'drafts', 'qa_plan_phase5b_r1.md'), draft)
  writeFileSync(join(runDir, 'drafts', 'qa_plan_phase6_r1.md'), draft)
  writeFileSync(join(runDir, 'context', `quality_delta_${featureId}.md`), QUALITY_DELTA)
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: featureId }, null, 2))
  return runDir
}

function readPostValidationRecord(runDir, phaseId) {
  return JSON.parse(readFileSync(join(runDir, 'eval', `${phaseId}_post_validation.json`), 'utf8'))
}

export { buildFixture, DRAFT_UNSATISFIED_CAPABILITY, DRAFT_SATISFIED_CAPABILITY, DRAFT_NO_ANNOTATIONS, buildFixtureCompatFixture, readPostValidationRecord }
