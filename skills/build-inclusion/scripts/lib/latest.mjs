// Does the newest available build contain a PR the target lacks?
import { evaluatePr } from './evaluate.mjs'

async function imageTags(route, currentTarget, latestTarget) {
  if (!route.image) return null
  const currentTag = await currentTarget.tagFor(route.image)
  const latestTag = await latestTarget.tagFor(route.image)
  return { same: Boolean(currentTag) && currentTag === latestTag, currentTag, latestTag }
}

// The served-file fingerprint needs a running Library, so a container that
// is not deployed anywhere cannot be fingerprinted.
const mojoUnknown = (latestTarget, tags) => ({
  verdict: 'unknown',
  reason: `mojojs fingerprint reads served files only; ${latestTarget.label} ships web-dossier ${tags?.latestTag} `
    + `(target runs ${tags?.currentTag}); upgrade or wait, then re-check`,
})

function sameApp(currentTarget, latestTarget) {
  const path = latestTarget.ios?.path
  return Boolean(path) && path === currentTarget.ios?.path
}

async function latestFor({ pr, route, merge, current, currentTarget, latestTarget, deps }) {
  if (!merge.merged) return { verdict: 'unknown', reason: 'PR not merged' }
  if (route.kind === 'ios' && sameApp(currentTarget, latestTarget)) {
    return { verdict: current.verdict, sameBuild: true, evidence: { app: latestTarget.ios.path } }
  }
  const tags = await imageTags(route, currentTarget, latestTarget)
  if (tags?.same) return { verdict: current.verdict, sameBuild: true, evidence: { tag: tags.latestTag } }
  if (route.kind === 'mojo') return mojoUnknown(latestTarget, tags)
  return evaluatePr({ pr, route, merge, target: latestTarget, deps })
}

export async function evaluateLatest(input) {
  try {
    return await latestFor(input)
  } catch (error) {
    return { verdict: 'unknown', error: String(error.message ?? error) }
  }
}
