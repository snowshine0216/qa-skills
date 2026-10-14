import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { assertScenarioActionQuality } from '../final/assertScenarioActionQuality.mjs'
import { assertCurrentPlanSpineCoverage } from '../spineEvidence/planSpineCoverageIo.mjs'
import { restoreAcceptedSpineAuthority } from '../spineEvidence/spineCoverageAttempt.mjs'
import { rollbackRefineAuthorityTransaction } from './refineAuthorityTransaction.mjs'
import { assertReentryTree } from '../final/publishedPlanRecord.mjs'

async function runPreflight({ runDir, plannedCommit, task }) {
  assertScenarioActionQuality(plannedCommit)
  // #966: the shared layer-tree check (outline when the run has one, canonical layers otherwise).
  await assertReentryTree({ runDir, task, content: plannedCommit })
  if (task.spine_coverage_contract_version === 1) {
    await assertCurrentPlanSpineCoverage({
      runDir,
      planPath: join(runDir, 'qa_plan_final.md'),
      planText: plannedCommit,
    })
  }
}

export async function assertRefinePublicationReady({ runDir, plannedCommit, task, spineTransaction }) {
  try {
    await runPreflight({ runDir, plannedCommit, task })
  } catch (error) {
    const restored = await rollbackRefineAuthorityTransaction(runDir)
    if (!restored && spineTransaction) {
      await restoreAcceptedSpineAuthority(runDir, spineTransaction.priorAuthority)
      await writeFile(join(runDir, 'context', 'spine_coverage_receipt.json'), spineTransaction.priorReceipt)
    }
    throw error
  }
}
