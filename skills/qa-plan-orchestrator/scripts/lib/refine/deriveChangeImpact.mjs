// PURE: replace ## Change-impact findings from current generator-visible GitHub.
// Frozen-bound and leftover comprehensive Refine skip; live simplified (including
// omitted generator) re-mints and re-inserts. I/O lives in deriveChangeImpactForRun.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { readJson, readJsonOrFailure } from '../../../../../lib/json-io.mjs'
import { generatorVisibleTraceabilityRows } from '../changeImpact/githubTraceability.mjs'
import { mintFindings } from '../changeImpact/mintFindings.mjs'
import { insertChangeImpactSection, renderFindings } from '../changeImpact/renderFindings.mjs'
import { scoreFindings } from '../changeImpact/scoreFindings.mjs'

export function deriveChangeImpact({ plan, traceabilityText, platformMatrix, frozenBound, generator }) {
  if (frozenBound === true) return plan
  if (generator === 'comprehensive') return plan
  const atoms = mintFindings(generatorVisibleTraceabilityRows(traceabilityText), platformMatrix)
  return insertChangeImpactSection(plan, renderFindings(scoreFindings(atoms, plan)))
}

async function loadTraceabilityText(runDir, featureId) {
  try {
    return await readFile(join(runDir, 'context', `github_traceability_${featureId}.md`), 'utf8')
  } catch (err) {
    if (err && err.code === 'ENOENT') return ''
    throw err
  }
}

function spineObject(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {}
}

async function loadDeriveInputs(runDir, featureId) {
  const task = await readJson(join(runDir, 'task.json'), {})
  const spine = spineObject((await readJsonOrFailure(join(runDir, 'coverage_spine.json'), {})).value)
  return {
    frozenBound: Boolean(task?.frozen_evidence),
    generator: task?.generator,
    platformMatrix: Array.isArray(spine.platform_matrix) ? spine.platform_matrix : [],
    traceabilityText: await loadTraceabilityText(runDir, featureId),
  }
}

export async function deriveChangeImpactForRun({ plan, runDir, featureId }) {
  return deriveChangeImpact({ plan, ...await loadDeriveInputs(runDir, featureId) })
}
