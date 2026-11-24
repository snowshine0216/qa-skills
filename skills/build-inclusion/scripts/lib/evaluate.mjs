// One PR against one target, by route. Read failures become `unknown` with an
// `error`, so one bad read never hides the other PRs' evidence.
import { rrePin, rreTag, RRE_PACKAGE_JSON } from './rre.mjs'
import { evaluateMojo } from './mojo.mjs'
import { evaluateSnapshot } from './snapshot.mjs'
import { evaluatePin } from './pin.mjs'
import { unknown, compared, componentFor } from './evidence.mjs'

const WEB_DOSSIER_REPO = 'mstr-kiai/web-dossier'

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

// No build records which string bundle it holds: name the changed files and
// ask the caller to confirm them in the served UI.
async function evaluateStrings({ pr, route, deps }) {
  const changedFiles = deps.github.prFiles(pr.repoFull, pr.number)
    .filter((file) => file.status !== 'removed')
    .map((file) => file.filename)
  return { method: route.method, verdict: 'unknown', confirmInUi: true, evidence: { changedFiles }, reason: route.reason }
}

// A repository that never ships in a server image: say where it does ship.
const evaluateClient = async ({ route }) => unknown('unknown', route.reason)

const HANDLERS = Object.freeze({
  image: evaluateImage,
  rre: evaluateRre,
  mojo: evaluateMojo,
  ios: evaluateIos,
  snapshot: evaluateSnapshot,
  pin: evaluatePin,
  client: evaluateClient,
  strings: evaluateStrings,
})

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
