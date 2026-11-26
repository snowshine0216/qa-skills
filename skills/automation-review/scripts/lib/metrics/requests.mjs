// The dispatches of a run as attribute.mjs requests (SPEC D4). Pure.
// A request's cases: the caseIds its output file names (facts.outputs, read at the edge), else the cases
// whose decidedBy names the cluster (`llm:<cluster>`). Rule-decided cases never belong to a judge request.
const judged = (c) => !String(c.decision?.decidedBy).startsWith('rule:')
const clusterCases = (facts, r) => {
  const named = facts.outputs?.[r.output]
  if (Array.isArray(named) && named.length > 0) return named
  return facts.cases.filter((c) => judged(c) && c.decision?.decidedBy === `llm:${r.cluster}`).map((c) => c.caseId)
}

const judgeRequests = (manifest, facts) => (manifest.requests ?? []).map((r) => ({
  stage: manifest.stage, outputFile: r.dispatch?.args?.output_file, output: r.output, cluster: r.cluster, caseIds: clusterCases(facts, r),
}))

const handRequests = (manifest) => (manifest.requests ?? []).map((r) => ({
  stage: manifest.stage, outputFile: r.dispatch?.args?.output_file, output: r.output, caseIds: [r.caseId],
}))

const fixRequests = (fix) => (fix.manifest?.requests ?? []).map((r) => ({
  stage: 'fix', outputFile: r.dispatch?.args?.output_file, caseIds: [fix.caseId],
}))

/** judge, judge-repair, hand, hand-retry and fix dispatches; the synth cost stays with the run remainder. */
export const requestsOf = (facts) => [
  ...facts.judgeManifests.flatMap((m) => judgeRequests(m, facts)),
  ...facts.handManifests.flatMap(handRequests),
  ...facts.fixes.flatMap(fixRequests),
]
