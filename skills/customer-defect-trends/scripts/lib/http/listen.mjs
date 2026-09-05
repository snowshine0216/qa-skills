import { hostname } from 'node:os'
import { DEFAULT_BIND } from './constants.mjs'

export function formatListenAnnouncement({ host, port }) {
  const bind = `${host}:${port}`
  const reachable = `http://${hostname()}:${port}`
  return `Listening on ${bind} (reachable at ${reachable})`
}

export function listenServer(server, { host = DEFAULT_BIND.host, port = DEFAULT_BIND.port } = {}) {
  return new Promise((resolve, reject) => {
    const onError = (error) => reject(error)
    server.once('error', onError)
    server.listen(port, host, () => {
      server.off('error', onError)
      resolve(server.address())
    })
  })
}

export function closeServer(server) {
  return new Promise((resolve) => {
    if (!server) return resolve()
    server.close(() => resolve())
  })
}
