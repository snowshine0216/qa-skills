// Shared evidence steps: the deployed component of an image, and the GitHub
// ancestry compare of a merge commit with a deployed ref.
import { componentCommit } from './containerWalk.mjs'
import { verdictFromCompareStatus } from './verdict.mjs'
import { refProblem } from './refs.mjs'

export const unknown = (method, reason) => ({ method, verdict: 'unknown', evidence: {}, reason })

export function compared({ github, repoFull, mergeSha, head, evidence }) {
  const problem = refProblem(mergeSha, head)
  if (problem) return unknown('sha', problem)
  const c = github.compare(repoFull, mergeSha, head)
  return {
    method: 'sha',
    verdict: verdictFromCompareStatus(c.status),
    evidence: {
      ...evidence,
      deployed: head,
      compareStatus: c.status,
      aheadBy: c.aheadBy,
      behindBy: c.behindBy,
      compareUrl: `https://github.com/${repoFull}/compare/${mergeSha}...${head}`,
    },
  }
}

export const imageEvidence = (hit) => ({
  image: hit.entry.name,
  tag: hit.entry.tag,
  containerVersion: hit.containerVersion,
  source: hit.source,
  ...(hit.skipped ? { walkSkipped: hit.skipped } : {}),
  ...(hit.nearestBelow ? { nearestBelow: hit.nearestBelow } : {}),
})

export async function componentFor(image, gitRepo, target) {
  const hit = await target.entryFor(image)
  if (!hit) return { reason: `${target.label} has no ${image} image` }
  const cc = componentCommit(hit.entry, gitRepo)
  if (!cc) return { reason: `${image} ${hit.entry.tag} has no single ${gitRepo} component commit` }
  const version = hit.entry.components[cc.component]?.version
  const evidence = { ...imageEvidence(hit), component: cc.component, ...(version ? { componentVersion: version } : {}) }
  return { commit: cc.commit, evidence }
}
