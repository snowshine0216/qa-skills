#!/usr/bin/env node
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { callBridge } from '../../../lib/spawn-bridge.mjs'

// Pure: build task prompt with output_format hint
export function buildSpawnTask(args) {
  const hint = args.output_format === 'json'
    ? '\n\nOutput JSON only. No markdown wrapper, no preamble, no commentary.'
    : '\n\nOutput markdown only.'
  return (args.task ?? '') + hint
}

async function stubContentFor(_filePath) {
  return '# PR Impact\n\nTest stub.\n'
}

async function materializeOutputs(manifestPath, requests) {
  for (const request of requests) {
    const args = request?.openclaw?.args ?? {}
    if (args.output_file) {
      const absPath = resolve(dirname(manifestPath), args.output_file)
      const content = args.output_format === 'json'
        ? `${JSON.stringify({ run_key: 'TEST-RUN' }, null, 2)}\n`
        : await stubContentFor(absPath)
      await mkdir(dirname(absPath), { recursive: true })
      await writeFile(absPath, content, 'utf8')
    }
  }
  return requests.map(request => ({ label: request?.openclaw?.args?.label ?? 'spawn', status: 'completed' }))
}

export async function runFromManifest(manifestPath, opts = {}) {
  const payload = JSON.parse(await readFile(manifestPath, 'utf8'))
  const requests = Array.isArray(payload.requests) ? payload.requests : []

  let results
  if (process.env.TEST_SPAWN_OUTPUT_MODE === 'materialize') {
    results = await materializeOutputs(manifestPath, requests)
  } else {
    if (requests.length === 0) {
      const outputPath = join(dirname(manifestPath), 'spawn_results.json')
      await writeFile(outputPath, `${JSON.stringify({ results: [] }, null, 2)}\n`, 'utf8')
      return { results: [], failed: false }
    }

    results = []
    for (const request of requests) {
      const args = request?.openclaw?.args ?? {}
      const outputFile = args.output_file ? resolve(dirname(manifestPath), args.output_file) : null
      const label = args.label ?? 'spawn'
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
  }

  const outputPath = join(dirname(manifestPath), 'spawn_results.json')
  await writeFile(outputPath, `${JSON.stringify({ results }, null, 2)}\n`, 'utf8')
  return { results, failed: results.some(r => r.status !== 'completed') }
}

export function parseCliArgs(argv) {
  const [manifestPath, ...rest] = argv
  if (!manifestPath) {
    return {
      error: 'Usage: spawn_from_manifest.mjs <manifest-path> [--cwd <dir>]',
      exitCode: 1,
    }
  }

  let cwd
  for (let i = 0; i < rest.length; i += 1) {
    if (rest[i] === '--cwd') {
      const value = rest[i + 1]
      if (!value) {
        return {
          error: 'Error: --cwd flag requires a directory argument',
          exitCode: 1,
        }
      }
      cwd = value
      i += 1
    }
  }

  return { manifestPath, cwd }
}

async function main() {
  const parsed = parseCliArgs(process.argv.slice(2))
  if (parsed.error) {
    console.error(parsed.error)
    process.exit(parsed.exitCode ?? 1)
  }

  const opts = parsed.cwd ? { cwd: parsed.cwd } : {}
  if (parsed.cwd) {
    process.chdir(parsed.cwd)
  }

  const result = await runFromManifest(parsed.manifestPath, opts)
  process.exit(result.failed ? 1 : 0)
}

const currentPath = fileURLToPath(import.meta.url)
const executedPath = process.argv[1] ? resolve(process.argv[1]) : ''
if (currentPath === executedPath) {
  main().catch(err => {
    console.error(err.message)
    process.exit(1)
  })
}
