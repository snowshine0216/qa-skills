#!/usr/bin/env node
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { isMainModule } from '../../../../lib/isMainModule.mjs'

// Pure: determine what action to take for a single defect
export const computeAction = (key, repoRoot) => {
  const singleAnalysisDir = join(repoRoot, 'output', 'single-defects-analysis', key)
  const planFile = join(singleAnalysisDir, `${key}_TESTING_PLAN.md`)
  const handoffFile = join(singleAnalysisDir, 'tester_handoff.json')

  if (!existsSync(planFile)) return 'analyze'
  if (!existsSync(handoffFile)) return 'rerun'

  // Check plan file is non-empty
  try {
    const stat = readFileSync(planFile)
    if (stat.length === 0) return 'rerun'
  } catch {
    return 'analyze'
  }

  return 'use_existing'
}

// Pure: read existing risk level from tester_handoff.json if present
export const readExistingRisk = (key, repoRoot) => {
  const handoffFile = join(repoRoot, 'output', 'single-defects-analysis', key, 'tester_handoff.json')
  if (!existsSync(handoffFile)) return null
  try {
    const handoff = JSON.parse(readFileSync(handoffFile, 'utf8'))
    return handoff.risk_level ?? null
  } catch {
    return null
  }
}

const isMain = isMainModule(import.meta.url)

if (!isMain) {
  // imported as module — pure functions exported above
} else {

const RUN_DIR = process.argv[2]
const REPO_ROOT = process.argv[3]

if (!RUN_DIR || !REPO_ROOT) {
  console.error('Usage: compute_defect_plan.mjs <run_dir> <repo_root>')
  process.exit(1)
}

const contextDir = join(RUN_DIR, 'context')
const defectIndexPath = join(contextDir, 'defect_index.json')

if (!existsSync(defectIndexPath)) {
  console.error('Missing defect_index.json — run fetch_defects.mjs first')
  process.exit(1)
}

const defectIndex = JSON.parse(readFileSync(defectIndexPath, 'utf8'))

const defects = defectIndex.defects.map((d) => {
  const action = computeAction(d.key, REPO_ROOT)
  const existingRisk = action === 'use_existing' ? readExistingRisk(d.key, REPO_ROOT) : null
  return { ...d, action, existing_risk: existingRisk }
})

const matrix = {
  computed_at: new Date().toISOString(),
  total: defects.length,
  to_analyze: defects.filter((d) => d.action !== 'use_existing').length,
  already_done: defects.filter((d) => d.action === 'use_existing').length,
  defects,
}

writeFileSync(join(contextDir, 'defect_state_matrix.json'), JSON.stringify(matrix, null, 2))
console.log(`Computed plan: ${matrix.to_analyze} to analyze, ${matrix.already_done} cached`)

} // end isMain
