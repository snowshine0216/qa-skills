#!/usr/bin/env node

import { writeFileSync, mkdirSync, statSync, readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { resolveConfig, buildAuthHeader, summarizeJobs, matchPattern, sanitizeFilename } from './jenkins.mjs'
import { extractFailures, matchArtifactsToTests } from './extract-failures.mjs'
import { buildImagePairRequest, parseClassification } from './analyze-image.mjs'
import { buildReport, buildOverview, categorizeResults } from './build-report.mjs'
import { runFromManifest } from '../../../lib/spawn-from-manifest.mjs'
import { mergeConfig, loadDotenv } from '../../../lib/env.mjs'
import { resolveSkillRunDir } from '../../../lib/output.mjs'
import { buildJenkinsAnalysisCard } from '../../../lib/feishu/templates/jenkins-analysis.mjs'
import { isMainModule } from '../../../lib/isMainModule.mjs'

// Pure: build run key from analysis scope
export function buildRunKey(ci, view, timestamp, job = null) {
  const scope = view ?? job ?? 'analysis'
  return `${ci}-${scope}-${timestamp}`
}

// Pure: chunk array into batches
export function chunkArray(arr, size) {
  const chunks = []
  for (let i = 0; i < arr.length; i += size) {
    chunks.push(arr.slice(i, i + size))
  }
  return chunks
}

// Pure: check if all Feishu config vars are present
export function checkFeishuConfig(config) {
  const appId = config.FEISHU_APP_ID
  const appSecret = config.FEISHU_APP_SECRET
  const chatId = config.FEISHU_CHAT_ID
  if (!appId || !appSecret || !chatId) return null
  return { appId, appSecret, chatId }
}

// Pure: parse analyze-specific CLI args
export function parseAnalyzeArgs(argv) {
  const result = { ci: null, view: null, job: null, build: null, last: false, threshold: 0.7 }
  let i = 0
  while (i < argv.length) {
    const arg = argv[i]
    if (arg === '--ci') { result.ci = argv[i + 1] ?? null; i += 2; continue }
    if (arg === '--view') { result.view = argv[i + 1] ?? null; i += 2; continue }
    if (arg === '--job') { result.job = argv[i + 1] ?? null; i += 2; continue }
    if (arg === '--build') { result.build = argv[i + 1] ?? null; i += 2; continue }
    if (arg === '--last') { result.last = true; i += 1; continue }
    if (arg === '--threshold') { result.threshold = parseFloat(argv[i + 1] ?? '0.7'); i += 2; continue }
    i += 1
  }
  return result
}

// I/O: fetch JSON from Jenkins
async function jenkinsRequest(baseUrl, authHeader, path) {
  const url = `${baseUrl}${path}`
  const res = await fetch(url, {
    method: 'GET',
    headers: { Authorization: authHeader, Accept: 'application/json' },
  })
  if (!res.ok) throw new Error(`Jenkins API error ${res.status}: ${url}`)
  const text = await res.text()
  try { return JSON.parse(text) } catch { return text }
}

// I/O: download artifact with retry for 429/5xx
async function downloadWithRetry(baseUrl, authHeader, artifactPath, destPath, maxRetries = 2) {
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const url = `${baseUrl}${artifactPath}`
      const res = await fetch(url, {
        method: 'GET',
        headers: { Authorization: authHeader },
      })
      if (res.status === 429 || res.status >= 500) {
        if (attempt < maxRetries) {
          const delay = Math.pow(2, attempt) * 1000
          await new Promise(r => setTimeout(r, delay))
          continue
        }
      }
      if (!res.ok) throw new Error(`Download failed ${res.status}: ${url}`)
      const buf = Buffer.from(await res.arrayBuffer())
      mkdirSync(dirname(destPath), { recursive: true })
      writeFileSync(destPath, buf)
      return destPath
    } catch (err) {
      if (attempt >= maxRetries) throw err
    }
  }
}

async function main() {
  const args = parseAnalyzeArgs(process.argv.slice(2))
  const config = mergeConfig(process.env, loadDotenv())

  const ciLabel = args.ci ?? config.JENKINS_DEFAULT_CI
  if (!ciLabel) {
    console.error('Missing --ci flag and JENKINS_DEFAULT_CI is not set.')
    process.exit(1)
  }

  // Check Feishu config upfront
  const feishu = checkFeishuConfig(config)
  if (!feishu) {
    console.log('Feishu not fully configured (need FEISHU_APP_ID, FEISHU_APP_SECRET, FEISHU_CHAT_ID). Skipping notification.')
  }

  const { url: jenkinsUrl, user, token } = resolveConfig(config, ciLabel)
  const authHeader = buildAuthHeader(user, token)

  const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19).replace('T', '-')
  const runKey = buildRunKey(ciLabel, args.view, timestamp, args.job)
  const outputDir = resolveSkillRunDir('jenkins', runKey)
  const imagesDir = resolve(outputDir, 'images')
  mkdirSync(imagesDir, { recursive: true })

  // Require --view or --job
  if (!args.view && !args.job) {
    console.error('Must specify --view <viewName> or --job <jobName>.')
    process.exit(1)
  }

  // Step 1: Get failing jobs
  let failingJobs = []
  if (args.view) {
    const viewPath = `/view/${encodeURIComponent(args.view)}`
    const data = await jenkinsRequest(jenkinsUrl, authHeader, `${viewPath}/api/json?tree=jobs[name,url,color,lastBuild[number,result,timestamp]]`)
    const jobs = data.jobs || []
    failingJobs = jobs.filter(j => !j.color?.endsWith('_anime') && j.color !== 'disabled' && j.lastBuild?.result === 'FAILURE')
  } else if (args.job) {
    const data = await jenkinsRequest(jenkinsUrl, authHeader, `/job/${encodeURIComponent(args.job)}/api/json?tree=name,url,color,lastBuild[number,result,timestamp]`)
    if (data.lastBuild?.result === 'FAILURE') failingJobs = [data]
  }

  console.log(`Found ${failingJobs.length} failing job(s).`)
  if (failingJobs.length === 0) {
    const report = buildReport([], { timestamp: new Date().toISOString(), ci: ciLabel, view: args.view })
    writeFileSync(resolve(outputDir, 'report.md'), report)
    writeFileSync(resolve(outputDir, 'run.json'), JSON.stringify({ runKey, ci: ciLabel, view: args.view, failingJobs: 0, generatedAt: new Date().toISOString() }, null, 2))
    console.log(`No failures. Report: ${resolve(outputDir, 'report.md')}`)
    return
  }

  // Step 2: For each failing job, fetch console + artifacts + download images
  const allImagePairs = []
  for (const job of failingJobs) {
    const jobName = sanitizeFilename(job.name)
    const buildNum = job.lastBuild?.number ?? 'lastBuild'
    const buildBase = `/job/${encodeURIComponent(jobName)}/${buildNum}`
    const jobUrl = `${jenkinsUrl}${buildBase}`

    console.log(`Analyzing: ${jobName} #${buildNum}`)

    // Fetch console
    let consoleText = ''
    try {
      const consoleData = await jenkinsRequest(jenkinsUrl, authHeader, `${buildBase}/consoleText`)
      consoleText = typeof consoleData === 'string' ? consoleData : ''
    } catch { /* console fetch failed, continue with artifact enumeration */ }

    // Extract failures from console
    const failures = extractFailures(consoleText)

    // Fetch artifact list
    let artifacts = []
    try {
      const artData = await jenkinsRequest(jenkinsUrl, authHeader, `${buildBase}/artifact/api/json`)
      artifacts = (artData.artifacts || []).filter(a => matchPattern(a.fileName, '*.png'))
    } catch { /* no artifacts, continue */ }

    // Download images
    const downloadResults = await Promise.allSettled(
      artifacts.map(async (a) => {
        const safeName = sanitizeFilename(a.fileName)
        const destPath = resolve(imagesDir, `${jobName}_${safeName}`)
        await downloadWithRetry(jenkinsUrl, authHeader, `${buildBase}/artifact/${a.relativePath}`, destPath)
        return { fileName: safeName, localPath: destPath, artifactPath: a.relativePath }
      })
    )
    const downloaded = downloadResults.filter(r => r.status === 'fulfilled').map(r => r.value)

    // Match artifacts to failures (or use all artifacts if console parsing found nothing)
    const { matched } = failures.length > 0
      ? matchArtifactsToTests(downloaded.map(d => d.fileName), failures)
      : { matched: [] }

    // Pair baseline + actual images
    const baselines = downloaded.filter(d => d.fileName.toLowerCase().includes('baseline'))
    const actuals = downloaded.filter(d => d.fileName.toLowerCase().includes('actual'))

    for (const baseline of baselines) {
      const baseKey = baseline.fileName.replace(/_?baseline/i, '')
      const actual = actuals.find(a => a.fileName.replace(/_?actual/i, '') === baseKey)
      if (actual) {
        // Check image size and warn
        try {
          const stats = statSync(baseline.localPath)
          if (stats.size > 5 * 1024 * 1024) {
            console.log(`Warning: ${baseline.fileName} is ${(stats.size / 1024 / 1024).toFixed(1)}MB — may exceed API image size limits.`)
          }
        } catch { /* stat failed, continue */ }

        allImagePairs.push({
          baselinePath: baseline.localPath,
          actualPath: actual.localPath,
          context: { testName: baseKey, suiteName: jobName, jobName, jobUrl },
        })
      }
    }
  }

  console.log(`Found ${allImagePairs.length} image pair(s) to analyze.`)

  // Step 3: Analyze image pairs via manifest-based spawn
  const allResults = []
  if (allImagePairs.length > 0) {
    const manifestRequests = allImagePairs.map((pair, i) => {
      const outputFile = resolve(outputDir, `image-verdict-${i}.json`)
      return buildImagePairRequest(pair.baselinePath, pair.actualPath, pair.context, outputFile)
    })
    const manifest = { requests: manifestRequests }
    const manifestPath = resolve(outputDir, 'image-analysis-manifest.json')
    writeFileSync(manifestPath, JSON.stringify(manifest, null, 2))

    // The test seam materializes stub verdicts in-process; every real run hands
    // the manifest to the calling agent (CLAUDE.md "Spawn Bridge").
    if (process.env.TEST_SPAWN_OUTPUT_MODE !== 'materialize') {
      console.log(`SPAWN_ORCHESTRATOR: ${manifestPath}`)
      process.exit(0)
    }

    const { failed } = await runFromManifest(manifestPath)
    if (failed) console.warn('[jenkins] Some image pair analyses failed — check spawn_results.json')

    for (let i = 0; i < allImagePairs.length; i++) {
      const pair = allImagePairs[i]
      const outputFile = resolve(outputDir, `image-verdict-${i}.json`)
      try {
        const text = readFileSync(outputFile, 'utf8')
        const result = parseClassification(text, pair.context)
        allResults.push({ ...result, jobName: pair.context.jobName, jobUrl: pair.context.jobUrl })
      } catch (err) {
        console.error(`[jenkins] verdict read/parse failed for ${outputFile}: ${err.message}`)
        allResults.push({
          classification: 'needs_human_review',
          confidence: 0.0,
          reasoning: `Failed to read or parse verdict: ${err.message}`,
          testName: pair.context.testName,
          suiteName: pair.context.suiteName,
          jobName: pair.context.jobName,
          jobUrl: pair.context.jobUrl,
        })
      }
    }
  }

  // Step 4: Build report
  const metadata = {
    timestamp: new Date().toISOString(),
    ci: ciLabel,
    view: args.view ?? args.job ?? 'unknown',
    runKey,
    totalJobs: failingJobs.length,
    failedJobs: failingJobs.length,
  }

  const report = buildReport(allResults, metadata)
  writeFileSync(resolve(outputDir, 'report.md'), report)

  const context = { allResults, metadata, imagePairsCount: allImagePairs.length }
  writeFileSync(resolve(outputDir, 'context.json'), JSON.stringify(context, null, 2))

  const runMeta = {
    runKey,
    ci: ciLabel,
    view: args.view,
    job: args.job,
    failingJobs: failingJobs.length,
    imagePairsAnalyzed: allImagePairs.length,
    resultsCount: allResults.length,
    threshold: args.threshold,
    generatedAt: new Date().toISOString(),
    outputDir,
  }
  writeFileSync(resolve(outputDir, 'run.json'), JSON.stringify(runMeta, null, 2))

  console.log(`Report: ${resolve(outputDir, 'report.md')}`)

  // Step 5: Feishu notification (non-blocking)
  if (feishu) {
    try {
      const { createFeishuClient, sendInteractiveCard } = await import('../../../lib/feishu/client.mjs')
      const client = createFeishuClient(feishu.appId, feishu.appSecret)
      const overview = buildOverview(allResults, metadata)
      const groups = categorizeResults(allResults)
      const card = buildJenkinsAnalysisCard({
        overview,
        topReviewItems: groups.needs_human_review.slice(0, 3),
        reportPath: resolve(outputDir, 'report.md'),
        ci: ciLabel,
        view: args.view ?? args.job ?? 'unknown',
        runKey,
      })
      await sendInteractiveCard(client, feishu.chatId, card)
      console.log('Feishu notification sent.')
    } catch (err) {
      console.log(`Feishu notification failed (non-blocking): ${err.message}`)
    }
  }
}

if (isMainModule(import.meta.url)) {
  main().catch(err => { console.error(err.message); process.exit(1) })
}
