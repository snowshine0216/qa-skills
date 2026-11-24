// The `check` verb: evaluate every PR on the target, then (only if something is
// missing) on the newest build, and decide the next action.
import { parsePrUrl, routeFor } from './routes.mjs'
import { evaluatePr } from './evaluate.mjs'
import { evaluateLatest } from './latest.mjs'
import { buildCurrentTarget, buildLatestTarget } from './buildTargets.mjs'
import { prAction, keyVerdict, keyNextAction } from './verdict.mjs'
import { nextActionHint, missingEvidence } from './hints.mjs'
import { isCommitSha } from './refs.mjs'
import { resolveBranch, baseRefWarning } from './branch.mjs'
import { metadataRequirement } from './metadata.mjs'

export const CHECK_SCHEMA = 'build-inclusion/check/v1'

function readMerge(pr, github) {
  try {
    return github.pull(pr.repoFull, pr.number)
  } catch (error) {
    return { error: String(error.message ?? error) }
  }
}

async function currentFor(pr, route, merge, target, deps) {
  if (merge.error) return { method: route.method, verdict: 'unknown', evidence: {}, error: merge.error }
  if (!merge.merged) return { method: route.method, verdict: 'unknown', evidence: {}, reason: 'PR not merged' }
  if (!isCommitSha(merge.mergeSha)) {
    return { method: route.method, verdict: 'unknown', evidence: {}, reason: `merge SHA "${merge.mergeSha}" is not a commit SHA` }
  }
  return evaluatePr({ pr, route, merge, target, deps })
}

// Only routes that ship *.PDS files can need a metadata update.
function readRequires(pr, route, merge, github) {
  if (!route.metadata || !merge.merged) return null
  try {
    return metadataRequirement(github.prFiles(pr.repoFull, pr.number))
  } catch (error) {
    return { error: String(error.message ?? error) }
  }
}

async function evaluateCurrent(url, target, deps) {
  const pr = parsePrUrl(url)
  const route = routeFor(pr.repoFull)
  const merge = readMerge(pr, deps.github)
  const requires = readRequires(pr, route, merge, deps.github)
  return { pr, route, merge, requires, current: await currentFor(pr, route, merge, target, deps) }
}

async function attachLatest(item, currentTarget, latestTarget, deps) {
  if (!latestTarget || item.current.verdict !== 'not-included') return item
  const latest = await evaluateLatest({ ...item, currentTarget, latestTarget, deps })
  return { ...item, latest }
}

function toRecord({ pr, route, merge, current, latest, requires }, branch) {
  const mobile = Boolean(route.mobile)
  const warning = baseRefWarning(merge.baseRef, branch, route.expectedBase)
  return {
    url: pr.url,
    repo: pr.repoFull,
    number: pr.number,
    method: current.method,
    mobile,
    merged: merge.merged ?? null,
    mergeSha: merge.mergeSha ?? null,
    baseRef: merge.baseRef ?? null,
    verdict: current.verdict,
    evidence: current.evidence,
    ...(current.reason ? { reason: current.reason } : {}),
    ...(current.error ? { error: current.error } : {}),
    ...(warning ? { warning } : {}),
    ...(requires ? { requires } : {}),
    ...(latest ? { latest } : {}),
    action: prAction({ current: current.verdict, latest: latest?.verdict, mobile, ui: Boolean(current.confirmInUi) }),
  }
}

function targetSummary(opts, target) {
  return {
    label: target.label,
    env: opts.env,
    container: opts.container,
    imagesSource: target.imagesSource ?? null,
    libraryUrl: target.libraryUrl ?? null,
    ios: target.ios ?? null,
  }
}

function latestSummary(target) {
  if (!target) return null
  return { label: target.label, containerVersion: target.containerVersion ?? null, iosApp: target.ios?.path ?? null }
}

const keyRequires = (prs) => prs
  .filter((p) => p.requires?.metadataUpdate || p.requires?.unknown)
  .map((p) => ({
    pr: `${p.repo}#${p.number}`,
    ...(p.requires.metadataUpdate ? { metadataUpdate: p.requires.metadataUpdate } : {}),
    ...(p.requires.unknown ? { unknown: p.requires.unknown } : {}),
  }))

function assemble(opts, branch, deps, currentTarget, latestTarget, prs) {
  const nextAction = keyNextAction(prs.map((p) => p.action))
  const latest = latestSummary(latestTarget)
  const missing = missingEvidence(prs)
  const requires = keyRequires(prs)
  const result = {
    schema: CHECK_SCHEMA,
    key: opts.key,
    checkedAt: deps.now().toISOString(),
    branch: branch.branch,
    branchSource: branch.source,
    ...(branch.error ? { branchError: branch.error } : {}),
    target: targetSummary(opts, currentTarget),
    latest,
    verdict: keyVerdict(prs.map((p) => p.verdict)),
    nextAction,
    hint: nextActionHint({ nextAction, opts, latest, prs, missing, requires }),
    missing,
    requires,
    prs,
  }
  const failed = prs.some((p) => p.error || p.latest?.error || p.requires?.error)
  return { result, exitCode: failed ? 3 : 0 }
}

// The branch a target runs; a failed read leaves it to --branch or the default.
async function detectBranch(target) {
  try {
    return { branch: await target.branch() }
  } catch (error) {
    return { branch: null, error: String(error.message ?? error) }
  }
}

export async function runCheck(opts, deps) {
  const built = buildCurrentTarget(opts, deps)
  if (built.error) return { exitCode: 1, error: built.error }
  const detected = opts.branch ? { branch: null } : await detectBranch(built.target)
  const branch = { ...resolveBranch(opts.branch, detected.branch), ...(detected.error ? { error: detected.error } : {}) }
  const resolved = { ...opts, branch: branch.branch }
  const current = await Promise.all(opts.prs.map((url) => evaluateCurrent(url, built.target, deps)))
  const needLatest = current.some((item) => item.current.verdict === 'not-included')
  const latestTarget = needLatest ? await buildLatestTarget(resolved, deps) : null
  const items = await Promise.all(current.map((item) => attachLatest(item, built.target, latestTarget, deps)))
  return assemble(resolved, branch, deps, built.target, latestTarget, items.map((item) => toRecord(item, branch)))
}
