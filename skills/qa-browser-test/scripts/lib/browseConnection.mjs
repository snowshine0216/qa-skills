// Pure + I/O: browse daemon connection management for HTTP-based subagent execution.
//
// Pure functions build API references for subagent prompts.
// I/O functions manage daemon lifecycle and connection files.

import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { join } from 'node:path'

// Pure: build the browse HTTP API reference for subagent prompts.
export function buildBrowseApiReference(connectionInfo) {
  const { baseUrl, token } = connectionInfo
  return `## Browser Access (HTTP API)

Connect to the browse server at: ${baseUrl}
Authorization: Bearer ${token}

Available endpoints:
- POST /command — execute one browser command
  Body: {"command":"goto","args":["https://example.com"]}
  Response: {"ok":true,"result":"..."}
- POST /batch — execute multiple commands sequentially
  Body: {"commands":[{"command":"goto","args":["url"]},{"command":"snapshot","args":[]}]}
  Response: {"ok":true,"results":[...]}
- GET /health — check if daemon is alive

Common commands: goto, click, fill, select, snapshot, screenshot, text, wait, js, press, upload, tabs, cookies
Selectors: CSS selectors or @ref labels from snapshot output`
}

// I/O: write connection info to context/browse_connection.json
export async function writeConnectionFile(runDir, connectionInfo) {
  const contextDir = join(runDir, 'context')
  await mkdir(contextDir, { recursive: true })
  await writeFile(
    join(contextDir, 'browse_connection.json'),
    JSON.stringify(connectionInfo, null, 2),
    'utf8',
  )
}

// I/O: read connection info from context/browse_connection.json, returns null if absent.
export async function readConnectionFile(runDir) {
  try {
    const raw = await readFile(join(runDir, 'context', 'browse_connection.json'), 'utf8')
    return JSON.parse(raw)
  } catch {
    return null
  }
}

// I/O: start browse daemon and return connection info.
// Reads ~/.gstack/browse.json for port + token after daemon starts.
// Throws if daemon doesn't start within timeoutMs.
export async function ensureBrowseDaemon(browseBinary, timeoutMs = 10000) {
  const { readFile: rf } = await import('node:fs/promises')
  const { homedir } = await import('node:os')

  const stateFile = process.env.GSTACK_BROWSE_STATE_FILE || join(homedir(), '.gstack', 'browse.json')
  const explicitBinaryProvided = typeof process.env.GSTACK_BROWSE_BINARY === 'string' && process.env.GSTACK_BROWSE_BINARY.length > 0
  const reuseExisting =
    process.env.GSTACK_BROWSE_REUSE_EXISTING === '1' ||
    process.env.GSTACK_BROWSE_REUSE_EXISTING === 'true' ||
    !explicitBinaryProvided

  // Check if daemon is already running (skip when an explicit binary override requests isolation)
  if (reuseExisting) {
    try {
      const existing = JSON.parse(await rf(stateFile, 'utf8'))
      if (existing.port && existing.token) {
        // Verify it's alive
        const resp = await fetch(`http://127.0.0.1:${existing.port}/health`, {
          headers: { Authorization: `Bearer ${existing.token}` },
          signal: AbortSignal.timeout(3000),
        })
        if (resp.ok) {
          return { port: existing.port, token: existing.token, pid: existing.pid, baseUrl: `http://127.0.0.1:${existing.port}` }
        }
      }
    } catch { /* daemon not running, start it */ }
  }

  // Start daemon by running a simple command (array form avoids shell injection)
  let binaryFound = true
  try {
    const { spawnSync } = await import('node:child_process')
    const result = spawnSync(browseBinary, ['goto', 'about:blank'], { timeout: timeoutMs, stdio: 'pipe' })
    // spawnSync returns result.error with code ENOENT when binary is not found (no throw)
    if (result.error?.code === 'ENOENT') {
      binaryFound = false
    }
  } catch (err) {
    if (err.code === 'ENOENT') {
      binaryFound = false
    }
    /* other errors: command may fail but daemon may still have started */
  }

  if (!binaryFound) {
    throw new Error(`BROWSE_DAEMON_UNAVAILABLE: Browse binary not found: ${browseBinary}`)
  }

  // Wait for state file
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    try {
      const state = JSON.parse(await rf(stateFile, 'utf8'))
      if (state.port && state.token) {
        return { port: state.port, token: state.token, pid: state.pid, baseUrl: `http://127.0.0.1:${state.port}` }
      }
    } catch { /* not ready yet */ }
    await new Promise((r) => setTimeout(r, 500))
  }

  throw new Error('BROWSE_DAEMON_UNAVAILABLE: Browse daemon failed to start within timeout')
}

// I/O: mint a scoped token for a subagent.
export async function mintScopedToken(baseUrl, rootToken, clientId) {
  const resp = await fetch(`${baseUrl}/token`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${rootToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ clientId, scopes: ['read', 'write'] }),
  })
  if (!resp.ok) throw new Error(`Token minting failed: ${resp.status}`)
  const data = await resp.json()
  return data.token
}

// I/O: check daemon health, restart if dead, re-mint tokens, update connection file.
export async function reconnectIfDead(runDir, browseBinary) {
  const existing = await readConnectionFile(runDir)
  if (existing) {
    try {
      const resp = await fetch(`${existing.baseUrl}/health`, {
        headers: { Authorization: `Bearer ${existing.token}` },
        signal: AbortSignal.timeout(3000),
      })
      if (resp.ok) return existing
    } catch { /* daemon is dead, restart */ }
  }

  // Restart daemon
  const info = await ensureBrowseDaemon(browseBinary)
  const scopedToken = await mintScopedToken(info.baseUrl, info.token, 'qa-browser-test')
  const connectionInfo = { port: info.port, token: scopedToken, baseUrl: info.baseUrl }
  await writeConnectionFile(runDir, connectionInfo)
  return connectionInfo
}
