// Phase-0 knowledge refresh — extracted verbatim from runPhase0.mjs (module
// size ratchet): the in-process catalog rebuild plus the pre-retrieval
// reindex-and-promote pass. No behavior change, no reordering.
import { readFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { fileExists } from '../../../../../lib/json-io.mjs'
import { isKnowledgePromoteEnabled } from '../knowledge/knowledgePromoteEnv.mjs'
import { runSingleAgent } from '../spawnAgents.mjs'

// In-process catalog rebuild (no subprocess). Returns the indexed article count.
export async function reindexKnowledgeCatalog(knowledgeDir) {
  const { buildCatalog } = await import('../../../../strategy-knowledge/scripts/lib/catalog/catalogBuilder.mjs')
  const { writeCatalogAndIndex } = await import('../../../../strategy-knowledge/scripts/lib/catalog/catalogWriter.mjs')
  const { catalog } = await buildCatalog(knowledgeDir)
  writeCatalogAndIndex(knowledgeDir, catalog)
  return catalog.entries.length
}

function logPromotePass(pass) {
  for (const slug of pass.flipped) console.log(`[wiki][promote] Promoted novel draft to reviewed: ${slug}`)
  for (const line of pass.skippedCapabilityMatrix || []) console.log(`[wiki][promote] ${line}`)
  for (const warn of pass.errors) console.log(`[wiki][promote] warning: ${warn}`)
}

// Phase 0 (Fix 1): reindex the knowledge catalog and promote pending domain/
// operational drafts into the reviewed base BEFORE wiki retrieval, so this run
// reads a freshly curated KB. Replaces the former Phase 4.5 reindex preflight.
//
// Reindex is always best-effort and non-fatal. Promotion dispatches the
// qa-wiki-compiler subagent and can be disabled via
// STRATEGY_KNOWLEDGE_AUTO_PROMOTE=false. A mergeable draft makes runSingleAgent
// throw OrchestratorSpawnSignal (relayed as SPAWN_MANIFEST; applied on --resume).
//
// This is the DRAFT-PROMOTION dispatch of qa-wiki-compiler — it merges pending
// knowledge drafts into the reviewed base. Phase 7 dispatches the same agent for
// a different job (compiling THIS run's lessons into an article); the two are
// distinguished in the logs by the [wiki][promote] / [wiki][compile] prefixes.
export async function refreshAndPromoteKnowledge(featureId, runDir) {
  const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../..')
  const knowledgeDir = process.env.KNOWLEDGE_DIR || join(repoRoot, 'knowledge')
  if (!(await fileExists(knowledgeDir))) return

  try {
    const count = await reindexKnowledgeCatalog(knowledgeDir)
    console.log(`[wiki][promote] Reindexed knowledge catalog (${count} articles)`)
  } catch (err) {
    console.log(`[wiki][promote] Reindex skipped: ${err.message}`)
    return
  }

  if (!isKnowledgePromoteEnabled(process.env)) return

  const { runPromotePass, buildPromoteManifest, applyPromotion } =
    await import('../../../../strategy-knowledge/scripts/lib/promote/promote.mjs')

  // One spawn/resume per mergeable draft; novel drafts are flipped in place each pass.
  for (;;) {
    const nowIso = new Date().toISOString()
    const pass = await runPromotePass({ knowledgeDir, nowIso })
    logPromotePass(pass)
    if (!pass.pending) break

    const { draft, target } = pass.pending
    const { prompt, outputFile } = buildPromoteManifest({ knowledgeDir, draft, target, nowIso })
    // Throws OrchestratorSpawnSignal when the merge output is not yet present;
    // returns the completed output once --resume re-enters.
    await runSingleAgent(`promote-${draft.slug}`, prompt, outputFile, {
      phaseId: 'phase0', runDir, agentName: 'qa-wiki-compiler', timeout: 90_000,
    })
    const llmOutput = await readFile(outputFile, 'utf8')
    const applied = await applyPromotion({ knowledgeDir, target, draft, llmOutput })
    if (applied.error) {
      console.log(`[wiki][promote] apply failed (${draft.slug}): ${applied.error}`)
      break
    }
    console.log(`[wiki][promote] Promoted draft '${draft.slug}' into reviewed '${target.slug}'`)
    try {
      await reindexKnowledgeCatalog(knowledgeDir)
    } catch (err) {
      console.log(`[wiki][promote] Reindex skipped: ${err.message}`)
      break
    }
  }
}
