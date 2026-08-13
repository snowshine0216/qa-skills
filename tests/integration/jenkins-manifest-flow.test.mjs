/**
 * Integration test: Jenkins analyze → buildImagePairRequest → runFromManifest pipeline
 *
 * Exercises the full manifest-based spawn flow that was refactored to remove callBridgeVision.
 * Uses real filesystem temp dirs, controlled Jenkins API fixtures, and TEST_SPAWN_OUTPUT_MODE=materialize
 * so no LLM API calls are made.
 */
import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest'
import { mkdtempSync, writeFileSync, readFileSync, mkdirSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'

import { buildImagePairRequest, parseClassification } from '../../skills/jenkins/scripts/analyze-image.mjs'
import { runFromManifest } from '../../lib/spawn-from-manifest.mjs'
import { buildReport, buildOverview } from '../../skills/jenkins/scripts/build-report.mjs'
import { buildRunKey } from '../../skills/jenkins/scripts/analyze.mjs'
import { extractFailures, matchArtifactsToTests } from '../../skills/jenkins/scripts/extract-failures.mjs'

// ---------------------------------------------------------------------------
// Jenkins API fixtures — real JSON shapes from the Jenkins REST API
// ---------------------------------------------------------------------------

const FIXTURE_VIEW_JOBS = {
  jobs: [
    {
      name: 'LoginTest',
      url: 'https://ci.example.com/job/LoginTest/',
      color: 'red',
      lastBuild: { number: 42, result: 'FAILURE', timestamp: 1714000000000 },
    },
    {
      name: 'CheckoutTest',
      url: 'https://ci.example.com/job/CheckoutTest/',
      color: 'blue',
      lastBuild: { number: 15, result: 'SUCCESS', timestamp: 1714000001000 },
    },
    {
      name: 'CartTest',
      url: 'https://ci.example.com/job/CartTest/',
      color: 'red',
      lastBuild: { number: 7, result: 'FAILURE', timestamp: 1714000002000 },
    },
  ],
}

const FIXTURE_CONSOLE_WITH_FAILURES = `
Started by user admin
[INFO] Running tests...
FAILED: LoginPage_testLoginButton
AssertionError at LoginPage_testLoginButton: expected element visible
Screenshot comparison failed: LoginPage_testLoginButton_baseline.png vs LoginPage_testLoginButton_actual.png
[INFO] Test run complete. 1 tests failed.
Build step 'Invoke top-level Maven targets' marked build as failure
Finished: FAILURE
`

const FIXTURE_CONSOLE_NO_FAILURES = `
Started by user admin
[INFO] Running tests...
[INFO] All tests passed.
Finished: SUCCESS
`

const FIXTURE_ARTIFACTS_RESPONSE = {
  artifacts: [
    { fileName: 'LoginPage_testLoginButton_baseline.png', relativePath: 'screenshots/LoginPage_testLoginButton_baseline.png', displayPath: 'screenshots/LoginPage_testLoginButton_baseline.png' },
    { fileName: 'LoginPage_testLoginButton_actual.png', relativePath: 'screenshots/LoginPage_testLoginButton_actual.png', displayPath: 'screenshots/LoginPage_testLoginButton_actual.png' },
    { fileName: 'CartSummary_testTotal_baseline.png', relativePath: 'screenshots/CartSummary_testTotal_baseline.png', displayPath: 'screenshots/CartSummary_testTotal_baseline.png' },
    { fileName: 'CartSummary_testTotal_actual.png', relativePath: 'screenshots/CartSummary_testTotal_actual.png', displayPath: 'screenshots/CartSummary_testTotal_actual.png' },
  ],
}

// A minimal valid 1x1 PNG in base64 — used as a stub image so filesystem stat calls succeed
const STUB_PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

// Track temp dirs created by this test file so we can remove them at the end.
// Prevents leakage of `jenkins-flow-test-*` folders under the OS temp dir,
// which adds up quickly in CI where the suite runs on every change.
const createdTempDirs = []

function createTempDir() {
  const dir = mkdtempSync(join(tmpdir(), 'jenkins-flow-test-'))
  createdTempDirs.push(dir)
  return dir
}

afterAll(() => {
  for (const dir of createdTempDirs) {
    rmSync(dir, { recursive: true, force: true })
  }
  createdTempDirs.length = 0
})

function writePng(filePath) {
  mkdirSync(resolve(filePath, '..'), { recursive: true })
  writeFileSync(filePath, Buffer.from(STUB_PNG_BASE64, 'base64'))
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('buildImagePairRequest — manifest entry shape', () => {
  it('produces a valid openclaw manifest entry for a single image pair', () => {
    const runDir = createTempDir()
    const baselinePath = join(runDir, 'images', 'LoginPage_testLoginButton_baseline.png')
    const actualPath = join(runDir, 'images', 'LoginPage_testLoginButton_actual.png')
    const outputFile = join(runDir, 'image-verdict-0.json')
    const context = { testName: 'testLoginButton', suiteName: 'LoginTest', jobName: 'LoginTest', jobUrl: 'https://ci.example.com/job/LoginTest/42' }

    const request = buildImagePairRequest(baselinePath, actualPath, context, outputFile)

    expect(request.dispatch.agentName).toBe('image-comparison-reviewer')
    expect(request.dispatch.args.output_file).toBe(outputFile)
    expect(request.dispatch.args.output_format).toBe('json')
    expect(request.dispatch.args.label).toBe('testLoginButton')
    expect(request.dispatch.args.task).toContain(baselinePath)
    expect(request.dispatch.args.task).toContain(actualPath)
    expect(request.dispatch.args.task).toContain('BASELINE')
    expect(request.dispatch.args.task).toContain('ACTUAL')
  })

  it('produces one entry per image pair from a batch of fixtures', () => {
    const runDir = createTempDir()
    const pairs = FIXTURE_ARTIFACTS_RESPONSE.artifacts
      .filter(a => a.fileName.toLowerCase().includes('baseline'))
      .map((baseline) => {
        const baseKey = baseline.fileName.replace(/_?baseline\.png$/i, '')
        const actualName = `${baseKey}_actual.png`
        const actualArtifact = FIXTURE_ARTIFACTS_RESPONSE.artifacts.find(a => a.fileName === actualName)
        if (!actualArtifact) return null
        return { baseline, actual: actualArtifact }
      })
      .filter(Boolean)

    expect(pairs).toHaveLength(2)

    const requests = pairs.map((pair, i) => {
      const ctx = { testName: pair.baseline.fileName.replace(/_?baseline\.png$/i, ''), suiteName: 'LoginTest', jobName: 'LoginTest', jobUrl: 'https://ci.example.com/job/LoginTest/42' }
      const outputFile = join(runDir, `image-verdict-${i}.json`)
      return buildImagePairRequest(
        join(runDir, 'images', pair.baseline.fileName),
        join(runDir, 'images', pair.actual.fileName),
        ctx,
        outputFile
      )
    })

    expect(requests).toHaveLength(2)
    for (const req of requests) {
      expect(req.dispatch.agentName).toBe('image-comparison-reviewer')
      expect(req.dispatch.args.output_format).toBe('json')
    }
  })
})

describe('extractFailures → matchArtifactsToTests — console to artifact correlation', () => {
  it('extracts failures from Jenkins console text fixture', () => {
    const failures = extractFailures(FIXTURE_CONSOLE_WITH_FAILURES)
    expect(failures.length).toBeGreaterThan(0)
    expect(failures.some(f => f.testName.includes('LoginPage') || f.testName.includes('testLoginButton'))).toBe(true)
  })

  it('returns empty failures for a clean console', () => {
    const failures = extractFailures(FIXTURE_CONSOLE_NO_FAILURES)
    expect(failures).toEqual([])
  })

  it('matches artifact filenames to extracted failures', () => {
    const failures = extractFailures(FIXTURE_CONSOLE_WITH_FAILURES)
    const artifactNames = FIXTURE_ARTIFACTS_RESPONSE.artifacts.map(a => a.fileName)
    const { matched } = matchArtifactsToTests(artifactNames, failures)
    expect(matched.length).toBeGreaterThan(0)
  })
})

describe('runFromManifest with TEST_SPAWN_OUTPUT_MODE=materialize — single image pair', () => {
  const savedEnv = { ...process.env }

  beforeEach(() => {
    process.env.TEST_SPAWN_OUTPUT_MODE = 'materialize'
    delete process.env.SPAWN_BRIDGE
  })

  afterEach(() => {
    // Restore env
    for (const key of Object.keys(process.env)) {
      if (!(key in savedEnv)) delete process.env[key]
    }
    Object.assign(process.env, savedEnv)
  })

  it('materializes verdict JSON for a single image pair request', async () => {
    const runDir = createTempDir()
    const baselinePath = join(runDir, 'images', 'LoginPage_baseline.png')
    const actualPath = join(runDir, 'images', 'LoginPage_actual.png')
    writePng(baselinePath)
    writePng(actualPath)

    const outputFile = join(runDir, 'image-verdict-0.json')
    const context = { testName: 'testLogin', suiteName: 'LoginTest', jobName: 'LoginTest', jobUrl: 'https://ci.example.com/job/LoginTest/42' }
    const request = buildImagePairRequest(baselinePath, actualPath, context, outputFile)

    const manifestPath = join(runDir, 'manifest.json')
    writeFileSync(manifestPath, JSON.stringify({ requests: [request] }))

    const { failed } = await runFromManifest(manifestPath)

    expect(failed).toBe(false)
    // The materialize stub writes '{}' for JSON files
    const verdictRaw = readFileSync(outputFile, 'utf8')
    expect(verdictRaw.trim()).toBeTruthy()
  })

  it('writes spawn_results.json after materializing', async () => {
    const runDir = createTempDir()
    const outputFile = join(runDir, 'image-verdict-0.json')
    const context = { testName: 'testCart', suiteName: 'CartTest', jobName: 'CartTest', jobUrl: 'https://ci.example.com/job/CartTest/7' }
    const request = buildImagePairRequest(
      join(runDir, 'images', 'cart_baseline.png'),
      join(runDir, 'images', 'cart_actual.png'),
      context,
      outputFile
    )

    const manifestPath = join(runDir, 'manifest.json')
    writeFileSync(manifestPath, JSON.stringify({ requests: [request] }))

    await runFromManifest(manifestPath)

    const spawnResults = JSON.parse(readFileSync(join(runDir, 'spawn_results.json'), 'utf8'))
    expect(spawnResults.results).toHaveLength(1)
    expect(spawnResults.results[0].status).toBe('completed')
  })

  it('materializes all verdicts for a batch of image pairs', async () => {
    const runDir = createTempDir()
    const imagePairs = [
      { baseline: 'LoginPage_testLoginButton_baseline.png', actual: 'LoginPage_testLoginButton_actual.png', testName: 'testLoginButton', suiteName: 'LoginTest' },
      { baseline: 'CartSummary_testTotal_baseline.png', actual: 'CartSummary_testTotal_actual.png', testName: 'testTotal', suiteName: 'CartTest' },
    ]

    const requests = imagePairs.map((pair, i) => {
      writePng(join(runDir, 'images', pair.baseline))
      writePng(join(runDir, 'images', pair.actual))
      const ctx = { testName: pair.testName, suiteName: pair.suiteName, jobName: pair.suiteName, jobUrl: `https://ci.example.com/job/${pair.suiteName}/42` }
      return buildImagePairRequest(
        join(runDir, 'images', pair.baseline),
        join(runDir, 'images', pair.actual),
        ctx,
        join(runDir, `image-verdict-${i}.json`)
      )
    })

    const manifestPath = join(runDir, 'manifest.json')
    writeFileSync(manifestPath, JSON.stringify({ requests }))

    const { failed, results } = await runFromManifest(manifestPath)

    expect(failed).toBe(false)
    expect(results).toHaveLength(2)
    expect(results.every(r => r.status === 'completed')).toBe(true)
  })
})

describe('parseClassification → buildReport — full pipeline output', () => {
  it('parses default stub verdict ({}) as needs_human_review', () => {
    // Default materialize stub produces '{}' for JSON files — parseClassification must handle it gracefully
    const result = parseClassification('{}', { testName: 'testLogin', suiteName: 'LoginTest' })
    expect(result.classification).toBe('needs_human_review')
    expect(result.testName).toBe('testLogin')
    expect(result.suiteName).toBe('LoginTest')
  })

  it('parses a real classification verdict JSON correctly', () => {
    const verdictJson = JSON.stringify({
      classification: 'real_regression',
      confidence: 0.92,
      reasoning: 'Login button shifted 20px to the right',
      diffDetails: 'Button element moved from x:120 to x:140',
    })
    const result = parseClassification(verdictJson, { testName: 'testLoginButton', suiteName: 'LoginTest' })
    expect(result.classification).toBe('real_regression')
    expect(result.confidence).toBe(0.92)
    expect(result.reasoning).toBe('Login button shifted 20px to the right')
    expect(result.testName).toBe('testLoginButton')
  })

  it('builds a report from mixed classification results', () => {
    const results = [
      {
        classification: 'real_regression',
        confidence: 0.92,
        reasoning: 'Button moved',
        diffDetails: 'shifted 20px',
        testName: 'testLoginButton',
        suiteName: 'LoginTest',
        jobName: 'LoginTest',
        jobUrl: 'https://ci.example.com/job/LoginTest/42',
      },
      {
        classification: 'environment_flake',
        confidence: 0.75,
        reasoning: 'Anti-aliasing difference',
        diffDetails: 'pixel-level rendering',
        testName: 'testCartIcon',
        suiteName: 'CartTest',
        jobName: 'CartTest',
        jobUrl: 'https://ci.example.com/job/CartTest/7',
      },
    ]
    const metadata = {
      timestamp: '2026-04-19T10:00:00.000Z',
      ci: 'web_ci',
      view: 'REGRESSION_JOBS',
      runKey: 'web_ci-REGRESSION_JOBS-2026-04-19-100000',
      totalJobs: 2,
      failedJobs: 2,
    }

    const report = buildReport(results, metadata)

    expect(report).toContain('# Jenkins Analysis Report')
    expect(report).toContain('Real Regressions')
    expect(report).toContain('testLoginButton')
    expect(report).toContain('Environment Failures')
    expect(report).toContain('Anti-aliasing difference')
  })
})

describe('end-to-end: analyze → buildImagePairRequest → runFromManifest → parseClassification → buildReport', () => {
  const savedEnv = { ...process.env }

  beforeEach(() => {
    process.env.TEST_SPAWN_OUTPUT_MODE = 'materialize'
    delete process.env.SPAWN_BRIDGE
  })

  afterEach(() => {
    for (const key of Object.keys(process.env)) {
      if (!(key in savedEnv)) delete process.env[key]
    }
    Object.assign(process.env, savedEnv)
  })

  it('produces a well-formed report from Jenkins fixture data with no LLM calls', async () => {
    const runDir = createTempDir()
    const imagesDir = join(runDir, 'images')
    mkdirSync(imagesDir, { recursive: true })

    // Step 1: Simulate what analyze.mjs does — identify failing jobs from fixture data
    const failingJobs = FIXTURE_VIEW_JOBS.jobs.filter(
      j => !j.color?.endsWith('_anime') && j.color !== 'disabled' && j.lastBuild?.result === 'FAILURE'
    )
    expect(failingJobs).toHaveLength(2)

    // Step 2: Simulate downloading images and pairing them (baseline + actual)
    // In the real flow, analyze.mjs downloads images; here we write stubs directly
    const allImagePairs = []
    for (const job of failingJobs) {
      const jobName = job.name
      const jobUrl = `${job.url}${job.lastBuild.number}`
      const artifacts = FIXTURE_ARTIFACTS_RESPONSE.artifacts
      const baselines = artifacts.filter(a => a.fileName.toLowerCase().includes('baseline'))
      const actuals = artifacts.filter(a => a.fileName.toLowerCase().includes('actual'))

      for (const baseline of baselines) {
        const baseKey = baseline.fileName.replace(/_?baseline\.png$/i, '')
        const actual = actuals.find(a => a.fileName.replace(/_?actual\.png$/i, '') === baseKey)
        if (!actual) continue

        const baselinePath = join(imagesDir, `${jobName}_${baseline.fileName}`)
        const actualPath = join(imagesDir, `${jobName}_${actual.fileName}`)
        writePng(baselinePath)
        writePng(actualPath)

        allImagePairs.push({
          baselinePath,
          actualPath,
          context: {
            testName: baseKey,
            suiteName: jobName,
            jobName,
            jobUrl,
          },
        })
      }
    }

    expect(allImagePairs.length).toBeGreaterThan(0)

    // Step 3: Build manifest from image pairs (mirrors analyze.mjs step 3)
    const manifestRequests = allImagePairs.map((pair, i) => {
      const outputFile = join(runDir, `image-verdict-${i}.json`)
      return buildImagePairRequest(pair.baselinePath, pair.actualPath, pair.context, outputFile)
    })
    const manifestPath = join(runDir, 'image-analysis-manifest.json')
    writeFileSync(manifestPath, JSON.stringify({ requests: manifestRequests }, null, 2))

    // Step 4: Run from manifest with TEST_SPAWN_OUTPUT_MODE=materialize (no LLM)
    const { failed } = await runFromManifest(manifestPath)
    expect(failed).toBe(false)

    // Step 5: Parse verdicts from materialized output files (mirrors analyze.mjs step 3 post-run)
    const allResults = []
    for (let i = 0; i < allImagePairs.length; i++) {
      const pair = allImagePairs[i]
      const outputFile = join(runDir, `image-verdict-${i}.json`)
      const text = readFileSync(outputFile, 'utf8')
      const result = parseClassification(text, pair.context)
      allResults.push({ ...result, jobName: pair.context.jobName, jobUrl: pair.context.jobUrl })
    }

    expect(allResults).toHaveLength(allImagePairs.length)
    // All results parsed from the default stub ('{}') must be needs_human_review
    expect(allResults.every(r => r.classification === 'needs_human_review')).toBe(true)

    // Step 6: Build report (mirrors analyze.mjs step 4)
    const runKey = buildRunKey('web_ci', 'REGRESSION_JOBS', '2026-04-19-100000')
    const metadata = {
      timestamp: new Date().toISOString(),
      ci: 'web_ci',
      view: 'REGRESSION_JOBS',
      runKey,
      totalJobs: failingJobs.length,
      failedJobs: failingJobs.length,
    }
    const report = buildReport(allResults, metadata)

    // Verify report structure
    expect(report).toContain('# Jenkins Analysis Report')
    expect(report).toContain('web_ci')
    expect(report).toContain('REGRESSION_JOBS')
    expect(report).toContain('Needs Human Review')

    // Verify the overview correctly reflects the analyzed pairs
    const overview = buildOverview(allResults, metadata)
    expect(overview.imagesAnalyzed).toBe(allImagePairs.length)
    expect(overview.needsReview).toBe(allImagePairs.length)
  })

  it('handles zero image pairs gracefully — empty manifest produces empty results', async () => {
    const runDir = createTempDir()
    const manifestPath = join(runDir, 'image-analysis-manifest.json')
    writeFileSync(manifestPath, JSON.stringify({ requests: [] }, null, 2))

    const { failed, results } = await runFromManifest(manifestPath)
    expect(failed).toBe(false)
    expect(results).toEqual([])

    const report = buildReport([], {
      timestamp: '2026-04-19T10:00:00.000Z',
      ci: 'web_ci',
      view: 'REGRESSION_JOBS',
    })
    expect(report).toContain('No failures found')
  })

  it('injects custom stubContentFor to simulate specific LLM classifications', async () => {
    const runDir = createTempDir()
    writePng(join(runDir, 'images', 'checkout_baseline.png'))
    writePng(join(runDir, 'images', 'checkout_actual.png'))

    const context = { testName: 'testCheckout', suiteName: 'CheckoutTest', jobName: 'CheckoutTest', jobUrl: 'https://ci.example.com/job/CheckoutTest/15' }
    const outputFile = join(runDir, 'image-verdict-0.json')
    const request = buildImagePairRequest(
      join(runDir, 'images', 'checkout_baseline.png'),
      join(runDir, 'images', 'checkout_actual.png'),
      context,
      outputFile
    )
    const manifestPath = join(runDir, 'manifest.json')
    writeFileSync(manifestPath, JSON.stringify({ requests: [request] }))

    // Inject a custom stub that returns a real_regression verdict
    const customStub = async (_filePath) => JSON.stringify({
      classification: 'real_regression',
      confidence: 0.88,
      reasoning: 'Checkout button is missing from the page',
      diffDetails: 'Button element not found at expected coordinates',
    })

    await runFromManifest(manifestPath, {}, { stubContentFor: customStub })

    const text = readFileSync(outputFile, 'utf8')
    const result = parseClassification(text, context)

    expect(result.classification).toBe('real_regression')
    expect(result.confidence).toBe(0.88)
    expect(result.testName).toBe('testCheckout')
  })
})

describe('buildRunKey — run key format matches expected pattern', () => {
  it('produces deterministic run keys from fixtures', () => {
    const key = buildRunKey('web_ci', 'REGRESSION_JOBS', '2026-04-19-100000')
    expect(key).toBe('web_ci-REGRESSION_JOBS-2026-04-19-100000')
  })

  it('uses job name when no view provided', () => {
    const key = buildRunKey('android_ci', null, '2026-04-19-100000', 'LoginTest')
    expect(key).toBe('android_ci-LoginTest-2026-04-19-100000')
  })
})
