import http from 'node:http'
import https from 'node:https'
import net from 'node:net'

export function createNetworkGuard() {
  const attempted = []
  const deny = (kind) => (target) => {
    const value = target instanceof URL
      ? target.href
      : (kind === 'fetch' ? new URL(String(target)).href : String(target))
    attempted.push(`${kind}:${value}`)
    throw new Error(`offline network denied: ${kind}:${value}`)
  }
  const run = async (operation) => {
    const originals = { fetch: globalThis.fetch, http: http.request, https: https.request, net: net.connect }
    globalThis.fetch = deny('fetch')
    http.request = deny('http')
    https.request = deny('https')
    net.connect = deny('net')
    try {
      return await operation()
    } finally {
      globalThis.fetch = originals.fetch
      http.request = originals.http
      https.request = originals.https
      net.connect = originals.net
    }
  }
  return { run, attempts: () => [...attempted] }
}
