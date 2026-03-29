import { writeFileSync, mkdirSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { dirname } from 'node:path'

const KNOWN_BRIDGES = new Set(['stub', 'claude', 'codex', 'copilot', 'api', 'auto', 'orchestrator'])

// Check if a CLI binary is available (ENOENT → not installed)
function cmdExists(bin) {
  const r = spawnSync(bin, ['--version'], { encoding: 'utf8', timeout: 2000 })
  return r.error?.code !== 'ENOENT'
}

// Auto-detect best available bridge from environment
export function detectBridge() {
  if (process.env.GITHUB_TOKEN) return 'copilot'
  if (process.env.ANTHROPIC_API_KEY || process.env.LLM_API_KEY) return 'api'
  if (cmdExists('claude')) return 'claude'
  if (cmdExists('codex')) return 'codex'
  return 'stub'
}

// Anthropic Messages API (native fetch)
export async function callAnthropicAPI(task, apiKey, model) {
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ model, max_tokens: 1024, messages: [{ role: 'user', content: task }] }),
    signal: AbortSignal.timeout(30_000),
  })
  if (!res.ok) throw new Error(`Anthropic API error ${res.status}: ${await res.text()}`)
  const data = await res.json()
  const text = data.content?.[0]?.text
  if (text == null) throw new Error(`Anthropic API returned unexpected response shape: ${JSON.stringify(data)}`)
  return text
}

// OpenAI-compatible API (GitHub Models, custom endpoints)
export async function callOpenAICompat(task, baseUrl, apiKey, model) {
  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, max_tokens: 1024, messages: [{ role: 'user', content: task }] }),
    signal: AbortSignal.timeout(30_000),
  })
  if (!res.ok) throw new Error(`API error ${res.status}: ${await res.text()}`)
  const data = await res.json()
  const text = data.choices?.[0]?.message?.content
  if (text == null) throw new Error(`API returned unexpected response shape: ${JSON.stringify(data)}`)
  return text
}

async function runTask(bridge, task, outputFile, label) {
  mkdirSync(dirname(outputFile), { recursive: true })

  if (bridge === 'orchestrator') {
    throw new Error('orchestrator bridge cannot be used via processManifest — use SPAWN_BRIDGE=orchestrator in orchestrate.sh')
  }

  if (bridge === 'stub' || !task) {
    writeFileSync(
      outputFile,
      `# PR Impact\n\nPR analysis stubbed for \`${label}\`.\n` +
        `Set \`SPAWN_BRIDGE=claude\`, \`codex\`, \`copilot\`, or \`api\` to enable real analysis.\n`,
      'utf8',
    )
    console.log(`[spawn-bridge] Stubbed: ${label}`)
    return
  }

  if (bridge === 'claude') {
    console.log(`[spawn-bridge] Running claude for ${label}...`)
    const res = spawnSync('claude', ['--print', task], { encoding: 'utf8', maxBuffer: 10 * 1024 * 1024, timeout: 30_000 })
    if (res.error) throw res.error
    if (res.status !== 0) throw new Error(`claude exited ${res.status}: ${res.stderr}`)
    writeFileSync(outputFile, res.stdout, 'utf8')
  } else if (bridge === 'codex') {
    console.log(`[spawn-bridge] Running codex for ${label}...`)
    const res = spawnSync('codex', [task], { encoding: 'utf8', maxBuffer: 10 * 1024 * 1024, timeout: 30_000 })
    if (res.error) throw res.error
    if (res.status !== 0) throw new Error(`codex exited ${res.status}: ${res.stderr}`)
    writeFileSync(outputFile, res.stdout, 'utf8')
  } else if (bridge === 'copilot') {
    // GitHub Copilot: GitHub Models API via GITHUB_TOKEN
    const token = process.env.GITHUB_TOKEN
    if (!token) throw new Error('SPAWN_BRIDGE=copilot requires GITHUB_TOKEN')
    const model = process.env.COPILOT_MODEL ?? 'gpt-4o'
    console.log(`[spawn-bridge] Running GitHub Models (${model}) for ${label}...`)
    const text = await callOpenAICompat(task, 'https://models.inference.ai.azure.com', token, model)
    writeFileSync(outputFile, text, 'utf8')
  } else if (bridge === 'api') {
    const apiKey = process.env.LLM_API_KEY ?? process.env.ANTHROPIC_API_KEY
    const baseUrl = process.env.LLM_BASE_URL ?? 'https://api.anthropic.com'
    const model = process.env.LLM_MODEL ?? 'claude-sonnet-4-6'
    if (!apiKey) throw new Error('SPAWN_BRIDGE=api requires LLM_API_KEY or ANTHROPIC_API_KEY')
    if (baseUrl.includes('anthropic.com')) {
      console.log(`[spawn-bridge] Running Anthropic API (${model}) for ${label}...`)
      const text = await callAnthropicAPI(task, apiKey, model)
      writeFileSync(outputFile, text, 'utf8')
    } else {
      console.log(`[spawn-bridge] Running OpenAI-compat API (${model}) for ${label}...`)
      const text = await callOpenAICompat(task, baseUrl, apiKey, model)
      writeFileSync(outputFile, text, 'utf8')
    }
  }

  console.log(`[spawn-bridge] Done: ${label} → ${outputFile}`)
}

export async function processManifest(manifest) {
  const requests = manifest.requests ?? []
  const envBridge = process.env.SPAWN_BRIDGE

  // Delegate entire manifest to custom binary
  if (envBridge && !KNOWN_BRIDGES.has(envBridge)) {
    const result = spawnSync(envBridge, process.argv.slice(2), { stdio: 'inherit' })
    return { delegated: true, exitCode: result.status }
  }

  const bridge = !envBridge || envBridge === 'auto' ? detectBridge() : envBridge
  console.log(`[spawn-bridge] Using bridge: ${bridge}`)

  let processed = 0
  let failed = 0
  for (const req of requests) {
    const args = req?.openclaw?.args ?? {}
    const { label = 'pr', task, output_file: outputFile } = args
    if (!outputFile) continue
    try {
      await runTask(bridge, task, outputFile, label)
      processed++
    } catch (err) {
      console.error(`[spawn-bridge] Error processing ${label}: ${err.message}`)
      failed++
    }
  }
  return { processed, failed }
}

// CLI entry point (top-level await — Node 25 ESM)
if (import.meta.url === new URL(process.argv[1], 'file:').href) {
  const manifestPath = process.argv[2]
  if (!manifestPath) {
    console.error('Usage: spawn-stub.mjs <manifest.json>')
    process.exit(1)
  }
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
  const result = await processManifest(manifest)
  if (result.delegated) process.exit(result.exitCode ?? 1)
  console.log(`SPAWN_BRIDGE_DONE: ${result.processed ?? 0}`)
}
