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

function parseRequiredOutputPaths(taskText) {
  const paths = []
  const re = /^\d+\.\s+`([^`]+)`\s+—/gm
  let m
  while ((m = re.exec(taskText)) !== null) {
    paths.push(m[1])
  }
  return paths
}

async function stubContentFor(filePath) {
  if (filePath.endsWith('.json')) {
    return '{}\n'
  }
  return '# Stub\n'
}

async function materializeOutputs(manifestPath, requests) {
  for (const request of requests) {
    const args = request?.openclaw?.args ?? {}
    if (args.output_file) {
      const absPath = resolve(dirname(manifestPath), args.output_file)
      const content = args.output_format === 'json'
        ? `${JSON.stringify({
            run_key: 'TEST-RUN',
            generated_at: '2026-03-21T00:00:00.000Z',
          }, null, 2)}\n`
        : '# Generated Output\n\n'
      await mkdir(dirname(absPath), { recursive: true })
      await writeFile(absPath, content, 'utf8')
    } else {
      const taskText = args.task ?? ''
      const paths = parseRequiredOutputPaths(taskText)
      for (const filePath of paths) {
        await mkdir(dirname(filePath), { recursive: true })
        await writeFile(filePath, await stubContentFor(filePath), 'utf8')
      }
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
        const model = request?.openclaw?.model ?? null
        const agentName = request?.openclaw?.agentName ?? null
        if (agentName && process.env.SPAWN_BRIDGE !== 'orchestrator') {
          console.warn(`[spawn_from_manifest] agentName '${agentName}' ignored — use SPAWN_BRIDGE=orchestrator for named-agent routing`)
        }
        const spawnOpts = model ? { ...opts, model } : opts
        const text = await callBridge(task, spawnOpts)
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

async function main() {
  const argv = process.argv.slice(2)
  const manifestPath = argv[0]
  if (!manifestPath) {
    console.error('Usage: spawn_from_manifest.mjs <manifest-path> [--cwd <dir>]')
    process.exit(1)
  }
  const result = await runFromManifest(manifestPath)
  process.exit(result.failed ? 1 : 0)
}

const currentPath = fileURLToPath(import.meta.url)
const executedPath = process.argv[1] ? resolve(process.argv[1]) : ''
if (currentPath === executedPath) {
  main().catch(err => { console.error(err.message); process.exit(1) })
}
