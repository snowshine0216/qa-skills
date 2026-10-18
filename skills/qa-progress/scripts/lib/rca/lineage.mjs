import { digestValue } from '../../../../../lib/q4-workflow/evidence/codec.mjs'
import { readIndexed } from '../ledger/index.mjs'

export const lineageIdOf = (issueId, episodeId) => digestValue({ issueId, episodeId })

export async function lineageRefs(store, lineageId) {
  return (await readIndexed(store, 'rca-refs')).map(item => item.snapshot).filter(item => item.lineageId === lineageId)
}

export async function relatedEpisode(store, issueId, episodeId) {
  const others = (await readIndexed(store, 'rca-refs')).map(item => item.snapshot)
    .filter(item => item.issueId === issueId && item.episodeId !== episodeId)
  const prior = others.at(-1)
  return prior ? { episodeId: prior.episodeId, relation: 'distinct-resolution-episode' } : null
}
