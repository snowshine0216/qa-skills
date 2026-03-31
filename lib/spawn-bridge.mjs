import { spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname } from 'node:path'

const KNOWN_BRIDGES = new Set(['stub', 'claude', 'codex', 'copilot', 'api', 'auto', 'orchestrator'])

// Pure: check if a CLI binary is reachable (ENOENT → not installed)
function cmdExists(bin) {
  const r = spawnSync(bin, ['--version'], { encoding: 'utf8', timeout: 2000 })
  return r.error?.code !== 'ENOENT'
}

// I/O: retrieve GitHub token — env var first, then gh auth token CLI fallback
function resolveGitHubToken(env = process.env) {
  if (env.GITHUB_TOKEN) return env.GITHUB_TOKEN
  const r = spawnSync('gh', ['auth', 'token'], { encoding: 'utf8', timeout: 3000 })
  if (r.error || r.status !== 0) return null
  return r.stdout.trim() || null
}

// Pure: pick the best available bridge from the current environment
// Priority: SPAWN_BRIDGE=copilot (explicit) or gh auth → api (API key) → claude CLI → codex CLI → stub
export function detectBridge(env = process.env, hasCmd = cmdExists, getGhToken = resolveGitHubToken) {
  if (env.SPAWN_BRIDGE === 'copilot') return 'copilot'
  if (env.ANTHROPIC_API_KEY || env.LLM_API_KEY) return 'api'
  if (hasCmd('gh') && getGhToken(env)) return 'copilot'
  if (hasCmd('claude')) return 'claude'
  if (hasCmd('codex')) return 'codex'
  return 'stub'
}

// I/O: Anthropic Messages API via native fetch
export async function callAnthropicAPI(prompt, apiKey, model) {
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model,
      max_tokens: 4096,
      messages: [{ role: 'user', content: prompt }],
    }),
    signal: AbortSignal.timeout(120_000),
  })
  if (!res.ok) throw new Error(`Anthropic API error ${res.status}: ${await res.text()}`)
  const data = await res.json()
  const text = data.content?.[0]?.text
  if (text == null) throw new Error(`Unexpected Anthropic response shape: ${JSON.stringify(data)}`)
  return text
}

// I/O: OpenAI-compatible endpoint (GitHub Models, custom endpoints)
export async function callOpenAICompat(prompt, baseUrl, apiKey, model) {
  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      max_tokens: 4096,
      messages: [{ role: 'user', content: prompt }],
    }),
    signal: AbortSignal.timeout(120_000),
  })
  if (!res.ok) throw new Error(`API error ${res.status}: ${await res.text()}`)
  const data = await res.json()
  const text = data.choices?.[0]?.message?.content
  if (text == null) throw new Error(`Unexpected OpenAI response shape: ${JSON.stringify(data)}`)
  return text
}

// Pure: resolve which bridge to use from opts + env
export function resolveBridge(opts = {}) {
  const envBridge = process.env.SPAWN_BRIDGE
  return opts.bridge ?? (!envBridge || envBridge === 'auto' ? detectBridge() : envBridge)
}

// I/O: Anthropic Messages API with vision content blocks
export async function callAnthropicAPIVision(content, apiKey, model) {
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model,
      max_tokens: 4096,
      messages: [{ role: 'user', content }],
    }),
    signal: AbortSignal.timeout(120_000),
  })
  if (!res.ok) throw new Error(`Anthropic API error ${res.status}: ${await res.text()}`)
  const data = await res.json()
  const text = data.content?.[0]?.text
  if (text == null) throw new Error(`Unexpected Anthropic response shape: ${JSON.stringify(data)}`)
  return text
}

// I/O: OpenAI-compatible endpoint with vision content blocks
export async function callOpenAICompatVision(content, baseUrl, apiKey, model) {
  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      max_tokens: 4096,
      messages: [{ role: 'user', content }],
    }),
    signal: AbortSignal.timeout(120_000),
  })
  if (!res.ok) throw new Error(`API error ${res.status}: ${await res.text()}`)
  const data = await res.json()
  const text = data.choices?.[0]?.message?.content
  if (text == null) throw new Error(`Unexpected OpenAI response shape: ${JSON.stringify(data)}`)
  return text
}

// Pure: build Anthropic vision content array from images + text
function buildAnthropicVisionContent(textPrompt, images) {
  const imageBlocks = images.map((img) => ({
    type: 'image',
    source: { type: 'base64', media_type: img.mediaType, data: img.data.toString('base64') },
  }))
  return [...imageBlocks, { type: 'text', text: textPrompt }]
}

// Pure: build OpenAI vision content array from images + text
function buildOpenAIVisionContent(textPrompt, images) {
  const imageBlocks = images.map((img) => ({
    type: 'image_url',
    image_url: { url: `data:${img.mediaType};base64,${img.data.toString('base64')}` },
  }))
  return [...imageBlocks, { type: 'text', text: textPrompt }]
}

const VISION_UNSUPPORTED = new Set(['stub', 'claude', 'codex'])

// I/O: send a vision prompt (text + images) to the selected bridge
export async function callBridgeVision(textPrompt, images, opts = {}) {
  if (!images || images.length === 0) throw new Error('images array must not be empty')
  const bridge = resolveBridge(opts)

  if (VISION_UNSUPPORTED.has(bridge) || !KNOWN_BRIDGES.has(bridge)) {
    throw new Error(`Bridge '${bridge}' does not support vision. Use api or copilot bridge.`)
  }

  if (bridge === 'copilot') {
    const token = resolveGitHubToken()
    if (!token) throw new Error('SPAWN_BRIDGE=copilot requires GITHUB_TOKEN or gh CLI auth')
    const model = process.env.COPILOT_MODEL ?? 'gpt-4o'
    const content = buildOpenAIVisionContent(textPrompt, images)
    return callOpenAICompatVision(content, 'https://models.inference.ai.azure.com', token, model)
  }

  if (bridge === 'api') {
    const apiKey = process.env.LLM_API_KEY ?? process.env.ANTHROPIC_API_KEY
    const baseUrl = process.env.LLM_BASE_URL ?? 'https://api.anthropic.com'
    const model = process.env.LLM_MODEL ?? 'claude-sonnet-4-6'
    if (!apiKey) throw new Error('SPAWN_BRIDGE=api requires LLM_API_KEY or ANTHROPIC_API_KEY')
    if (baseUrl.includes('anthropic.com')) {
      const content = buildAnthropicVisionContent(textPrompt, images)
      return callAnthropicAPIVision(content, apiKey, model)
    }
    const content = buildOpenAIVisionContent(textPrompt, images)
    return callOpenAICompatVision(content, baseUrl, apiKey, model)
  }

  throw new Error(`Unknown bridge: ${bridge}`)
}

// I/O: send a single prompt to the selected bridge, return the response string
export async function callBridge(prompt, opts = {}) {
  const bridge = resolveBridge(opts)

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
    return `# Stub Output\n\nSpawn bridge stubbed.\nSet SPAWN_BRIDGE=claude, codex, copilot, or api to enable real LLM output.\n`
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

  if (bridge === 'copilot') {
    const token = resolveGitHubToken()
    if (!token) throw new Error('SPAWN_BRIDGE=copilot requires GITHUB_TOKEN or gh CLI auth')
    const model = opts.model ?? process.env.COPILOT_MODEL ?? 'gpt-4o'
    return callOpenAICompat(prompt, 'https://models.inference.ai.azure.com', token, model)
  }

  if (bridge === 'api') {
    const apiKey = process.env.LLM_API_KEY ?? process.env.ANTHROPIC_API_KEY
    const baseUrl = process.env.LLM_BASE_URL ?? 'https://api.anthropic.com'
    const model = opts.model ?? process.env.LLM_MODEL ?? 'claude-sonnet-4-6'
    if (!apiKey) throw new Error('SPAWN_BRIDGE=api requires LLM_API_KEY or ANTHROPIC_API_KEY')
    if (baseUrl.includes('anthropic.com')) {
      return callAnthropicAPI(prompt, apiKey, model)
    }
    return callOpenAICompat(prompt, baseUrl, apiKey, model)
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
    const verdictMatch = stripped.match(/\b(false_alarm|real_failure|unknown)\b/i)
    return {
      verdict: verdictMatch ? verdictMatch[1].toLowerCase() : 'unknown',
      reason: stripped.slice(0, 200),
    }
  }
}

// I/O: run all requests from a spawn manifest, writing verdict.json per entry
export async function runManifest(manifestPath) {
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
      const response = await callBridge(task)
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
if (import.meta.url === `file://${process.argv[1]}`) main()
