import { splitFragment, mergePreRequisiteBlocks, mergeNamedBlocks } from './phase4aFragmentMerge.mjs'
import { disambiguateCrossShardTitles } from './phase4aTitleDisambiguation.mjs'
import { validatePhase4aFragment } from './phase4aFragmentValidation.mjs'

// Exhaustive-4a shard-result validation + fragment assembly (item 003). Split out of
// phase4aShards.mjs in the batch-5 decomposition -- splitting/merging/disambiguation live in
// phase4aFragmentMerge.mjs / phase4aTitleDisambiguation.mjs respectively.

// Pure: validates every phase4a shard agent result BEFORE assembly (item 003 fix round 1,
// finding 3 — hunter). `fragments = results.map(r => ({slug, content: r.output || ''}))`
// silently folded a failed/missing/empty shard into the assembled draft as an empty section —
// a whole ledger section could vanish unlogged. "Nothing may be dropped" applies here just as
// much as to one candidate scenario: any non-'completed' status, or a 'completed' result whose
// output is empty/whitespace-only, is a hard error naming the shard slug + agentId + error
// BEFORE any assembly is attempted. Fails on the first bad result found, in shard order.
export function validateShardResults(results, shards, options = {}) {
  const rejected = []
  for (let i = 0; i < results.length; i += 1) {
    const r = results[i] || {}
    const slug = shards[i]?.slug
    const isEmpty = !r.output || String(r.output).trim() === ''
    if (r.status !== 'completed' || isEmpty) {
      const reason = r.status !== 'completed' ? `status=${r.status}` : 'output is empty'
      const errorSuffix = r.error ? ` — ${r.error}` : ''
      rejected.push({
        outputFile: r.outputFile,
        error: `PHASE_4A_SHARD_FAILED (shard "${slug}", agent ${r.agentId}): ${reason}${errorSuffix}`,
      })
      continue
    }
    const validation = validatePhase4aFragment(r.output, options)
    if (!validation.ok) {
      rejected.push({
        outputFile: r.outputFile,
        error: `PHASE_4A_SHARD_FAILED (shard "${slug}", agent ${r.agentId}): ${validation.failures.join('; ')}`,
      })
    }
  }
  if (rejected.length > 0) {
    return {
      ok: false,
      error: rejected[0].error,
      rejectedOutputFiles: rejected.map(({ outputFile }) => outputFile).filter(Boolean),
    }
  }
  return { ok: true, error: null }
}

export function assemblePhase4aCandidateDraft(fragments, header) {
  const rawFrags = (fragments || []).map((f) => {
    const split = splitFragment(String(f.content || ''))
    return {
      slug: f.slug,
      body: split.body,
      preReqBlocks: split.preReqBlocks.map((b) => ({ ...b, slug: f.slug })),
      commonSetupBlocks: split.commonSetupBlocks.map((b) => ({ ...b, slug: f.slug })),
    }
  })
  const { frags, renames } = disambiguateCrossShardTitles(rawFrags)
  const { markdown: preReq, warnings } = mergePreRequisiteBlocks(frags.flatMap((f) => f.preReqBlocks))
  const commonSetup = mergeNamedBlocks(frags.flatMap((f) => f.commonSetupBlocks), 'Common Setup')
  const bodies = frags.map((f) => f.body.trim()).filter(Boolean)
  const parts = [header.h1, '', header.metadataTable]
  if (preReq) parts.push('', '## Pre-Requisites', preReq)
  if (commonSetup) parts.push('', '## Common Setup', commonSetup)
  parts.push('', bodies.join('\n\n'))
  const markdown = parts.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd() + '\n'
  return { markdown, renames, warnings }
}
