// One PR against one target, by route. Read failures become `unknown` with an
// `error`, so one bad read never hides the other PRs' evidence.
import { rrePin, rreTag, exactPin, RRE_PACKAGE_JSON, RRE_REPO } from './rre.mjs'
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

// The RRE version the deployed web-dossier pins.
async function deployedRre(target, github) {
  const found = await componentFor('web-dossier', WEB_DOSSIER_REPO, target)
  if (found.reason) return { reason: found.reason }
  const pin = rrePin(github.fileAtRef(WEB_DOSSIER_REPO, RRE_PACKAGE_JSON, found.commit))
  if (pin.error) return { reason: pin.error }
  return { version: pin.version, evidence: { ...found.evidence, webDossierCommit: found.commit, rreVersion: pin.version } }
}

async function evaluateRre({ pr, merge, target, deps }) {
  const rre = await deployedRre(target, deps.github)
  if (rre.reason) return unknown('sha', rre.reason)
  return compared({ github: deps.github, repoFull: pr.repoFull, mergeSha: merge.mergeSha, head: rreTag(rre.version), evidence: rre.evidence })
}

// A package RRE pins: web-dossier -> RRE tag -> the package's exact pin there.
async function evaluateRreDep({ pr, route, merge, target, deps }) {
  const rre = await deployedRre(target, deps.github)
  if (rre.reason) return unknown('sha', rre.reason)
  const tag = rreTag(rre.version)
  const pin = exactPin(deps.github.fileAtRef(RRE_REPO, route.packageJson, tag), route.package)
  if (pin.error) return unknown('sha', `react-report-editor ${tag}: ${pin.error}`)
  const evidence = { ...rre.evidence, package: route.package, packageVersion: pin.version }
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
  rreDep: evaluateRreDep,
  mojo: evaluateMojo,
  ios: evaluateIos,
  snapshot: evaluateSnapshot,
  pin: evaluatePin,
  client: evaluateClient,
  strings: evaluateStrings,
})

// Evidence read from the nearest build below the deployed one proves inclusion
// (the deployed build is newer on the same branch) but never exclusion: the fix
// may have landed between the two builds.
function boundedByNearest(result) {
  const near = result?.evidence?.nearestBelow
  if (!near || result.verdict !== 'not-included') return result
  const reason = `the env's ${near.deployedTag} is in no devops container; the nearest build below it (${near.usedTag}) `
    + `lacks the fix, which may have landed between ${near.usedTag} and ${near.deployedTag}`
  return { ...result, verdict: 'unknown', reason }
}

export async function evaluatePr(input) {
  const { pr, route } = input
  const handler = HANDLERS[route.kind]
  if (!handler) return unknown('unknown', `no inclusion route for ${pr.repoFull}`)
  try {
    return boundedByNearest(await handler(input))
  } catch (error) {
    return { method: route.method, verdict: 'unknown', evidence: {}, error: String(error.message ?? error) }
  }
}
