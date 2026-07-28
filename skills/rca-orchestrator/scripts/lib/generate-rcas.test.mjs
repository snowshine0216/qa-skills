import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs'
import { join } from 'path'
import { tmpdir } from 'os'
import { buildRcaSpawnManifest, generateRcas, normalizeResult, shouldReuse } from './generate-rcas.mjs'

describe('shouldReuse', () => {
  it('returns false when reuse is false', () => {
    expect(shouldReuse('/some/file.md', false)).toBe(false)
  })

  it('returns false when reuse is true but file does not exist', () => {
    expect(shouldReuse('/nonexistent/path/QA-9999.md', true)).toBe(false)
  })

  it('returns true when reuse is true and file exists', () => {
    const dir = mkdtempSync(join(tmpdir(), 'rca-reuse-'))
    const file = join(dir, 'QA-1.md')
    writeFileSync(file, '# RCA content')
    try {
      expect(shouldReuse(file, true)).toBe(true)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

describe('normalizeResult', () => {
  it('returns a result object with the correct shape', () => {
    const result = normalizeResult('QA-1234', '/output/rca/QA-1234.md', 'completed', null)
    expect(result).toEqual({
      issueKey: 'QA-1234',
      outputFile: '/output/rca/QA-1234.md',
      status: 'completed',
      error: null,
    })
  })

  it('includes error when provided', () => {
    const result = normalizeResult('QA-1234', '/output/rca/QA-1234.md', 'failed', 'fetch error')
    expect(result.error).toBe('fetch error')
    expect(result.status).toBe('failed')
  })

  it('returns status "reused" for reused files', () => {
    expect(normalizeResult('QA-5678', '/out/QA-5678.md', 'reused', null).status).toBe('reused')
  })

  it('is deterministic — same input produces same output', () => {
    const a = normalizeResult('QA-1', '/out/QA-1.md', 'completed', null)
    const b = normalizeResult('QA-1', '/out/QA-1.md', 'completed', null)
    expect(a).toEqual(b)
  })
})

describe('buildRcaSpawnManifest', () => {
  const issues = [
    { issue_key: 'QA-1', rca_input_file: '/in/QA-1.json', rca_output_file: '/out/QA-1.md' },
    { issue_key: 'QA-2', rca_input_file: '/in/QA-2.json', rca_output_file: '/out/QA-2.md' },
  ]

  it('emits one request per issue, addressed to the rca-writer agent', () => {
    const manifest = buildRcaSpawnManifest(issues)
    expect(manifest.requests).toHaveLength(2)
    for (const request of manifest.requests) {
      expect(request.openclaw.agentName).toBe('rca-writer')
      expect(request.openclaw.args.runtime).toBe('subagent')
    }
  })

  it('names each issue as the label and its output file as output_file', () => {
    const [first] = buildRcaSpawnManifest(issues).requests
    expect(first.openclaw.args.label).toBe('QA-1')
    expect(first.openclaw.args.output_file).toBe('/out/QA-1.md')
  })

  it('carries the input file path in the task so the agent can read the context', () => {
    const [first] = buildRcaSpawnManifest(issues).requests
    expect(first.openclaw.args.task).toContain('QA-1')
    expect(first.openclaw.args.task).toContain('/in/QA-1.json')
  })

  it('never emits an empty output_file — the orchestrator would re-spawn forever', () => {
    const manifest = buildRcaSpawnManifest([{ issue_key: 'QA-3', rca_input_file: '/in/QA-3.json', rca_output_file: '' }])
    expect(manifest.requests).toHaveLength(0)
  })

  it('is a no-op on an empty issue list', () => {
    expect(buildRcaSpawnManifest([]).requests).toEqual([])
  })
})

describe('generateRcas — dispatch and resume', () => {
  let root, genManifest, resultsFile, outDir

  const writeManifest = (issues) => writeFileSync(genManifest, JSON.stringify({ issues }))
  const issue = (key) => ({
    issue_key: key,
    rca_input_file: join(root, 'in', `${key}.json`),
    rca_output_file: join(outDir, `${key}.md`),
  })

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'rca-generate-'))
    outDir = join(root, 'out')
    mkdirSync(outDir, { recursive: true })
    mkdirSync(join(root, 'in'), { recursive: true })
    genManifest = join(root, 'generation-manifest.json')
    resultsFile = join(root, 'spawn-results.json')
    for (const key of ['QA-1', 'QA-2']) {
      writeFileSync(join(root, 'in', `${key}.json`), JSON.stringify({ issueKey: key, comments: [], prUrls: [] }))
    }
  })

  afterEach(() => rmSync(root, { recursive: true, force: true }))

  it('first pass emits a manifest and writes no results yet', async () => {
    writeManifest([issue('QA-1'), issue('QA-2')])
    const outcome = await generateRcas(genManifest, resultsFile, { reuse: false })

    expect(outcome.manifestPath).toBeTruthy()
    expect(existsSync(outcome.manifestPath)).toBe(true)
    expect(existsSync(resultsFile)).toBe(false)

    const manifest = JSON.parse(readFileSync(outcome.manifestPath, 'utf8'))
    expect(manifest.requests.map(r => r.openclaw.args.label)).toEqual(['QA-1', 'QA-2'])
  })

  it('second pass records every landed output as completed', async () => {
    writeManifest([issue('QA-1'), issue('QA-2')])
    await generateRcas(genManifest, resultsFile, { reuse: false })
    // The dispatched subagents write their output files.
    writeFileSync(join(outDir, 'QA-1.md'), '# RCA QA-1')
    writeFileSync(join(outDir, 'QA-2.md'), '# RCA QA-2')

    const outcome = await generateRcas(genManifest, resultsFile, { reuse: false })

    expect(outcome.manifestPath).toBeNull()
    const results = JSON.parse(readFileSync(resultsFile, 'utf8'))
    expect(results.total_issues).toBe(2)
    expect(results.results.map(r => r.status)).toEqual(['completed', 'completed'])
  })

  it('records an output the subagent never wrote as failed, not silently missing', async () => {
    writeManifest([issue('QA-1'), issue('QA-2')])
    await generateRcas(genManifest, resultsFile, { reuse: false })
    writeFileSync(join(outDir, 'QA-1.md'), '# RCA QA-1')

    const outcome = await generateRcas(genManifest, resultsFile, { reuse: false })

    expect(outcome.manifestPath).toBeNull()
    const results = JSON.parse(readFileSync(resultsFile, 'utf8'))
    const byKey = Object.fromEntries(results.results.map(r => [r.issueKey, r]))
    expect(byKey['QA-1'].status).toBe('completed')
    expect(byKey['QA-2'].status).toBe('failed')
    expect(byKey['QA-2'].error).toMatch(/no output/i)
  })

  it('reuse keeps an existing output and excludes it from the manifest', async () => {
    writeManifest([issue('QA-1'), issue('QA-2')])
    writeFileSync(join(outDir, 'QA-1.md'), '# previously generated')

    const outcome = await generateRcas(genManifest, resultsFile, { reuse: true })

    const manifest = JSON.parse(readFileSync(outcome.manifestPath, 'utf8'))
    expect(manifest.requests.map(r => r.openclaw.args.label)).toEqual(['QA-2'])
    expect(readFileSync(join(outDir, 'QA-1.md'), 'utf8')).toBe('# previously generated')
  })

  it('without reuse, a stale output is cleared so a resume cannot report it as this run', async () => {
    writeManifest([issue('QA-1')])
    writeFileSync(join(outDir, 'QA-1.md'), '# stale from a previous run')

    await generateRcas(genManifest, resultsFile, { reuse: false })

    expect(existsSync(join(outDir, 'QA-1.md'))).toBe(false)
  })

  it('writes an empty result set, and no manifest, when there is nothing to generate', async () => {
    writeManifest([])
    const outcome = await generateRcas(genManifest, resultsFile, { reuse: false })

    expect(outcome.manifestPath).toBeNull()
    const results = JSON.parse(readFileSync(resultsFile, 'utf8'))
    expect(results.total_issues).toBe(0)
    expect(results.results).toEqual([])
  })

  it('finalizes immediately when reuse satisfies every issue', async () => {
    writeManifest([issue('QA-1')])
    writeFileSync(join(outDir, 'QA-1.md'), '# previously generated')

    const outcome = await generateRcas(genManifest, resultsFile, { reuse: true })

    expect(outcome.manifestPath).toBeNull()
    const results = JSON.parse(readFileSync(resultsFile, 'utf8'))
    expect(results.results.map(r => r.status)).toEqual(['reused'])
  })
})
