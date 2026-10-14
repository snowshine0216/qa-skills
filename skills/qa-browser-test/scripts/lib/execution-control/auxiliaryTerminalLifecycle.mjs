import { join } from 'node:path'
import { readJson } from '../../../../../lib/json-io.mjs'
import { assertPublishedExplorationAuxiliary,
  validateExplorationAuxiliaryWork } from './auxiliaryWork.mjs'
import { readActionBudget, settleActionBudget } from '../exploration/actionBudget.mjs'
import { projectCharterDisposition,
  appendCharterDisposition } from '../exploration/charterJournal.mjs'
import { exactExplorationCommitAuthority } from '../exploration/admissionAuthority.mjs'
import { readCommittedExecutionPolicy } from './policyRepository.mjs'
import { settleAuxiliaryBudget } from './auxiliaryBudget.mjs'

export function finalizeAuxiliaryTerminal(input) {
  return input.manifest.subtype === 'exploration' ? finalizeExplorationTerminal(input)
    : settleAuxiliaryBudget(input.runDir, input.manifest, input.result.generation)
}

export async function finalizeExplorationTerminal({
  runDir, manifest, result, terminalReceipt, commitClaim, publishDisposition,
}) {
  if (manifest.subtype !== 'exploration') return null
  const budget = await settleActionBudget({ runDir, auxId: result.aux_id,
    generation: result.generation, terminalReceipt, commitClaim })
  if (publishDisposition) await publishDisposition({ runDir, manifest, result,
    terminalReceipt, commitClaim, budget })
  else {
    const record = await projectCharterDisposition({ runDir, result, terminalReceipt })
    await appendCharterDisposition(runDir, record, { commitClaim })
  }
  return budget
}

export async function readSettledExplorationManifest(
  runDir, auxId, generation, suppliedResult, suppliedReceipt,
) {
  const [manifest, result, receipt] = await Promise.all([
    readJson(join(runDir, 'auxiliary', auxId, 'manifest.json'), null),
    suppliedResult ?? readJson(join(runDir, 'auxiliary', auxId, 'result.json'), null),
    suppliedReceipt ?? readJson(join(runDir, 'auxiliary', auxId, 'attempts',
      String(generation), 'terminal_actor_receipt.json'), null),
  ])
  if (manifest?.subtype !== 'exploration'
      || receipt?.schema_version !== 'qbt-auxiliary-terminal-receipt/v1'
      || receipt.aux_id !== auxId || receipt.generation !== generation) return null
  try {
    const budget = await readActionBudget(runDir, auxId, generation)
    if (budget.status === 'reserved') await assertPublishedExplorationAuxiliary(runDir, manifest)
    else if (budget.status === 'settled') {
      validateExplorationAuxiliaryWork(manifest)
      const committed = await readCommittedExecutionPolicy(runDir)
      const exact = await exactExplorationCommitAuthority({ runDir, auxId,
        generation: String(generation), manifest,
        policyDigest: committed?.pointer?.policy_digest, policy: committed?.policy, receipt })
      if (!exact) return null
    } else return null
    await projectCharterDisposition({ runDir, result, terminalReceipt: receipt })
    return manifest
  } catch { return null }
}
