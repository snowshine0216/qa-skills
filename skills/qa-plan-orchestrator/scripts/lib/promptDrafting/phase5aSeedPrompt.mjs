// Seed create/ensure + prompt injection helpers for phase5a reviewer builders.
// Kept separate so phaseAgentBuilders.mjs stays under the module line ratchet.
import { gatherPhase5aSeedBundle } from '../reviewLoop/phase5aReviewSeedInputs.mjs'
import { ensurePhase5aSeed } from '../reviewLoop/phase5aReviewSeedStore.mjs'
import { archivePhase5aSeedMaterials } from '../reviewLoop/archiveReviewRound.mjs'
import { resolvePhase5aSeedPaths } from '../reviewLoop/reviewRoundPaths.mjs'

export async function ensureSeedAfterPrepasses({ featureId, runDir, round, priorDraftPath }) {
  const seedPaths = resolvePhase5aSeedPaths({ runDir, round })
  const { model, manifest } = await gatherPhase5aSeedBundle({
    featureId,
    runDir,
    priorDraftPath,
  })
  try {
    await ensurePhase5aSeed({ paths: seedPaths, model, manifest })
  } catch (error) {
    if (error?.code !== 'SEED_INPUT_DRIFT' && error?.code !== 'PHASE5A_PARTIAL_SEED') throw error
    await archivePhase5aSeedMaterials({ runDir, round })
    await ensurePhase5aSeed({ paths: seedPaths, model, manifest })
  }
  return { seedPaths, seedDigest: manifest.seed_digest }
}

export function buildSeedHydrationInstructions({ seedPaths, seedDigest }) {
  return [
    '',
    'PHASE5A REVIEW SEED (orchestrator-owned, immutable):',
    `- seed_markdown_path: ${seedPaths.markdown}`,
    `- seed_manifest_path: ${seedPaths.manifest}`,
    `- seed_digest: ${seedDigest}`,
    'Read the seed Markdown and hydrate ordinary review notes from it.',
    'Do NOT edit, overwrite, or relocate the seed pair.',
    `Cite the consumed digest as an HTML comment: <!-- QPO_PHASE5A_SEED_DIGEST:${seedDigest} -->`,
    'Fill every seeded identity exactly once; leave no __PHASE5A_UNRESOLVED__ sentinel.',
  ].join('\n')
}
