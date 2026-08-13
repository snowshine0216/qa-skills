#!/usr/bin/env node
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { dispatchOf } from './dispatchEnvelope.mjs'

// Manifest materialization for tests, and a loud refusal for everything else.
//
// This module used to run each request itself by piping the prompt to a local
// LLM CLI. That path is gone: per CLAUDE.md ("Spawn Bridge") a manifest is a
// REQUEST FOR AN AGENT, and the calling agent is the only thing that may
// satisfy it. A subprocess standing in for the agent produced a different model,
// a different tool set, and a cost record nobody could reconcile.
//
// What survives: the test seam (TEST_SPAWN_OUTPUT_MODE=materialize) and the
// empty-manifest case, which is genuinely satisfied by writing an empty result.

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
    return { error: 'Usage: spawn_from_manifest.mjs <manifest-path> [--cwd <dir>]', exitCode: 1 }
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
    const args = dispatchOf(request).args ?? {}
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
  return requests.map(request => ({ label: dispatchOf(request).args?.label ?? 'spawn', status: 'completed' }))
}

// I/O: materialize a spawn manifest under the test seam, or refuse it.
// `_opts` is retained so the three skill-level re-exporters keep their argument
// shape; nothing reads it now that dispatch belongs to the calling agent.
export async function runFromManifest(manifestPath, _opts = {}, { stubContentFor: customStub } = {}) {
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

  // A non-empty manifest outside the test seam. Nothing here can satisfy it —
  // say so with the path, so the caller dispatches it instead of recording a
  // row of silent failures that reads like the work was attempted.
  throw new Error(
    `SPAWN_MANIFEST_NOT_DISPATCHED: ${manifestPath} carries ${requests.length} request(s) and must be ` +
    'dispatched by the calling agent (see CLAUDE.md "Spawn Bridge"). This process cannot run them.'
  )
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
