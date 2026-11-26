#!/usr/bin/env node

import { writeFileSync, mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { getJenkinsConfig, mergeConfig, loadDotenv } from '../../../lib/env.mjs'
import { queueUrlFromLocation } from './lib/queue-url/queueUrl.mjs'
import { JOB_API_TREE, summarizeJob } from './lib/job/summarizeJob.mjs'
import { scriptPathFromConfigXml } from './lib/job/scriptPathFromConfigXml.mjs'
import { pollConfig, pollQueueItem } from './lib/queue-item/queueItem.mjs'
import { viewSnapshotPath, normalizeViewSnapshot } from './lib/view-snapshot/viewSnapshot.mjs'

// Pure: build Basic auth header from user + token
export function buildAuthHeader(user, token) {
  return 'Basic ' + Buffer.from(`${user}:${token}`).toString('base64')
}

// Pure: resolve Jenkins config for a named CI instance from env vars
export function resolveConfig(env, ciLabel) {
  const cfg = getJenkinsConfig(env, ciLabel)
  return { ...cfg, url: cfg.url.replace(/\/$/, '') }
}

// Pure: build the base path for the jobs API endpoint, scoped to a view if specified
// Pass the raw view name as shown in the Jenkins UI (not URL-encoded).
// NOTE: Other commands (status, build, console, stop) reference job paths directly and
// do not need view scoping — jobs inside views are accessed by name regardless of view.
// A future buildJobPath(name) helper could DRY up the job-name encoding pattern.
export function buildJobsPath(view) {
  return view ? `/view/${encodeURIComponent(view)}` : ''
}

// Pure: compute a status summary from a jobs array
// Uses the color field (not lastBuild.result) for in-progress detection:
// Jenkins sets color to '<color>_anime' (e.g. 'red_anime', 'blue_anime') while a build
// is running. result is null while running and only populated on completion.
export function summarizeJobs(jobs) {
  const building = jobs.filter(j => j.color?.endsWith('_anime')).length
  const disabled = jobs.filter(j => j.color === 'disabled').length
  const neverRun = jobs.filter(j => j.lastBuild === null && j.color !== 'disabled').length
  // Exclude in-progress jobs from failing/passing — their result is null (not yet final)
  const settled = jobs.filter(j => !j.color?.endsWith('_anime') && j.color !== 'disabled')
  const failing = settled.filter(j => j.lastBuild?.result === 'FAILURE').length
  const passing = settled.filter(j => j.lastBuild?.result === 'SUCCESS').length
  return { failing, passing, building, disabled, never_run: neverRun }
}

// Pure: parse CLI arguments into a structured options object
export function parseArgs(argv) {
  const result = {
    ci: null,
    command: null,
    help: false,
    job: null,
    build: null,
    last: false,
    pattern: null,
    params: null,
    tail: null,
    tree: null,
    view: null,
    download: null,
    failOnFailures: false,
    threshold: null,
    script: null,
    scriptFile: null,
    url: null,
  }

  let i = 0
  while (i < argv.length) {
    const arg = argv[i]
    if (arg === '--help' || arg === '-h') { result.help = true; i += 1; continue }
    if (arg === '--ci') { result.ci = argv[i + 1] ?? null; i += 2; continue }
    if (arg === '--job') { result.job = argv[i + 1] ?? null; i += 2; continue }
    if (arg === '--build') { result.build = argv[i + 1] ?? null; i += 2; continue }
    if (arg === '--pattern') { result.pattern = argv[i + 1] ?? null; i += 2; continue }
    if (arg === '--params') { result.params = argv[i + 1] ?? null; i += 2; continue }
    if (arg === '--tail') { result.tail = argv[i + 1] ?? null; i += 2; continue }
    if (arg === '--tree') { result.tree = argv[i + 1] ?? null; i += 2; continue }
    if (arg === '--view') { result.view = argv[i + 1] ?? null; i += 2; continue }
    if (arg === '--last') { result.last = true; i += 1; continue }
    if (arg === '--download') { result.download = argv[i + 1] ?? null; i += 2; continue }
    if (arg === '--fail-on-failures') { result.failOnFailures = true; i += 1; continue }
    if (arg === '--threshold') { result.threshold = argv[i + 1] ?? null; i += 2; continue }
    if (arg === '--script') { result.script = argv[i + 1] ?? null; i += 2; continue }
    if (arg === '--script-file') { result.scriptFile = argv[i + 1] ?? null; i += 2; continue }
    if (arg === '--url') { result.url = argv[i + 1] ?? null; i += 2; continue }
    if (!arg.startsWith('-') && result.command === null) { result.command = arg; i += 1; continue }
    i += 1
  }

  return result
}

// Pure: sanitize artifact filename to prevent path traversal
export function sanitizeFilename(name) {
  // Extract basename first (strips all directory components), then filter characters
  const base = name.split('/').pop().split('\\').pop() ?? ''
  const cleaned = base.replace(/[^a-zA-Z0-9._-]/g, '_')
  if (!cleaned) throw new Error(`Invalid artifact filename: ${name}`)
  return cleaned
}

// Pure: build request headers — only include Content-Type for POST/PUT
export function buildRequestHeaders(authHeader, method) {
  const headers = { Authorization: authHeader, Accept: 'application/json' }
  if (method === 'POST' || method === 'PUT') {
    headers['Content-Type'] = 'application/json'
  }
  return headers
}

// Effect: download binary content and write to disk
export async function requestBinary(baseUrl, authHeader, path, destPath) {
  const url = `${baseUrl}${path}`
  const res = await fetch(url, {
    method: 'GET',
    headers: { Authorization: authHeader },
  })
  if (!res.ok) throw new Error(`Download failed ${res.status}: ${url}`)
  const buf = Buffer.from(await res.arrayBuffer())
  mkdirSync(dirname(destPath), { recursive: true })
  writeFileSync(destPath, buf)
  return destPath
}

const COMMANDS = ['jobs', 'view-snapshot', 'build', 'job', 'queue-item', 'status', 'console', 'stop', 'queue', 'nodes', 'artifacts', 'groovy']

function usage() {
  return `Usage:
  jenkins.mjs --ci <label> jobs [--pattern <glob>] [--view <name>] [--fail-on-failures]
  jenkins.mjs --ci <label> view-snapshot --view <name>
  jenkins.mjs --ci <label> build --job <jobName> [--params '<json>']
  jenkins.mjs --ci <label> job --job <jobName>
  jenkins.mjs --ci <label> queue-item --url <queueUrl>
  jenkins.mjs --ci <label> status --job <jobName> [--build <number>] [--last] [--tree <expr>]
  jenkins.mjs --ci <label> console --job <jobName> [--build <number>] [--last] [--tail <lines>]
  jenkins.mjs --ci <label> stop --job <jobName> --build <number>
  jenkins.mjs --ci <label> queue
  jenkins.mjs --ci <label> nodes
  jenkins.mjs --ci <label> artifacts --job <jobName> [--build <number>] [--last] [--pattern <glob>] [--download <dir>]

  --ci <label>            Jenkins instance label. Env prefix: JENKINS_<LABEL>_URL/USER/TOKEN
                          Omit to use JENKINS_DEFAULT_CI env var.
  --fail-on-failures      Exit code 3 if any jobs are failing (jobs command).
  --download <dir>        Download matching artifacts to <dir> (artifacts command).
  --threshold <value>     Threshold value for filtering.
  jenkins.mjs --ci <label> groovy --script-file <path.groovy>
  jenkins.mjs --ci <label> groovy --script '<groovy code>'

  --script-file <path>    Path to a .groovy file to execute via Jenkins Script Console.
  --script <code>         Inline Groovy code to execute via Jenkins Script Console.`
}

// Pure: simple glob matching (* = any chars)
export function matchPattern(str, pattern) {
  if (!pattern) return true
  const regex = new RegExp('^' + pattern.replace(/\*/g, '.*') + '$')
  return regex.test(str)
}

async function request(baseUrl, authHeader, path, { method = 'GET', body = undefined } = {}) {
  const url = `${baseUrl}${path}`
  const res = await fetch(url, {
    method,
    headers: buildRequestHeaders(authHeader, method),
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  })

  const text = await res.text()
  if (!res.ok) {
    console.error(JSON.stringify({ ok: false, status: res.status, url, error: text }, null, 2))
    process.exit(10)
  }

  try { return JSON.parse(text) } catch { return text }
}

async function postExpectingLocation(baseUrl, authHeader, path, extraHeaders = {}) {
  const url = `${baseUrl}${path}`
  const res = await fetch(url, {
    method: 'POST',
    headers: { Authorization: authHeader, ...extraHeaders },
    redirect: 'manual',
  })
  const text = await res.text()
  const accepted = res.ok || (res.status >= 300 && res.status < 400)
  if (!accepted) {
    console.error(JSON.stringify({ ok: false, status: res.status, url, error: text }, null, 2))
    process.exit(10)
  }
  return res.headers.get('location')
}

async function getJsonByUrl(authHeader, absoluteUrl) {
  const res = await fetch(absoluteUrl, {
    method: 'GET',
    headers: buildRequestHeaders(authHeader, 'GET'),
  })
  const text = await res.text()
  try {
    return { status: res.status, body: JSON.parse(text) }
  } catch {
    return { status: res.status, body: text }
  }
}

async function requestJson(baseUrl, authHeader, path, options = {}) {
  const result = await request(baseUrl, authHeader, path, options)
  return typeof result === 'string' ? { raw: result } : result
}

function isBlankScriptPath(scriptPath) {
  return scriptPath == null || String(scriptPath).trim() === ''
}

async function readJobConfigXml(baseUrl, authHeader, jobName) {
  const url = `${baseUrl}/job/${encodeURIComponent(jobName)}/config.xml`
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: { Authorization: authHeader },
    })
    if (!res.ok) return null
    return await res.text()
  } catch {
    return null
  }
}

async function summarizeJobWithScriptPath(baseUrl, authHeader, jobName, apiJson) {
  const summary = summarizeJob(apiJson)
  if (!isBlankScriptPath(summary.scriptPath)) return summary
  const scriptPath = scriptPathFromConfigXml(await readJobConfigXml(baseUrl, authHeader, jobName))
  if (scriptPath == null) return summary
  return { ...summary, scriptPath }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2))

  if (opts.help) {
    console.log(usage())
    process.exit(0)
  }

  if (!opts.command || !COMMANDS.includes(opts.command)) {
    console.error(usage())
    process.exit(1)
  }

  const config = mergeConfig(process.env, loadDotenv())
  const ciLabel = opts.ci ?? config.JENKINS_DEFAULT_CI
  if (!ciLabel) {
    const availableKeys = Object.keys(config).filter(k => k.match(/^JENKINS_.+_URL$/))
    const available = availableKeys.map(k => k.replace(/^JENKINS_/, '').replace(/_URL$/, '').toLowerCase())
    console.error(`Missing --ci flag and JENKINS_DEFAULT_CI is not set.\n`)
    if (available.length > 0) console.error(`Available instances: ${available.join(', ')}`)
    process.exit(2)
  }

  const { url, user, token } = resolveConfig(config, ciLabel)
  const auth = buildAuthHeader(user, token)

  if (opts.command === 'jobs') {
    const basePath = buildJobsPath(opts.view)
    const data = await requestJson(url, auth, `${basePath}/api/json?tree=jobs[name,url,color,lastBuild[number,result,timestamp]]`)
    const jobs = data.jobs || []
    const filtered = opts.pattern ? jobs.filter(j => matchPattern(j.name, opts.pattern)) : jobs
    console.log(JSON.stringify({ jobs: filtered, total: filtered.length, summary: summarizeJobs(filtered) }, null, 2))
    if (opts.failOnFailures && summarizeJobs(filtered).failing > 0) {
      process.exit(3)
    }
    return
  }

  if (opts.command === 'view-snapshot') {
    if (!opts.view) { console.error(usage()); process.exit(1) }
    const data = await requestJson(url, auth, viewSnapshotPath(opts.view))
    console.log(JSON.stringify(normalizeViewSnapshot(opts.view, data), null, 2))
    return
  }

  if (opts.command === 'build') {
    if (!opts.job) { console.error(usage()); process.exit(1) }
    const params = opts.params ? JSON.parse(opts.params) : null
    let buildPath
    let extraHeaders = {}
    if (params && Object.keys(params).length > 0) {
      const crumb = await requestJson(url, auth, '/crumbIssuer/api/json')
      extraHeaders = { [crumb.crumbRequestField]: crumb.crumb }
      buildPath = `/job/${encodeURIComponent(opts.job)}/buildWithParameters?${new URLSearchParams(params)}`
    } else {
      buildPath = `/job/${encodeURIComponent(opts.job)}/build`
    }
    const location = await postExpectingLocation(url, auth, buildPath, extraHeaders)
    const queue = await requestJson(url, auth, '/queue/api/json')
    console.log(JSON.stringify({
      ok: true,
      job: opts.job,
      triggered: true,
      queueUrl: queueUrlFromLocation(location, url),
      queueItem: queue.items?.[0] || null,
    }, null, 2))
    return
  }

  if (opts.command === 'job') {
    if (!opts.job) { console.error(usage()); process.exit(1) }
    const data = await requestJson(url, auth, `/job/${encodeURIComponent(opts.job)}/api/json?tree=${JOB_API_TREE}`)
    const summary = await summarizeJobWithScriptPath(url, auth, opts.job, data)
    console.log(JSON.stringify(summary, null, 2))
    return
  }

  if (opts.command === 'queue-item') {
    if (!opts.url) { console.error(usage()); process.exit(1) }
    const { intervalMs, maxAttempts } = pollConfig(process.env)
    let result
    try {
      result = await pollQueueItem({
        getJson: (apiUrl) => getJsonByUrl(auth, apiUrl),
        sleep: (ms) => new Promise(resolve => setTimeout(resolve, ms)),
        queueUrl: opts.url,
        intervalMs,
        maxAttempts,
      })
    } catch (err) {
      if (err.status) {
        console.error(JSON.stringify({ ok: false, status: err.status, url: err.url, error: err.body }, null, 2))
        process.exit(10)
      }
      throw err
    }
    console.log(JSON.stringify({
      ok: result.ok,
      url: result.url,
      gone: result.gone,
      executable: result.executable,
    }, null, 2))
    return
  }

  if (opts.command === 'status') {
    if (!opts.job) { console.error(usage()); process.exit(1) }
    if (!opts.build && !opts.last) {
      // --tree overrides the default job summary so callers can pull richer job-level
      // data (e.g. builds[...] with changeSets for commit correlation). Jenkins tree
      // syntax uses [],{} which are valid unencoded in the query string, matching the
      // default below. `||` (not `??`) so an empty --tree "" also falls back to the
      // summary rather than sending `?tree=` (which returns a bare, useless object).
      const tree = opts.tree || 'name,url,color,lastBuild[number,result,timestamp,duration,building]'
      const data = await requestJson(url, auth, `/job/${encodeURIComponent(opts.job)}/api/json?tree=${tree}`)
      console.log(JSON.stringify(data, null, 2))
      return
    }
    // --tree also narrows a single-build read (e.g. one parameter for a round's version).
    const buildPath = opts.last
      ? `/job/${encodeURIComponent(opts.job)}/lastBuild/api/json`
      : `/job/${encodeURIComponent(opts.job)}/${opts.build}/api/json`
    const data = await requestJson(url, auth, opts.tree ? `${buildPath}?tree=${opts.tree}` : buildPath)
    console.log(JSON.stringify(data, null, 2))
    return
  }

  if (opts.command === 'console') {
    if (!opts.job) { console.error(usage()); process.exit(1) }
    const buildBase = opts.last
      ? `/job/${encodeURIComponent(opts.job)}/lastBuild`
      : `/job/${encodeURIComponent(opts.job)}/${opts.build}`
    const consoleText = await request(url, auth, `${buildBase}/consoleText`)
    let output = typeof consoleText === 'string' ? consoleText : consoleText.raw || ''
    if (opts.tail) {
      const lines = output.split('\n')
      output = lines.slice(-parseInt(opts.tail, 10)).join('\n')
    }
    console.log(JSON.stringify({ job: opts.job, build: opts.last ? 'last' : opts.build, console: output }, null, 2))
    return
  }

  if (opts.command === 'stop') {
    if (!opts.job || !opts.build) { console.error(usage()); process.exit(1) }
    await request(url, auth, `/job/${encodeURIComponent(opts.job)}/${opts.build}/stop`, { method: 'POST' })
    console.log(JSON.stringify({ ok: true, job: opts.job, build: opts.build, stopped: true }, null, 2))
    return
  }

  if (opts.command === 'queue') {
    const data = await requestJson(url, auth, '/queue/api/json')
    console.log(JSON.stringify(data, null, 2))
    return
  }

  if (opts.command === 'nodes') {
    const data = await requestJson(url, auth, '/computer/api/json?tree=computer[displayName,offline,offlineCauseReason,idle,jnlpAgent,launchSupported,manualLaunchReason,numExecutors]')
    console.log(JSON.stringify(data, null, 2))
    return
  }

  if (opts.command === 'artifacts') {
    if (!opts.job) { console.error(usage()); process.exit(1) }
    const buildBase = opts.last
      ? `/job/${encodeURIComponent(opts.job)}/lastBuild`
      : `/job/${encodeURIComponent(opts.job)}/${opts.build}`
    const data = await requestJson(url, auth, `${buildBase}/api/json`)
    const artifacts = data.artifacts || []
    const filtered = opts.pattern
      ? artifacts.filter(a => matchPattern(a.fileName, opts.pattern))
      : artifacts

    if (opts.download) {
      mkdirSync(opts.download, { recursive: true })
      const results = await Promise.allSettled(
        filtered.map(a => {
          const safeName = sanitizeFilename(a.fileName)
          const destPath = `${opts.download}/${safeName}`
          return requestBinary(url, auth, `${buildBase}/artifact/${a.relativePath}`, destPath)
            .then(p => ({ ok: true, file: safeName, path: p }))
        })
      )
      const downloaded = results.filter(r => r.status === 'fulfilled').map(r => r.value)
      const failed = results.filter(r => r.status === 'rejected').map(r => ({ ok: false, error: r.reason.message }))
      console.log(JSON.stringify({ artifacts: filtered, total: filtered.length, downloaded, failed }, null, 2))
    } else {
      console.log(JSON.stringify({ artifacts: filtered, total: filtered.length, matched: filtered.length }, null, 2))
    }
    return
  }

  if (opts.command === 'groovy') {
    let scriptContent
    if (opts.scriptFile) {
      const { readFileSync } = await import('node:fs')
      scriptContent = readFileSync(opts.scriptFile, 'utf8')
    } else if (opts.script) {
      scriptContent = opts.script
    } else {
      console.error('groovy command requires --script <code> or --script-file <path>')
      process.exit(1)
    }
    const crumb = await requestJson(url, auth, '/crumbIssuer/api/json')
    const body = new URLSearchParams({ script: scriptContent }).toString()
    const res = await fetch(`${url}/scriptText`, {
      method: 'POST',
      headers: {
        Authorization: auth,
        'Content-Type': 'application/x-www-form-urlencoded',
        [crumb.crumbRequestField]: crumb.crumb,
      },
      body,
    })
    const text = await res.text()
    if (!res.ok) {
      console.error(JSON.stringify({ ok: false, status: res.status, error: text }, null, 2))
      process.exit(10)
    }
    console.log(text)
    return
  }
}

// Only run main when executed directly (not imported by tests)
// Use realpathSync to handle symlinked invocation paths (e.g. via .claude/skills/)
import { realpathSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
const _resolvedSelf = fileURLToPath(import.meta.url)
const _resolvedArgv1 = (() => { try { return realpathSync(process.argv[1]) } catch { return process.argv[1] } })()
if (_resolvedSelf === _resolvedArgv1) {
  main().catch(err => { console.error(err.message); process.exit(1) })
}
