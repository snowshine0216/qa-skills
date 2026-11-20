// ADR 0055 / owner option A: SBPL cannot filter by host, so the sandboxed run reaches the network only through this
// local egress proxy, which admits exactly the Library host(s) of the case (CONNECT host:port, or an absolute-form
// http request) and refuses everything else with 403 without connecting.
import { createServer } from 'node:net'
import { connect } from 'node:net'
import { afterEach, describe, expect, it } from 'vitest'
import { admitted, allowListOf, parseProxyRequest, startEgressProxy } from '../../lib/approved/egressProxy.mjs'

const closers = []
afterEach(async () => { for (const close of closers.splice(0)) await close() })

const echoServer = () => new Promise((resolve) => {
  const server = createServer((s) => s.on('data', (d) => s.write(`echo:${d}`)))
  server.listen(0, '127.0.0.1', () => { closers.push(() => new Promise((r) => server.close(r))); resolve(server.address().port) })
})

const exchange = (port, text) => new Promise((resolve) => {
  const socket = connect(port, '127.0.0.1', () => socket.write(text))
  let out = ''
  socket.on('data', (d) => {
    out += d
    if (out.includes('\r\n\r\n') && !out.startsWith('HTTP/1.1 200')) socket.end()
    if (out.startsWith('HTTP/1.1 200') && !out.includes('echo:')) socket.write('ping')
    if (out.includes('echo:ping')) socket.end()
  })
  socket.on('close', () => resolve(out))
})

describe('egress rules (pure)', () => {
  it('parses CONNECT and absolute-form requests', () => {
    expect(parseProxyRequest('CONNECT lib.example.com:443 HTTP/1.1\r\nHost: x\r\n\r\n')).toEqual({ method: 'CONNECT', host: 'lib.example.com', port: 443, path: null })
    expect(parseProxyRequest('GET http://lib.example.com/MicroStrategyLibrary/ HTTP/1.1\r\n\r\n')).toEqual({ method: 'GET', host: 'lib.example.com', port: 80, path: '/MicroStrategyLibrary/' })
    expect(parseProxyRequest('GET / HTTP/1.1\r\n\r\n')).toBeNull()
  })

  it('the allow list is the base URL host on its port (443 for https); nothing else is admitted', () => {
    const allow = allowListOf(['https://mci-1.hypernow.microstrategy.com/MicroStrategyLibrary/', 'http://10.23.33.78:8080/x'])
    expect(allow).toEqual([{ host: 'mci-1.hypernow.microstrategy.com', port: 443 }, { host: '10.23.33.78', port: 8080 }])
    expect(admitted(allow, 'MCI-1.hypernow.microstrategy.com', 443)).toBe(true)
    expect(admitted(allow, 'mci-1.hypernow.microstrategy.com', 80)).toBe(false)
    expect(admitted(allow, 'example.com', 443)).toBe(false)
  })
})

describe('startEgressProxy', () => {
  it('tunnels an admitted CONNECT and refuses another host with 403, recording each decision', async () => {
    const port = await echoServer()
    const proxy = await startEgressProxy({ allow: [{ host: '127.0.0.1', port }] })
    closers.push(proxy.close)
    expect(await exchange(proxy.port, `CONNECT 127.0.0.1:${port} HTTP/1.1\r\n\r\n`)).toMatch(/^HTTP\/1\.1 200[\s\S]*echo:ping/)
    expect(await exchange(proxy.port, 'CONNECT example.com:443 HTTP/1.1\r\n\r\n')).toMatch(/^HTTP\/1\.1 403/)
    expect(await exchange(proxy.port, 'GET http://example.com/ HTTP/1.1\r\nHost: example.com\r\n\r\n')).toMatch(/^HTTP\/1\.1 403/)
    expect(proxy.decisions()).toEqual([
      { host: '127.0.0.1', port, allowed: true }, { host: 'example.com', port: 443, allowed: false }, { host: 'example.com', port: 80, allowed: false },
    ])
  })
})
