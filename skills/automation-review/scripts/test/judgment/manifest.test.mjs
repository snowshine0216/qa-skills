import { describe, it, expect } from 'vitest'
import { dispatchOf } from '../../../../../lib/dispatchEnvelope.mjs'
import { JUDGE_AGENT, MANIFEST_FILE, buildJudgeManifest, judgePaths, judgeTask, resumeCommand } from '../../lib/judgment/manifest.mjs'

const RUN_DIR = '/data/output/automation-review/reporteditor/2026-11-18'
const CLUSTERS = [
  { id: 'Shot_WDIO#7:abab1212:p1', slug: 'Shot_WDIO_7_abab1212_p1', cases: 2, images: 6 },
  { id: 'Cluster_WDIO#12:aaaa1111', slug: 'Cluster_WDIO_12_aaaa1111', cases: 3, images: 0 },
]

describe('judgePaths', () => {
  it('names the run-relative input and output files of a cluster', () => {
    expect(judgePaths('Cluster_WDIO_12_aaaa1111')).toEqual({ input: 'judgment/in/Cluster_WDIO_12_aaaa1111.json', output: 'judgment/out/Cluster_WDIO_12_aaaa1111.json' })
    expect(MANIFEST_FILE).toBe('judgment/manifest.json')
  })
})

describe('resumeCommand', () => {
  it('is the run.sh resume line for the run folder, quoted when needed', () => {
    expect(resumeCommand(RUN_DIR)).toBe(`bash skills/automation-review/scripts/run.sh resume --run ${RUN_DIR}`)
    expect(resumeCommand("/tmp/my runs/it's")).toBe(`bash skills/automation-review/scripts/run.sh resume --run '/tmp/my runs/it'\\''s'`)
  })
})

describe('judgeTask', () => {
  it('is short and names the input file, the output file, the run folder and the image rule', () => {
    const task = judgeTask({ cluster: CLUSTERS[0], runDir: RUN_DIR })
    expect(task).toContain(`${RUN_DIR}/judgment/in/Shot_WDIO_7_abab1212_p1.json`)
    expect(task).toContain(`${RUN_DIR}/judgment/out/Shot_WDIO_7_abab1212_p1.json`)
    expect(task).toContain(`relative to the run folder ${RUN_DIR}`)
    expect(task).toContain('Read every image listed under images before deciding')
    expect(task).toContain('Write only the output file')
    expect(task.length).toBeLessThan(800)
  })

  it('counts cases and images in words', () => {
    expect(judgeTask({ cluster: CLUSTERS[0], runDir: RUN_DIR })).toContain('(2 cases, 6 images)')
    expect(judgeTask({ cluster: { ...CLUSTERS[1], cases: 1, images: 1 }, runDir: RUN_DIR })).toContain('(1 case, 1 image)')
  })
})

describe('buildJudgeManifest', () => {
  const manifest = buildJudgeManifest({ runId: 'reporteditor:2026-11-18', runDir: RUN_DIR, clusters: CLUSTERS })

  it('has one buildDispatchRequest request per cluster, agentName automation-review-judge, args { label, task, output_file }', () => {
    expect(manifest).toMatchObject({ apiVersion: 'automation-review/v1', kind: 'JudgeManifest', stage: 'judge', runId: 'reporteditor:2026-11-18', runDir: RUN_DIR, resume: resumeCommand(RUN_DIR) })
    expect(manifest.requests).toHaveLength(2)
    const [first] = manifest.requests
    expect(JUDGE_AGENT).toBe('automation-review-judge')
    expect(Object.keys(first.dispatch)).toEqual(['agentName', 'args'])
    expect(dispatchOf(first)).toEqual({
      agentName: 'automation-review-judge',
      args: { label: 'judge:Shot_WDIO_7_abab1212_p1', task: judgeTask({ cluster: CLUSTERS[0], runDir: RUN_DIR }), output_file: `${RUN_DIR}/judgment/out/Shot_WDIO_7_abab1212_p1.json` },
    })
    expect(first.dispatch).not.toHaveProperty('model')
  })

  it('records the cluster, its run-relative files and its sizes beside the envelope', () => {
    expect(manifest.requests[1]).toMatchObject({ cluster: 'Cluster_WDIO#12:aaaa1111', input: 'judgment/in/Cluster_WDIO_12_aaaa1111.json', output: 'judgment/out/Cluster_WDIO_12_aaaa1111.json', cases: 3, images: 0 })
  })

  it('output_file is absolute; the recorded input/output are run-relative', () => {
    expect(manifest.requests.every((r) => r.dispatch.args.output_file.startsWith('/'))).toBe(true)
    expect(manifest.requests.every((r) => !r.input.startsWith('/') && !r.output.startsWith('/'))).toBe(true)
  })
})
