// Capability-article read + typed diagnosis (batch-6). Extracted out of
// runPhase2_5.mjs. For a REQUIRED mapped article, malformed/unreadable bytes
// are a hard failure — the old reader degraded every fault to `[]`, which
// made "the article is broken" indistinguishable from "the article has no
// stanzas" and let a required run finalize with no evidence. An ABSENT
// article is not fatal here: it is the remote-research trigger, and the
// required-consumption gate downstream (spine/finalizeAndValidateSpine.mjs)
// still refuses to finalize without consumed pairs.
import { readCapabilityMatrixArticle } from './capabilityArticle.mjs'

export async function readCapabilityArticleOrFail({ capabilityMatrixPaths, decision, featureId }) {
  const path = capabilityMatrixPaths[0]
  if (!path) return { readStatus: 'absent', stanzas: [], reviewStatus: null, diagnostics: [] }
  const article = await readCapabilityMatrixArticle(path)
  for (const d of article.diagnostics) console.warn(`[phase2.5] ${d.code}${d.dimensionId ? ` (${d.dimensionId}${d.value ? `:${d.value}` : ''})` : ''}${d.message ? `: ${d.message}` : ''}`)
  if (article.readStatus === 'ok') return article
  if (decision.capability_applicability === 'required') {
    throw new Error(
      `PHASE_2_5_CAPABILITY_ARTICLE_${article.readStatus.toUpperCase()}: ${path} (feature ${featureId}) could not be used ` +
      `(${article.diagnostics.map((d) => d.code).join(', ')}). capability_applicability=required, so this is not degradable — ` +
      'repair the article or correct the decision, then re-run with --resume.',
    )
  }
  return article
}
