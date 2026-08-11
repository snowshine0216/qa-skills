import { applyEvidenceReuse } from '../evidence/applyEvidenceReuse.mjs'
import { checkReuseFreshness } from '../evidence/evidenceFreshness.mjs'
import { readFrozenRuntime } from '../frozenEvidence/runtime.mjs'
import { requireFrozenFamily } from '../frozenEvidence/phaseAdapters.mjs'
import { buildFrozenRuntimeSetup, buildRuntimeSetup } from '../runtimeSetup/runtimeEnv.mjs'
import { refreshAndPromoteKnowledge } from './knowledgeRefresh.mjs'
import { retrieveWikiKnowledge } from './wikiKnowledgeRetrieval.mjs'

export function createPhase0Providers(dependencies) {
  return {
    readFrozenRuntime: dependencies.readFrozenRuntime || readFrozenRuntime,
    refreshKnowledge: dependencies.refreshKnowledge || refreshAndPromoteKnowledge,
    retrieveWiki: dependencies.retrieveWiki || retrieveWikiKnowledge,
    buildLiveRuntimeSetup: dependencies.buildLiveRuntimeSetup || buildRuntimeSetup,
    buildFrozenRuntimeSetup: dependencies.buildFrozenRuntimeSetup || buildFrozenRuntimeSetup,
  }
}

export function replayFrozenWikiKnowledge(runtime) {
  return async ({ featureId, runDir, task, run }) => {
    const inventory = requireFrozenFamily({ runDir, runtime, family: 'wiki_knowledge' })
    const artifact = inventory.targetPaths.find((path) =>
      path.endsWith(`wiki_knowledge_${featureId}.md`))
    if (!artifact) {
      throw new Error(`FROZEN_EVIDENCE_GAP: wiki_knowledge missing wiki_knowledge_${featureId}.md`)
    }
    task.wiki_knowledge_artifact_written = true
    run.wiki_knowledge_loaded_at = run.wiki_knowledge_loaded_at || 'frozen-evidence-replay'
    run.wiki_knowledge_article_count = run.wiki_knowledge_article_count ?? 0
    console.log(`[wiki] Replayed frozen knowledge for ${featureId}`)
  }
}

export async function carryEvidenceForward({ featureId, runDir, task, run }) {
  const reuseFrom = String(process.env.FQPO_REUSE_EVIDENCE_FROM || '').trim()
  if (!reuseFrom) return
  const manifest = await applyEvidenceReuse({ featureId, runDir, sourceRef: reuseFrom, run })
  await checkReuseFreshness({
    featureId,
    runDir,
    families: manifest.families_reused,
    task,
    allowStale: String(process.env.FQPO_ALLOW_STALE_EVIDENCE || '').trim() === 'true',
  })
}
