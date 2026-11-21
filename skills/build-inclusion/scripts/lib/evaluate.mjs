// One PR against one target, by route. Read failures become `unknown` with an
// `error`, so one bad read never hides the other PRs' evidence.
import { componentCommit } from './containerWalk.mjs'
import { rrePin, rreTag, RRE_PACKAGE_JSON } from './rre.mjs'
import { verdictFromCompareStatus } from './verdict.mjs'
import { evaluateMojo } from './mojo.mjs'
import { refProblem } from './refs.mjs'

const WEB_DOSSIER_REPO = 'mstr-kiai/web-dossier'

const unknown = (method, reason) => ({ method, verdict: 'unknown', evidence: {}, reason })

function compared({ github, repoFull, mergeSha, head, evidence }) {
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

async function componentFor(image, gitRepo, target) {
  const hit = await target.entryFor(image)
  if (!hit) return { reason: `${target.label} has no ${image} image` }
  const cc = componentCommit(hit.entry, gitRepo)
  if (!cc) return { reason: `${image} ${hit.entry.tag} has no single ${gitRepo} component commit` }
  const { tag } = hit.entry
  const evidence = {
    image, tag, containerVersion: hit.containerVersion, component: cc.component, source: hit.source,
    ...(hit.skipped ? { skippedVersions: hit.skipped } : {}),
  }
  return { commit: cc.commit, evidence }
}

async function evaluateImage({ pr, route, merge, target, deps }) {
  const found = await componentFor(route.image, route.gitRepo, target)
  if (found.reason) return unknown('sha', found.reason)
  return compared({ github: deps.github, repoFull: pr.repoFull, mergeSha: merge.mergeSha, head: found.commit, evidence: found.evidence })
}

async function evaluateRre({ pr, merge, target, deps }) {
  const found = await componentFor('web-dossier', WEB_DOSSIER_REPO, target)
  if (found.reason) return unknown('sha', found.reason)
  const pin = rrePin(deps.github.fileAtRef(WEB_DOSSIER_REPO, RRE_PACKAGE_JSON, found.commit))
  if (pin.error) return unknown('sha', pin.error)
  const evidence = { ...found.evidence, webDossierCommit: found.commit, rreVersion: pin.version }
  return compared({ github: deps.github, repoFull: pr.repoFull, mergeSha: merge.mergeSha, head: rreTag(pin.version), evidence })
}

async function evaluateIos({ pr, merge, target, deps }) {
  const ios = target.ios
  if (!ios) return unknown('sha', 'pass --ios-app <path> or --ios-device <name|udid>')
  if (ios.error) return { method: 'sha', verdict: 'unknown', evidence: {}, error: ios.error }
  if (ios.missing) return unknown('sha', ios.missing)
  const info = deps.readAppInfo(ios.path)
  const evidence = { app: ios.path, appSource: ios.source, appVersion: info.version }
  return compared({ github: deps.github, repoFull: pr.repoFull, mergeSha: merge.mergeSha, head: info.commit, evidence })
}

const HANDLERS = Object.freeze({ image: evaluateImage, rre: evaluateRre, mojo: evaluateMojo, ios: evaluateIos })

export async function evaluatePr(input) {
  const { pr, route } = input
  const handler = HANDLERS[route.kind]
  if (!handler) return unknown('unknown', `no inclusion route for ${pr.repoFull}`)
  try {
    return await handler(input)
  } catch (error) {
    return { method: route.method, verdict: 'unknown', evidence: {}, error: String(error.message ?? error) }
  }
}
