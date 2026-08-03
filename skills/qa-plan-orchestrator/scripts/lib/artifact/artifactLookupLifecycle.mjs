import { refreshArtifactLookupAfterPhase } from './artifactLookup.mjs'
import { fileExists } from '../../../../../lib/json-io.mjs'
import { join } from 'node:path'

export async function refreshArtifactLookupLifecycle(ctx) {
  if (process.env.EVAL_FIXTURES_DIR) return
  const lookupPath = join(ctx.runDir, 'context', `artifact_lookup_${ctx.featureId}.md`)
  if (!(await fileExists(lookupPath))) return
  try {
    await refreshArtifactLookupAfterPhase(ctx.stage, ctx.featureId, ctx.runDir)
  } catch (error) {
    console.log(`WARN [artifact-lookup] ${ctx.runDir}: lifecycle refresh after ${ctx.stage} failed (${error.message})`)
  }
}
