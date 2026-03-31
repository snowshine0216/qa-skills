#!/usr/bin/env node
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { callBridge } from './spawn-bridge.mjs'

// Pure: build task prompt with output_format hint
export function buildSpawnTask(args) {
  const hint = args.output_format === 'json'
    ? '\n\nOutput JSON only. No markdown wrapper, no preamble, no commentary.'
    : '\n\nOutput markdown only.'
  return (args.task ?? '') + hint
}

// Pure: parse CLI argv into { manifestPath, cwd? } or { error, exitCode }
export function parseCliArgs(argv) {
  const [manifestPath, ...rest] = argv
  if (!manifestPath) {
    return { error: 'Usage: spawn-from-manifest.mjs <manifest-path> [--cwd <dir>]', exitCode: 1 }
  }

  let cwd
  for (let i = 0; i < rest.length; i += 1) {
    if (rest[i] === '--cwd') {
      const value = rest[i + 1]
      if (!value) {
        return { error: 'Error: --cwd flag requires a directory argument', exitCode: 1 }
      }
      cwd = value
      i += 1
    }
  }

  return { manifestPath, cwd }
}

// I/O: default stub — json files get {}, all others get # Stub
export async function stubContentFor(filePath, _taskText) {
  return filePath.endsWith('.json') ? '{}\n' : '# Stub\n'
}

// Pure: extract explicit output paths embedded in task text as numbered list items
function parseRequiredOutputPaths(taskText) {
  const paths = []
  const re = /^\d+\.\s+`([^`]+)`\s+—/gm
  let m
  while ((m = re.exec(taskText)) !== null) {
    paths.push(m[1])
  }
  return paths
}

async function materializeOutputs(manifestPath, requests, customStub) {
  const stubFn = customStub ?? stubContentFor
  for (const request of requests) {
    const args = request?.openclaw?.args ?? {}
    if (args.output_file) {
      const absPath = resolve(dirname(manifestPath), args.output_file)
      const content = await stubFn(absPath, args.task ?? '')
      await mkdir(dirname(absPath), { recursive: true })
      await writeFile(absPath, content, 'utf8')
    } else {
      const taskText = args.task ?? ''
      const paths = parseRequiredOutputPaths(taskText)
      for (const filePath of paths) {
        await mkdir(dirname(filePath), { recursive: true })
        await writeFile(filePath, await stubFn(filePath, taskText), 'utf8')
      }
    }
  }
  return requests.map(request => ({ label: request?.openclaw?.args?.label ?? 'spawn', status: 'completed' }))
}

// I/O: run all requests from a spawn manifest
export async function runFromManifest(manifestPath, opts = {}, { stubContentFor: customStub } = {}) {
  let payload
  try {
    payload = JSON.parse(await readFile(manifestPath, 'utf8'))
  } catch (err) {
    throw new Error(`Failed to parse manifest JSON at ${manifestPath}: ${err.message}`)
  }

  const requests = Array.isArray(payload.requests) ? payload.requests : []

  if (process.env.TEST_SPAWN_OUTPUT_MODE === 'materialize') {
    const results = await materializeOutputs(manifestPath, requests, customStub)
    const outputPath = join(dirname(manifestPath), 'spawn_results.json')
    await writeFile(outputPath, `${JSON.stringify({ results }, null, 2)}\n`, 'utf8')
    return { results, failed: results.some(r => r.status !== 'completed') }
  }

  if (requests.length === 0) {
    const outputPath = join(dirname(manifestPath), 'spawn_results.json')
    await writeFile(outputPath, `${JSON.stringify({ results: [] }, null, 2)}\n`, 'utf8')
    return { results: [], failed: false }
  }

  const results = []
  for (const request of requests) {
    const args = request?.openclaw?.args ?? {}
    const agentName = request?.openclaw?.agentName ?? null
    const outputFile = args.output_file ? resolve(dirname(manifestPath), args.output_file) : null
    const label = args.label ?? 'spawn'

    if (agentName && process.env.SPAWN_BRIDGE !== 'orchestrator') {
      console.warn(`[spawn_from_manifest] agentName '${agentName}' ignored — use SPAWN_BRIDGE=orchestrator for named-agent routing`)
    }

    try {
      const task = buildSpawnTask(args)
      const text = await callBridge(task, opts)
      if (!text || text.trim() === '') throw new Error('callBridge returned empty response')
      if (outputFile) {
        await mkdir(dirname(outputFile), { recursive: true })
        await writeFile(outputFile, text, 'utf8')
      }
      results.push({ kind: 'bridge', label, status: 'completed' })
    } catch (err) {
      results.push({ kind: 'bridge', label, status: 'failed', error: err.message })
    }
  }

  const outputPath = join(dirname(manifestPath), 'spawn_results.json')
  await writeFile(outputPath, `${JSON.stringify({ results }, null, 2)}\n`, 'utf8')
  return { results, failed: results.some(r => r.status !== 'completed') }
}

// I/O: CLI entry point
export async function runCli(argv, customStub = undefined) {
  const parsed = parseCliArgs(argv)
  if (parsed.error) {
    console.error(parsed.error)
    process.exit(parsed.exitCode ?? 1)
  }

  if (parsed.cwd) process.chdir(parsed.cwd)

  const result = await runFromManifest(parsed.manifestPath, {}, customStub ? { stubContentFor: customStub } : {})
  process.exit(result.failed ? 1 : 0)
}

const currentPath = fileURLToPath(import.meta.url)
const executedPath = process.argv[1] ? resolve(process.argv[1]) : ''
if (currentPath === executedPath) {
  runCli(process.argv.slice(2)).catch(err => { console.error(err.message); process.exit(1) })
}
