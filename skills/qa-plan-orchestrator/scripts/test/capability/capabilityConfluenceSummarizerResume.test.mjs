// Step 3 live dispatch (plan 2026-07-18; ADR 0025 §4) — END-TO-END resume proof.
//
// This drives the REAL stack (makeConfluenceSummarizer -> runSingleAgent under
// SPAWN_BRIDGE=orchestrator -> ensureCapabilityEvidence -> runCapabilityFetch's
// seam) and hand-plays the orchestrator: whenever the fetch throws
// OrchestratorSpawnSignal it reads the emitted spawn manifest, writes a canned
// agent response to the requested output_file, and re-enters — exactly what
// run.sh's --resume loop does. The point is to prove the whole "wait for the
// summarizer, THEN advance" contract converges offline: a Confluence multi-hit
// takes two spawn cycles (select, then summarize) and only afterwards does the
// run reach `fetch-prepared` with a grounding `confluence-summary` in the
// manifest. No manifest is sealed until the summary exists, so each --resume
// cleanly re-enters the fetch.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { makeConfluenceSummarizer } from '../../lib/capability/capabilityConfluenceSummarizer.mjs'
import { ensureCapabilityEvidence, renderCapabilityDraftPrompt } from '../../lib/capability/ensureCapabilityEvidence.mjs'
import { OrchestratorSpawnSignal, runSingleAgent } from '../../lib/spawnAgents.mjs'

const FEATURE_ID = 'BCIN-1'
const TEST_CONFLUENCE_CONFIG = {
  origin: 'env', baseUrl: 'https://example.atlassian.net', apiPath: '/wiki/rest/api',
  authType: 'basic', email: 'qa@example.com', token: 't',
}

// execFile fake: satisfies the Tavily leg ('node' -> empty Sources) and the
// confluence-candidate export leg ('confluence export' -> writes the page file).
const execFile = (command, args) => {
  if (command === 'node') return { status: 0, stdout: '## Sources\n\n', stderr: '' }
  if (command === 'confluence' && args[0] === 'export') {
    const destDir = args[args.indexOf('--dest') + 1]
    const filename = args[args.indexOf('--file') + 1]
    const pageId = args[1]
    mkdirSync(destDir, { recursive: true })
    writeFileSync(join(destDir, filename), `# Page ${pageId}\n\nExported body for ${pageId}.\n`)
    return { status: 0, stdout: '', stderr: '' }
  }
  throw new Error(`unexpected execFile: ${command} ${(args || []).join(' ')}`)
}

// A Confluence REST search returning TWO hits -> a multi-hit -> the summarizer.
const multiHitFetch = async (url) => {
  if (String(url).includes('/content/search')) {
    return {
      status: 200, ok: true, headers: new Headers({ 'content-type': 'application/json' }),
      json: async () => ({ results: [
        { content: { id: 'a', title: 'History List Subscription' }, excerpt: 'How it works.' },
        { content: { id: 'b', title: 'Subscription Editor' }, excerpt: 'Editor fields.' },
      ], _links: {} }),
    }
  }
  throw new Error(`unexpected fetch: ${url}`)
}

let dir
let prevBridge
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'cap-confl-resume-'))
  prevBridge = process.env.SPAWN_BRIDGE
  process.env.SPAWN_BRIDGE = 'orchestrator'
})
afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
  if (prevBridge === undefined) delete process.env.SPAWN_BRIDGE
  else process.env.SPAWN_BRIDGE = prevBridge
})

const runDirFor = () => join(dir, 'run')
const manifestPathFor = () => join(runDirFor(), 'context', `capability_fetch_manifest_${FEATURE_ID}.json`)

// Hand-play the orchestrator's dispatch: turn each pending spawn manifest into a
// written output file, so the next runSingleAgent call returns it instead of
// re-throwing.
function fulfillSpawn(manifestPath) {
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
  const labels = []
  for (const req of manifest.requests) {
    const { output_file: outputFile, label } = req.dispatch.args
    labels.push(label)
    const canned = String(label).includes('select')
      ? 'a\nb'
      : '# History List Subscription\n\nDaily and weekly cadence are supported.\n'
    mkdirSync(join(outputFile, '..'), { recursive: true })
    writeFileSync(outputFile, canned)
  }
  return labels
}

describe('capability confluence summarizer — orchestrator resume convergence (Step 3)', () => {
  it('a multi-hit waits for select THEN summarize, then reaches fetch-prepared grounded by confluence-summary', async () => {
    const decisionContext = {
      decision: { feature_type: 'parity-port', legacy_reference: 'History List subscription', capability_applicability: 'required' },
      capabilityMatrixPaths: [],
      mapEntry: null,
    }
    const emptyKnowledge = { KNOWLEDGE_DIR: mkdtempSync(join(dir, 'no-catalog-')) }
    const summarize = makeConfluenceSummarizer({ runSingleAgent, runDir: runDirFor(), featureId: FEATURE_ID, phaseId: 'phase2_5' })

    const spawnOrder = []
    let ensured
    let guard = 0
    // eslint-disable-next-line no-constant-condition
    while (true) {
      if (guard++ > 6) throw new Error('did not converge within 6 resumes')
      try {
        ensured = await ensureCapabilityEvidence({
          decisionContext, runDir: runDirFor(), featureId: FEATURE_ID,
          execFile, confluenceConfig: TEST_CONFLUENCE_CONFIG, fetchImpl: multiHitFetch,
          summarize, env: emptyKnowledge,
        })
        break
      } catch (e) {
        if (!(e instanceof OrchestratorSpawnSignal)) throw e
        // Before the summary exists, NO manifest is sealed — proves each resume
        // re-enters the fetch rather than freezing an ambiguous receipt.
        expect(existsSync(manifestPathFor())).toBe(false)
        spawnOrder.push(...fulfillSpawn(e.manifestPath))
      }
    }

    // Two spawn cycles, select before summarize — the WAIT the request asked for.
    expect(spawnOrder.some((l) => l.includes('select'))).toBe(true)
    expect(spawnOrder.some((l) => l.includes('summary'))).toBe(true)
    expect(spawnOrder.findIndex((l) => l.includes('select')))
      .toBeLessThan(spawnOrder.findIndex((l) => l.includes('summary')))

    // Only NOW does the run advance.
    expect(ensured.stage).toBe('fetch-prepared')

    const manifest = JSON.parse(readFileSync(manifestPathFor(), 'utf8'))
    const summary = manifest.attempts.find((a) => a.tool === 'confluence-summary')
    expect(summary?.status).toBe('ok')
    expect(manifest.attempts.filter((a) => a.tool === 'confluence-candidate')).toHaveLength(2)

    // The summary actually grounds the downstream draft prompt (audit candidates do not).
    const rendered = await renderCapabilityDraftPrompt({
      manifest, fetchRoot: join(runDirFor(), 'context', `capability_fetch_${FEATURE_ID}`),
      slug: 'capability-matrix-history-list',
      decision: decisionContext.decision,
    })
    expect(rendered.ok).toBe(true)
    expect(rendered.prompt).toContain(`receipt:${summary.attempt_id}#${summary.artifact_id}`)
  })
})
