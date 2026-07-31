// The phase-2.5 I/O edge (Stage 6 / P2.5.3): apply any `--confirm-collapse`
// answer THIS invocation carries, then refuse to proceed while any collapse
// proposal in the candidate spine is still `pending` (or was proposed again
// after being `reject`ed) against `references/collapse-map/<KEY>.json`.
//
// Composes the pure halves (collapseProposals, collapseDecisionGate,
// collapseHaltDocument) with the one I/O half (collapseMapStore) plus the
// `--confirm-collapse` parser (collapseConfirmations). Nothing here decides
// WHETHER a proposal is confirmed — collapseDecisionGate.partitionCollapseProposals
// is the only judge of that; this module only reads the map, writes the map,
// and turns "still pending" into a halt with an exit code.
import { join } from 'node:path'
import { writeFile } from 'node:fs/promises'
import { collectCollapseProposals } from './collapseProposals.mjs'
import { partitionCollapseProposals } from './collapseDecisionGate.mjs'
import { renderCollapseHalt } from './collapseHaltDocument.mjs'
import { persistCollapseDecisions, readCollapseShard, resolveCollapseMapDir } from './collapseMapStore.mjs'
import { parseConfirmDeclarations, readConfirmDeclarations } from './collapseConfirmations.mjs'
import { emitCollapseKnowledgeArticles } from './collapseKnowledgeEmission.mjs'
import { collapseSemanticId } from './collapseDecisionIdentity.mjs'

/**
 * Exit code 8. Codes 0-7 are already spoken for elsewhere in the pipeline —
 * see the exit-code map in SKILL.md, which this halt is registered in.
 */
export class CollapseUnconfirmedError extends Error {
  constructor(message) {
    super(message)
    this.name = 'CollapseUnconfirmedError'
    this.code = 8
  }
}

// Same signature chain as designSeedGate.mjs's resolveDecidedBy: an operator
// identity is better than a machine one, but a run that cannot name a person
// still records something attributable rather than dropping the field.
function resolveDecidedBy(env) {
  return String(
    env.FQPO_COLLAPSE_DECIDED_BY || env.JIRA_EMAIL || env.USER || env.LOGNAME || 'unknown-operator',
  ).trim()
}

/**
 * I/O: apply this invocation's `--confirm-collapse` declarations (run.sh ->
 * FQPO_CONFIRM_COLLAPSE, one `<dimension>:<class>=<accept|reject>` per line)
 * to the map BEFORE the gate reads it — so an answer supplied on the SAME
 * `--resume` that halted takes effect immediately, with no extra round trip.
 *
 * A malformed declaration persists nothing (collapseConfirmations' all-or-
 * nothing rule) and is surfaced as a plain thrown Error (exit 1, CLI usage
 * bucket) rather than the collapse halt — it is an operator typo, not an
 * unconfirmed proposal.
 *
 * Returns the decisions just persisted (`{}` when nothing was declared) so
 * the caller can emit a knowledge article for exactly the ones THIS
 * invocation answered, not the whole map.
 */
export async function applyDeclaredCollapseConfirmations({ mapDir, featureId, proposals = [], env = process.env }) {
  const declarations = readConfirmDeclarations(env)
  if (declarations.length === 0) return {}
  const { decisions, errors } = parseConfirmDeclarations(declarations, {
    decidedBy: resolveDecidedBy(env),
    decidedAt: new Date().toISOString(),
  })
  if (errors.length > 0) {
    throw new Error(`--confirm-collapse rejected ${errors.length} declaration(s):\n${errors.map((e) => `  - ${e}`).join('\n')}`)
  }
  const proposalByKey = new Map(proposals.map((proposal) => [proposal.key, proposal]))
  const stamped = Object.fromEntries(Object.entries(decisions).map(([key, decision]) => {
    const proposal = proposalByKey.get(key)
    return [key, proposal ? { ...decision, semantic_id: collapseSemanticId(proposal) } : decision]
  }))
  await persistCollapseDecisions(mapDir, featureId, stamped)
  return stamped
}

/**
 * I/O: the gate itself. Throws `CollapseUnconfirmedError` (writing
 * `halt_phase2_5_collapse.md` first) when anything is still pending or was
 * proposed again after being rejected. Returns quietly — writing nothing —
 * when the candidate spine proposes no collapse, or every proposal is a
 * confirmed `accept`.
 */
export async function enforceCollapseConfirmation({ spine, featureId, runDir, env = process.env }) {
  const mapDir = resolveCollapseMapDir(env)
  const proposals = collectCollapseProposals(spine)
  const justDecided = await applyDeclaredCollapseConfirmations({ mapDir, featureId, proposals, env })
  if (Object.keys(justDecided).length > 0) {
    await emitCollapseKnowledgeArticles({ featureId, justDecided, proposals, env })
  }
  if (proposals.length === 0) return

  const decisions = await readCollapseShard(mapDir, featureId)
  const partition = partitionCollapseProposals({ proposals, decisions })
  if (!partition.halts) return

  // mapDirNote is the dir the answer will ACTUALLY be written to, not the
  // default literal — under FQPO_COLLAPSE_MAP_DIR the two differ, and
  // NEXT_ACTION naming the wrong one is a document that misdirects.
  const haltText = renderCollapseHalt({ featureId, partition, mapDirNote: mapDir })
  await writeFile(join(runDir, 'halt_phase2_5_collapse.md'), haltText, 'utf8')
  throw new CollapseUnconfirmedError(haltText)
}
