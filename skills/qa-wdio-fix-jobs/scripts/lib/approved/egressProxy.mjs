// The egress proxy of the sandboxed local run (ADR 0055, owner option A). SBPL network rules accept only `*` or
// `localhost` as a host, so the sandbox allows outbound connections to localhost only and this proxy, running outside
// the sandbox in the local-run process, admits exactly the Library host(s) of the case:
//   parseProxyRequest  the first request line: CONNECT host:port, or an absolute-form http://host[:port]/path
//   allowListOf        [{ host, port }] of the base URLs (port 443 for https, 80 for http, or the explicit port)
//   admitted           a host (case-insensitive) and port on the list
//   startEgressProxy   I/O: listens on 127.0.0.1:<ephemeral>; admitted → tunnel / forward; anything else → 403 and
//                      no connection; every decision recorded ({ host, port, allowed })
import { connect, createServer } from 'node:net'

const CONNECT_LINE = /^CONNECT ([^\s:]+):(\d+) HTTP\/1\.[01]$/
const ABSOLUTE_LINE = /^([A-Z]+) (http:\/\/[^\s]+) HTTP\/1\.[01]$/

/** @returns {{ method, host, port, path } | null} */
export const parseProxyRequest = (head) => {
  const line = String(head).split('\r\n')[0]
  const tunnel = CONNECT_LINE.exec(line)
  if (tunnel) return { method: 'CONNECT', host: tunnel[1], port: Number(tunnel[2]), path: null }
  const absolute = ABSOLUTE_LINE.exec(line)
  if (!absolute) return null
  const url = new URL(absolute[2])
  return { method: absolute[1], host: url.hostname, port: Number(url.port || 80), path: `${url.pathname}${url.search}` }
}

export const allowListOf = (baseUrls) => baseUrls.map((u) => new URL(u))
  .map((url) => ({ host: url.hostname.toLowerCase(), port: Number(url.port || (url.protocol === 'https:' ? 443 : 80)) }))

export const admitted = (allow, host, port) => allow.some((a) => a.host === String(host).toLowerCase() && a.port === port)

const refuse = (socket) => socket.end('HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\nConnection: close\r\n\r\n')

const relay = (client, request, head, rest) => {
  const upstream = connect(request.port, request.host, () => {
    if (request.method === 'CONNECT') client.write('HTTP/1.1 200 Connection Established\r\n\r\n')
    else upstream.write(head.replace(/^([A-Z]+) http:\/\/[^\s/]+/, '$1 ') + '\r\n\r\n')
    if (rest.length > 0) upstream.write(rest)
    client.pipe(upstream).pipe(client)
  })
  upstream.on('error', () => client.destroy())
  client.on('error', () => upstream.destroy())
  client.on('close', () => upstream.destroy())
}

/** @returns {Promise<{ port, close: () => Promise<void>, decisions: () => object[] }>} */
export const startEgressProxy = ({ allow }) => new Promise((resolve) => {
  const decisions = []
  const sockets = new Set()
  const server = createServer((client) => {
    sockets.add(client)
    client.on('close', () => sockets.delete(client))
    let buffer = Buffer.alloc(0)
    const onData = (chunk) => {
      buffer = Buffer.concat([buffer, chunk])
      const end = buffer.indexOf('\r\n\r\n')
      if (end < 0) return
      client.off('data', onData)
      const head = buffer.subarray(0, end).toString('latin1')
      const request = parseProxyRequest(head)
      const allowed = request !== null && admitted(allow, request.host, request.port)
      if (request) decisions.push({ host: request.host, port: request.port, allowed })
      if (allowed) relay(client, request, head, buffer.subarray(end + 4))
      else refuse(client)
    }
    client.on('data', onData)
    client.on('error', () => client.destroy())
  })
  server.listen(0, '127.0.0.1', () => resolve({
    port: server.address().port,
    close: () => new Promise((r) => { server.close(() => r()); for (const s of sockets) s.destroy() }),
    decisions: () => decisions.map((d) => ({ ...d })),
  }))
})
