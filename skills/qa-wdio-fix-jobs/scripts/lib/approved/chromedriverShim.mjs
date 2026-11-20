#!/usr/bin/env node
// The chromedriver of the sandboxed local run (ADR 0055, owner option A). Chrome's own seatbelt cannot initialise
// inside sandbox-exec ("sandbox initialization failed: Operation not permitted"), so Chrome must run with --no-sandbox
// (the outer sandbox replaces it), and it must reach the network only through the egress proxy. The WDIO config sets
// the Chrome arguments and a fix may not change it, so WDIO's chromedriver is this shim: it starts the real chromedriver
// on another local port and forwards every request, adding QA_WDIO_FIX_CHROME_ARGS (JSON array) to the
// goog:chromeOptions.args of each new-session request.
//   withChromeArgs  pure: the session request body with the arguments added (alwaysMatch, firstMatch, desiredCapabilities)
//   main            `chromedriverShim.mjs <real chromedriver> [chromedriver args…]` (the sandbox runs it via a wrapper)
import { spawn } from 'node:child_process'
import { request as httpRequest, createServer } from 'node:http'
import { createServer as createNetServer } from 'node:net'
import { realpathSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const OPTIONS = 'goog:chromeOptions'

const withArgs = (caps, extra) => {
  if (!caps || typeof caps !== 'object') return caps
  const options = caps[OPTIONS] ?? {}
  const args = Array.isArray(options.args) ? options.args : []
  return { ...caps, [OPTIONS]: { ...options, args: [...args.filter((a) => !extra.includes(a)), ...extra] } }
}

/** The new-session body with `extra` Chrome arguments added (a body that is not JSON is returned as is). */
export const withChromeArgs = (body, extra) => {
  let value
  try {
    value = JSON.parse(body)
  } catch {
    return body
  }
  const capabilities = value.capabilities && {
    ...value.capabilities,
    ...(value.capabilities.alwaysMatch ? { alwaysMatch: withArgs(value.capabilities.alwaysMatch, extra) } : {}),
    ...(Array.isArray(value.capabilities.firstMatch) ? { firstMatch: value.capabilities.firstMatch.map((c) => withArgs(c, extra)) } : {}),
  }
  return JSON.stringify({
    ...value, ...(capabilities ? { capabilities } : {}),
    ...(value.desiredCapabilities ? { desiredCapabilities: withArgs(value.desiredCapabilities, extra) } : {}),
  })
}

const freePort = () => new Promise((resolve) => {
  const server = createNetServer().listen(0, '127.0.0.1', () => {
    const { port } = server.address()
    server.close(() => resolve(port))
  })
})

const forward = (innerPort, extra) => (req, res) => {
  const chunks = []
  req.on('data', (c) => chunks.push(c))
  req.on('end', () => {
    const raw = Buffer.concat(chunks).toString('utf8')
    const body = req.method === 'POST' && /\/session\/?$/.test(req.url) ? withChromeArgs(raw, extra) : raw
    const headers = { ...req.headers, host: `127.0.0.1:${innerPort}`, 'content-length': Buffer.byteLength(body) }
    const upstream = httpRequest({ host: '127.0.0.1', port: innerPort, method: req.method, path: req.url, headers }, (r) => {
      res.writeHead(r.statusCode, r.headers)
      r.pipe(res)
    })
    upstream.on('error', () => { res.writeHead(502); res.end() })
    upstream.end(body)
  })
}

const main = async ([real, ...args]) => {
  const port = Number((args.find((a) => a.startsWith('--port=')) ?? '--port=9515').split('=')[1])
  const innerPort = await freePort()
  const extra = JSON.parse(process.env.QA_WDIO_FIX_CHROME_ARGS ?? '[]')
  const child = spawn(real, [...args.filter((a) => !a.startsWith('--port=')), `--port=${innerPort}`], { stdio: 'inherit' })
  createServer(forward(innerPort, extra)).listen(port, '127.0.0.1')
  const stop = () => child.kill('SIGTERM')
  process.on('SIGTERM', stop)
  process.on('SIGINT', stop)
  child.on('exit', (code) => process.exit(code ?? 0))
}

const invoked = () => {
  try {
    return realpathSync(process.argv[1])
  } catch {
    return process.argv[1]
  }
}

if (process.argv[1] && realpathSync(fileURLToPath(import.meta.url)) === invoked()) await main(process.argv.slice(2))
