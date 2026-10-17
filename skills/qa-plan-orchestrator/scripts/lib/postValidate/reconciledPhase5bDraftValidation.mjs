import { readFile } from 'node:fs/promises'
import { validateExecutableSteps } from '../reviewContracts/executableStepsContract.mjs'
import { loadDesignVocabulary } from '../promptDrafting/designVocabulary.mjs'
import { assertCurrentPlanSpineCoverage } from '../spineEvidence/planSpineCoverageIo.mjs'
import { loadPhaseSpineProjectionInputs } from '../spineEvidence/spineProjectionIo.mjs'

const defaultReadText = (path) => readFile(path, 'utf8')

export const detachedPhase5bReconciliationState = (state) => ({
  ...state,
  task: { ...state.task },
})

export async function assertReconciledPhase5bDraft(args, dependencies = {}) {
  const {
    readTextFn = defaultReadText,
    loadDesignVocabularyFn = loadDesignVocabulary,
    assertSpineCoverageFn = assertCurrentPlanSpineCoverage,
    loadSpineInputsFn = loadPhaseSpineProjectionInputs,
  } = dependencies
  const { featureId, runDir, state, draftPath, reconciledDraftPath } = args
  if (!reconciledDraftPath || reconciledDraftPath === draftPath) return draftPath

  const [planText, designVocab] = await Promise.all([
    readTextFn(reconciledDraftPath),
    loadDesignVocabularyFn(runDir, featureId),
  ])
  const input = await loadSpineInputsFn({ runDir, featureId, task: state.task })
  const coverage = input
    ? await assertSpineCoverageFn({ runDir, planPath: reconciledDraftPath, planText, includeStrictProof: true }) : null
  const executable = validateExecutableSteps(planText, { designVocab, strictSpineProof: coverage?.strictProof })
  if (!executable.ok) {
    throw new Error(`PHASE5B_RECONCILED_DRAFT_INVALID\n${executable.failures.join('\n')}`)
  }
  return reconciledDraftPath
}
