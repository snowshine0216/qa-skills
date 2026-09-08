import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { readJson, writeFileAtomic } from '../../../../../lib/json-io.mjs'
import { loadClarificationProposals } from './claims.mjs'
import { claimsFromProposals } from './closedClaims.mjs'
import { renderCoveringBrief } from './coveringBrief.mjs'
import { loadClarificationDecisions } from './overlayIo.mjs'

function loadCoveringProposals(runDir) {
  const path = join(runDir, 'clarification', 'candidate_claims.json')
  if (!existsSync(path)) return []
  return loadClarificationProposals({ runDir })
}

export async function prependCoveringBrief(runDir, pending) {
  if (pending?.action !== 'draft' || !pending?.prompt_path) return pending
  const proposals = loadCoveringProposals(runDir)
  const decisions = loadClarificationDecisions(runDir)
  const task = await readJson(join(runDir, 'task.json'), {})
  const claims = claimsFromProposals(proposals, decisions, task.feature_id)
  const brief = renderCoveringBrief(claims)
  if (brief === '') return pending
  const recorded = await readFile(pending.prompt_path, 'utf8')
  await writeFileAtomic(pending.prompt_path, `${brief.trim()}\n\n${recorded}`)
  return pending
}
