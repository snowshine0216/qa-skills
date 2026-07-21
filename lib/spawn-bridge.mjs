import { spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { isMainModule } from '../lib/isMainModule.mjs'

const KNOWN_BRIDGES = new Set(['stub', 'claude', 'codex', 'orchestrator'])

// Pure: check if a CLI binary is reachable (ENOENT → not installed)
function cmdExists(bin) {
  const r = spawnSync(bin, ['--version'], { encoding: 'utf8', timeout: 2000 })
  return r.error?.code !== 'ENOENT'
}

// Pure: pick the best available bridge from the current environment
// Priority: claude CLI → codex CLI → stub
export function detectBridge(env = process.env, hasCmd = cmdExists) {
  if (hasCmd('claude')) return 'claude'
  if (hasCmd('codex')) return 'codex'
  return 'stub'
}

// Pure: resolve which bridge to use from opts + env
export function resolveBridge(opts = {}) {
  const envBridge = process.env.SPAWN_BRIDGE
  return opts.bridge ?? (!envBridge || envBridge === 'auto' ? detectBridge() : envBridge)
}

// I/O: send a single prompt to the selected bridge, return the response string
export async function callBridge(prompt, opts = {}) {
  const bridge = resolveBridge(opts)

  if (bridge === 'api' || bridge === 'copilot') {
    throw new Error(
      `Bridge '${bridge}' has been removed. Use SPAWN_BRIDGE=orchestrator for agent sessions or SPAWN_BRIDGE=claude for CLI sessions.`
    )
  }

  if (!KNOWN_BRIDGES.has(bridge)) {
    // Custom binary path: pipe prompt via stdin, capture stdout
    const res = spawnSync(bridge, [], {
      input: prompt,
      encoding: 'utf8',
      maxBuffer: 10 * 1024 * 1024,
      timeout: opts.timeout ?? 120_000,
    })
    if (res.error) throw res.error
    if (res.status !== 0) throw new Error(`Bridge exited ${res.status}: ${res.stderr}`)
    return res.stdout
  }

  if (bridge === 'stub') {
    return `# Stub Output\n\nSet SPAWN_BRIDGE=orchestrator to enable real LLM subagent spawning.\n`
  }

  if (bridge === 'claude') {
    const res = spawnSync('claude', ['--print', prompt], {
      encoding: 'utf8',
      maxBuffer: 10 * 1024 * 1024,
      timeout: opts.timeout ?? 120_000,
    })
    if (res.error) throw res.error
    if (res.status !== 0) throw new Error(`claude exited ${res.status}: ${res.stderr}`)
    return res.stdout
  }

  if (bridge === 'codex') {
    const res = spawnSync('codex', [prompt], {
      encoding: 'utf8',
      maxBuffer: 10 * 1024 * 1024,
      timeout: opts.timeout ?? 120_000,
    })
    if (res.error) throw res.error
    if (res.status !== 0) throw new Error(`codex exited ${res.status}: ${res.stderr}`)
    return res.stdout
  }

  if (bridge === 'orchestrator') {
    throw new Error(
      'orchestrator bridge: process the spawn manifest via runSubagent in the agent context — do not call callBridge'
    )
  }

  throw new Error(`Unknown bridge: ${bridge}`)
}

// Pure: parse LLM response into a verdict object, tolerating markdown fences and freetext.
// Always returns at least { verdict, reason }. When the response is valid JSON, all fields
// (including image_description, confidence, etc.) are preserved.
export function parseVerdictResponse(text) {
  const stripped = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```\s*$/, '')
  try {
    const parsed = JSON.parse(stripped)
    return { verdict: 'unknown', reason: '', ...parsed }
  } catch {
    const verdictMatch = stripped.match(/\b(false_alarm|real_failure|update_baseline|unknown)\b/i)
    return {
      verdict: verdictMatch ? verdictMatch[1].toLowerCase() : 'unknown',
      reason: stripped.slice(0, 200),
    }
  }
}

// I/O: run all requests from a spawn manifest, writing verdict.json per entry
export async function runManifest(manifestPath, opts = {}) {
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
  const requests = manifest.requests ?? []
  let passed = 0
  let failed = 0
  for (const req of requests) {
    let output_file
    try {
      const args = req.openclaw.args
      output_file = args.output_file
      const { task } = args
      const response = await callBridge(task, opts)
      const verdict = parseVerdictResponse(response)
      mkdirSync(dirname(output_file), { recursive: true })
      writeFileSync(output_file, JSON.stringify(verdict))
      passed++
    } catch (err) {
      console.error(`[spawn-bridge] failed for ${output_file}: ${err.message}`)
      failed++
    }
  }
  return { passed, failed }
}

// CLI entry point: node lib/spawn-bridge.mjs <manifest.json>
async function main() {
  const manifestPath = process.argv[2]
  if (!manifestPath) {
    console.error('Usage: spawn-bridge.mjs <manifest.json>')
    process.exit(1)
  }
  const { passed, failed } = await runManifest(manifestPath)
  console.log(`[spawn-bridge] done: ${passed} passed, ${failed} failed`)
  if (failed > 0) process.exit(1)
}
if (isMainModule(import.meta.url)) main()
