import { mkdirSync, readFileSync, writeFileSync, cpSync, existsSync, readdirSync } from 'node:fs'

import { dirname, join } from 'node:path'
import { expect } from 'vitest'
import { promoteAndWriteFinalPlan } from '../../lib/final/phase7PlanPromotion.mjs'
import { CLOSURE_FILENAME } from '../../lib/clarification/closure.mjs'
import { AUTOMATION_REQUIREMENTS_FILENAME, planSha256 } from '../../lib/automationRequirements/schema.mjs'

function rewriteTmpPaths(text, runDir) {
  return text.split(runDir).join('.')
}

function copySanitized(from, to, runDir) {
  mkdirSync(dirname(to), { recursive: true })
  if (from.endsWith('.json') || from.endsWith('.md')) {
    writeFileSync(to, rewriteTmpPaths(readFileSync(from, 'utf8'), runDir))
    return
  }
  cpSync(from, to)
}

export async function captureClosedPublication(closedDir, EVIDENCE_DIR, FEATURE) {
  await promoteAndWriteFinalPlan({
    featureId: FEATURE,
    runDir: closedDir,
    state: {
      task: { generator: 'simplified', current_phase: 'phase_7_finalization', latest_draft_path: 'drafts/qa_plan_phase6_r1.md' },
      run: {},
    },
    pendingReview: null,
  })
  const closedOut = join(EVIDENCE_DIR, 'closed')
  mkdirSync(closedOut, { recursive: true })
  for (const name of ['qa_plan_final.md', AUTOMATION_REQUIREMENTS_FILENAME, CLOSURE_FILENAME]) {
    copySanitized(join(closedDir, name), join(closedOut, name), closedDir)
  }
  expect(existsSync(join(closedDir, 'clarification-packet.json'))).toBe(false)
  expect(existsSync(join(closedDir, 'clarification-workbook.xlsx'))).toBe(false)
  const planText = readFileSync(join(closedOut, 'qa_plan_final.md'), 'utf8')
  const sidecar = JSON.parse(readFileSync(join(closedOut, AUTOMATION_REQUIREMENTS_FILENAME), 'utf8'))
  const closure = JSON.parse(readFileSync(join(closedOut, CLOSURE_FILENAME), 'utf8'))
  expect(sidecar.plan_sha256).toBe(planSha256(planText))
  expect(closure.plan_sha256).toBe(planSha256(planText))
  expect(sidecar.clarification_sha256).toBe(closure.clarification_sha256)
  expect(closure.claims[0].properties.every((row) => row.question_id === null)).toBe(true)
}

export function captureUnresolvedArtifacts(unresolvedDir, EVIDENCE_DIR) {
  const unresolvedOut = join(EVIDENCE_DIR, 'unresolved')
  mkdirSync(unresolvedOut, { recursive: true })
  mkdirSync(join(unresolvedOut, 'clarification'), { recursive: true })
  expect(existsSync(join(unresolvedDir, 'qa_plan_final.md'))).toBe(false)
  expect(existsSync(join(unresolvedDir, AUTOMATION_REQUIREMENTS_FILENAME))).toBe(false)
  expect(existsSync(join(unresolvedDir, CLOSURE_FILENAME))).toBe(false)
  copySanitized(
  join(unresolvedDir, 'clarification', 'outstanding.json'),
  join(unresolvedOut, 'clarification', 'outstanding.json'),
  unresolvedDir,
  )
  const clarificationRoot = join(unresolvedDir, 'clarification')
  for (const name of readdirSync(clarificationRoot)) {
    if (name === 'outstanding.json' || name === 'candidate_claims.json') continue
    cpSync(join(clarificationRoot, name), join(unresolvedOut, 'clarification', name), { recursive: true })
  }
  expect(existsSync(join(unresolvedOut, 'clarification', 'outstanding.json'))).toBe(true)
}
