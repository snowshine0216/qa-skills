// skills/qa-artifact-map/scripts/test/dispatchSummarizer.test.mjs
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { dispatchSummarizer } from '../lib/dispatchSummarizer.mjs'

let dir
let origLog

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'qa-artifact-map-dispatch-'))
  origLog = console.log
  console.log = () => {}
})

afterEach(() => {
  console.log = origLog
  rmSync(dir, { recursive: true, force: true })
})

const ROWS = [
  { relPath: 'halt_phase5a.md', status: 'halted', stageId: 'phase5a', typeLabel: 'HALT marker' },
  { relPath: 'qa_plan_final.md', status: 'final', stageId: 'phase7', typeLabel: 'promoted plan' },
]
const INPUT_DIGEST = 'snapshot-digest-1'

const dispatch = (args) => dispatchSummarizer({ inputDigest: INPUT_DIGEST, ...args })

describe('dispatchSummarizer', () => {
  it('writes spawn_manifest_qa_artifact_map_summary.json + _meta.json and logs SPAWN_MANIFEST', () => {
    const runDir = join(dir, 'run')
    mkdirSync(runDir, { recursive: true })
    const outputFile = join(dir, '.qa-artifact-map-narrative.json')

    const logs = []
    console.log = (...args) => logs.push(args.join(' '))
    dispatch({
      issueKey: 'X-1',
      target: { id: 'qa-plan-orchestrator' },
      classifiedRows: ROWS,
      outputFile,
      runDir,
    })

    expect(existsSync(join(runDir, 'spawn_manifest_qa_artifact_map_summary.json'))).toBe(true)
    expect(existsSync(join(runDir, '_meta.json'))).toBe(true)
    expect(logs.some((l) => l.startsWith('SPAWN_MANIFEST:'))).toBe(true)
    expect(logs.some((l) => l.includes(join(runDir, 'spawn_manifest_qa_artifact_map_summary.json')))).toBe(true)
  })

  it('does NOT create the narrative output file itself (that is the subagent\'s job)', () => {
    const runDir = join(dir, 'run')
    mkdirSync(runDir, { recursive: true })
    const outputFile = join(dir, '.qa-artifact-map-narrative.json')
    dispatch({ issueKey: 'X-1', target: { id: 'qa-plan-orchestrator' }, classifiedRows: ROWS, outputFile, runDir })
    expect(existsSync(outputFile)).toBe(false)
  })

  it('_meta.json records subagent_runtime, agent_name, manifest_path, expected_output', () => {
    const runDir = join(dir, 'run')
    mkdirSync(runDir, { recursive: true })
    const outputFile = join(dir, '.qa-artifact-map-narrative.json')
    dispatch({ issueKey: 'X-1', target: { id: 'qa-plan-orchestrator' }, classifiedRows: ROWS, outputFile, runDir })
    const meta = JSON.parse(readFileSync(join(runDir, '_meta.json'), 'utf8'))
    expect(meta.agent_name).toBe('qa-artifact-map-summarizer')
    expect(meta.expected_output).toBe(outputFile)
    expect(meta.manifest_path).toBe(join(runDir, 'spawn_manifest_qa_artifact_map_summary.json'))
    expect(typeof meta.subagent_runtime).toBe('string')
    expect(meta.non_final_row_count).toBe(1)
    expect(meta.input_digest).toBe(INPUT_DIGEST)
  })

  it('the manifest\'s task text is the buildSummarizerPrompt output (embeds relPath rows)', () => {
    const runDir = join(dir, 'run')
    mkdirSync(runDir, { recursive: true })
    const outputFile = join(dir, '.qa-artifact-map-narrative.json')
    dispatch({ issueKey: 'X-1', target: { id: 'qa-plan-orchestrator' }, classifiedRows: ROWS, outputFile, runDir })
    const manifest = JSON.parse(readFileSync(join(runDir, 'spawn_manifest_qa_artifact_map_summary.json'), 'utf8'))
    expect(manifest.requests[0].openclaw.args.task).toMatch(/halt_phase5a\.md/)
    expect(manifest.requests[0].openclaw.args.task).toContain(`"input_digest": "${INPUT_DIGEST}"`)
    expect(manifest.requests[0].openclaw.args.output_file).toBe(outputFile)
    expect(manifest.requests[0].openclaw.args.label).toBe('artifact-map-summary-X-1')
  })

  it('does not import callBridge / runManifest / runSubagent', () => {
    const src = readFileSync(
      join(import.meta.url.replace('file://', '').replace(/\/scripts\/test\/[^/]+$/, ''), 'scripts/lib/dispatchSummarizer.mjs'),
      'utf8',
    )
    expect(src).not.toMatch(/callBridge|runManifest|runSubagent/)
  })
})
