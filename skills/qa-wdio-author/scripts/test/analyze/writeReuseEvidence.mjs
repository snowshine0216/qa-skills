import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { reuseEvidencePath } from '../../../../../lib/wdio/reuse/readReuseEvidence.mjs'

function notApplicableOperations(contract) {
  return (Array.isArray(contract?.selected_cases) ? contract.selected_cases : []).flatMap((testCase) =>
    (Array.isArray(testCase?.procedure?.steps) ? testCase.procedure.steps : []).map((step, index) => ({
      id: `fixture-${testCase.id}-${index + 1}`,
      caseStepRefs: [`${testCase.id}#${index + 1}`],
      behavior: String(step?.action || 'fixture non-UI step'),
      searches: [],
      similarSpecs: [],
      candidates: [],
      decision: 'not-applicable',
      ownerPath: '',
      method: '',
      minimalChange: '',
      newSurfaceReason: '',
    })),
  )
}

export async function writeReuseEvidence(runDir, checkoutRoot, contract) {
  const sourceRevision = execFileSync(
    'git', ['rev-parse', 'HEAD'], { cwd: checkoutRoot, encoding: 'utf8' },
  ).trim()
  await writeJsonAtomic(join(runDir, 'context', 'source_inventory.json'), {
    checkout_root: checkoutRoot,
    wdio_paths: [],
  })
  await writeJsonAtomic(reuseEvidencePath(runDir), {
    version: 'wdio-page-object-reuse/v1',
    sourceRevision,
    newPageObjectFiles: [],
    operations: notApplicableOperations(contract),
  })
}
