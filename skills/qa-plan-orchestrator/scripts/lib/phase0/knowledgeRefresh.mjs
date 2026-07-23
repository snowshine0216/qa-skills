// Phase-0 knowledge refresh — extracted verbatim from runPhase0.mjs (module
// size ratchet): the in-process catalog rebuild plus the pre-retrieval
// reindex-and-promote pass. No behavior change, no reordering.
import { readFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { fileExists } from '../../../../../lib/json-io.mjs'
import { resolveBridge } from '../../../../../lib/spawn-bridge.mjs'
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

// Phase 0 (Fix 1): reindex the knowledge catalog and promote pending domain/
// operational drafts into the reviewed base BEFORE wiki retrieval, so this run
// reads a freshly curated KB. Replaces the former Phase 4.5 reindex preflight.
//
// Reindex is always best-effort and non-fatal. Promotion dispatches the
// qa-wiki-compiler subagent, so it runs only under SPAWN_BRIDGE=orchestrator
// (skipped in tests / inline bridges) and can be disabled via
// STRATEGY_KNOWLEDGE_AUTO_PROMOTE=false. A mergeable draft makes runSingleAgent
// throw OrchestratorSpawnSignal (relayed as SPAWN_MANIFEST; applied on --resume).
export async function refreshAndPromoteKnowledge(featureId, runDir) {
  const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../..')
  const knowledgeDir = process.env.KNOWLEDGE_DIR || join(repoRoot, 'knowledge')
  if (!(await fileExists(knowledgeDir))) return

  try {
    const count = await reindexKnowledgeCatalog(knowledgeDir)
    console.log(`[wiki] Reindexed knowledge catalog (${count} articles)`)
  } catch (err) {
    console.log(`[wiki] Reindex skipped: ${err.message}`)
    return
  }

  if (!isKnowledgePromoteEnabled(process.env) || resolveBridge() !== 'orchestrator') return

  const { runPromotePass, buildPromoteManifest, applyPromotion } =
    await import('../../../../strategy-knowledge/scripts/lib/promote/promote.mjs')

  // One spawn/resume per mergeable draft; novel drafts are flipped in place each pass.
  for (;;) {
    const nowIso = new Date().toISOString()
    const pass = await runPromotePass({ knowledgeDir, nowIso })
    for (const slug of pass.flipped) console.log(`[wiki] Promoted novel draft to reviewed: ${slug}`)
    // Item 3.6: this is the exact auto-run trigger that fused the capability
    // article and flipped it to `reviewed`. The guard now excludes it — surface
    // the skip here too, or the exclusion is invisible at the very call site
    // where the incident happened.
    for (const line of pass.skippedCapabilityMatrix || []) console.log(`[wiki] ${line}`)
    for (const warn of pass.errors) console.log(`[wiki] Promote warning: ${warn}`)
    if (!pass.pending) break

    const { draft, target } = pass.pending
    const { prompt, outputFile } = buildPromoteManifest({ knowledgeDir, draft, target, nowIso })
    // Throws OrchestratorSpawnSignal under the orchestrator bridge when the merge
    // output is not yet present; returns the completed output once --resume re-enters.
    await runSingleAgent(`promote-${draft.slug}`, prompt, outputFile, {
      phaseId: 'phase0', agentName: 'qa-wiki-compiler', timeout: 90_000,
    })
    const llmOutput = await readFile(outputFile, 'utf8')
    const applied = await applyPromotion({ knowledgeDir, target, draft, llmOutput })
    if (applied.error) {
      console.log(`[wiki] Promote apply failed (${draft.slug}): ${applied.error}`)
      break
    }
    console.log(`[wiki] Promoted draft '${draft.slug}' into reviewed '${target.slug}'`)
    try {
      await reindexKnowledgeCatalog(knowledgeDir)
    } catch (err) {
      console.log(`[wiki] Reindex skipped: ${err.message}`)
      break
    }
  }
}
