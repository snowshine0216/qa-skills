// The judge spawn manifest `judgment/manifest.json` (SPEC-judgment "Dispatch"). Pure.
// One request per cluster, built with buildDispatchRequest. Paths:
//   - `dispatch.args.output_file` is ABSOLUTE: the agent writes there and does not know
//     the run folder. The task names the absolute input and output files and the run folder.
//   - each request's `input` / `output` (beside the envelope) are run-relative, as are the
//     image and evidence paths inside the frozen input, so the run folder can move.
import { join } from 'node:path'
import { buildDispatchRequest } from '../../../../../lib/dispatchEnvelope.mjs'

export const JUDGE_AGENT = 'automation-review-judge'
export const MANIFEST_FILE = 'judgment/manifest.json'
const RUN_SH = 'bash skills/automation-review/scripts/run.sh'

export const judgePaths = (clusterSlug) => ({ input: `judgment/in/${clusterSlug}.json`, output: `judgment/out/${clusterSlug}.json` })

const SAFE_WORD = /^[A-Za-z0-9_./:@%+=,-]+$/
const shellQuote = (s) => (SAFE_WORD.test(s) ? s : `'${s.replaceAll("'", "'\\''")}'`)

export const resumeCommand = (runDir) => `${RUN_SH} resume --run ${shellQuote(runDir)}`

const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`

/** The short task: the rules live in the agent file. */
export const judgeTask = ({ cluster, runDir }) => {
  const paths = judgePaths(cluster.slug)
  return [
    `Classify every case in judge cluster ${cluster.id} (${count(cluster.cases, 'case')}, ${count(cluster.images, 'image')}) under your automation-review-judge instructions.`,
    `Input: ${join(runDir, paths.input)}`,
    `Output: write the result JSON to ${join(runDir, paths.output)}`,
    `Image and evidence paths in the input are relative to the run folder ${runDir}.`,
    'Read every image listed under images before deciding. Write only the output file.',
  ].join('\n')
}

const requestFor = (runDir) => (cluster) => {
  const paths = judgePaths(cluster.slug)
  const request = buildDispatchRequest({
    agentName: 'automation-review-judge',
    args: { label: `judge:${cluster.slug}`, task: judgeTask({ cluster, runDir }), output_file: join(runDir, paths.output) },
  })
  return { ...request, cluster: cluster.id, input: paths.input, output: paths.output, cases: cluster.cases, images: cluster.images }
}

/**
 * @param {{ runId, runDir: string (absolute), clusters: { id, slug, cases: number, images: number }[] }} args
 */
export const buildJudgeManifest = ({ runId, runDir, clusters }) => Object.freeze({
  apiVersion: 'automation-review/v1',
  kind: 'JudgeManifest',
  stage: 'judge',
  runId,
  runDir,
  resume: resumeCommand(runDir),
  requests: clusters.map(requestFor(runDir)),
})
