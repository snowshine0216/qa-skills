// Who may read the scorecard and who may change state (owner 2026-11-18: LAN read-only). Pure.
// Loopback mode serves only loopback Host headers (DNS-rebinding guard). Public mode serves any Host,
// so everyone on the network can read; a write (refresh, an answer, the Jira label it triggers) is
// allowed only from this machine, through a loopback Host, from the page itself.
const LOOPBACK_PEERS = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1'])

export const isLoopbackPeer = (address) => LOOPBACK_PEERS.has(address)

const loopbackHosts = (port) => new Set([`127.0.0.1:${port}`, `localhost:${port}`, `[::1]:${port}`])
const loopbackOrigins = (port) => new Set([...loopbackHosts(port)].map((h) => `http://${h}`))

export const hostServed = (host, port, isPublic) => isPublic || loopbackHosts(port).has(host ?? '')

// view: { peer, host, origin, marker } read off one request.
export const isLocalViewer = ({ peer, host }, port) => isLoopbackPeer(peer) && loopbackHosts(port).has(host ?? '')

// The UI sends a custom header (a plain cross-site form post cannot), and any Origin present must
// be this server's own loopback address.
export const writeAllowed = (view, port) => isLocalViewer(view, port)
  && view.marker === '1' && (view.origin === undefined || loopbackOrigins(port).has(view.origin))

export const viewOf = (req) => ({
  peer: req.socket?.remoteAddress, host: req.headers.host, origin: req.headers.origin, marker: req.headers['x-scorecard'],
})

// os.networkInterfaces() → the URLs a colleague can open: one per external IPv4 address.
export const lanUrls = (interfaces, port) => Object.values(interfaces ?? {}).flat()
  .filter((i) => i?.family === 'IPv4' && !i.internal).map((i) => `http://${i.address}:${port}/`)

// A state change: READ_ONLY for anyone but this machine through a loopback Host (public mode),
// else the page marker and origin checks (code names the refused route). → null when allowed.
export const writeRefusal = (req, port, code) => {
  const view = viewOf(req)
  if (!isLocalViewer(view, port)) return { status: 403, error: 'READ_ONLY' }
  return writeAllowed(view, port) ? null : { status: 403, error: code }
}
