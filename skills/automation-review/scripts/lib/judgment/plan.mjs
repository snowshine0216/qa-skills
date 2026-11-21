// The judge plan: clusters → one frozen input each → the manifest; plus the counts the
// `run` line reports. Pure; io.mjs reads its inputs and writes its outputs.
import { clusterCases, CLUSTER_LIMITS } from './cluster.mjs'
import { buildJudgeInput, judgeVersions } from './judgeInput.mjs'
import { buildJudgeManifest, judgePaths } from './manifest.mjs'

/**
 * @param {{ runId, runDir, cases, rules, history, sources, existing: Set<string>, agentText, contextOf, limits? }} args
 *   cases = the pending cases (full form); rules = rules.json; history = history.json; shots = run.json gather.spectre
 * @returns {{ clusters, versions, inputs: { path, input }[], manifest }}
 */
export const planJudgment = ({ runId, runDir, cases, rules, history, sources, existing, agentText, contextOf, shots = [], limits = CLUSTER_LIMITS }) => {
  const clusters = clusterCases(cases, limits)
  const versions = judgeVersions({ packSha: rules.pack.sha, agentText })
  const inputs = clusters.map((cluster) => ({
    path: judgePaths(cluster.slug).input,
    input: buildJudgeInput({ runId, cluster, versions, history: history?.cases ?? {}, priors: rules.pending ?? [], sources, existing, contextOf, shots }),
  }))
  const sized = clusters.map((c, i) => ({ id: c.id, slug: c.slug, cases: c.cases.length, images: inputs[i].input.images.length }))
  return { clusters, versions, inputs, manifest: buildJudgeManifest({ runId, runDir, clusters: sized }) }
}

const byNumber = (a, b) => a - b

/** min / median (lower middle) / max; zeros for an empty list. */
export const spread = (values) => {
  if (values.length === 0) return { min: 0, median: 0, max: 0 }
  const sorted = values.toSorted(byNumber)
  return { min: sorted[0], median: sorted[Math.floor((sorted.length - 1) / 2)], max: sorted.at(-1) }
}

const kb = (n) => Math.round((n / 1024) * 10) / 10

/** The judgment block of the `run` result line. */
export const judgmentReport = (plan, { manifestPath, inputBytes }) => {
  const bases = plan.clusters.map((c) => c.base)
  const split = new Set(plan.clusters.filter((c) => c.part !== null).map((c) => c.base))
  const kbs = spread(inputBytes)
  return {
    pendingCases: plan.clusters.reduce((n, c) => n + c.cases.length, 0),
    clusters: new Set(bases).size,
    splitClusters: split.size,
    requests: plan.manifest.requests.length,
    manifest: manifestPath,
    inputKB: { min: kb(kbs.min), median: kb(kbs.median), max: kb(kbs.max) },
    imagesPerRequest: spread(plan.manifest.requests.map((r) => r.images)),
    versions: plan.versions,
  }
}
