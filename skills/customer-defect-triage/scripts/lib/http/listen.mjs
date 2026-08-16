import { hostname, networkInterfaces } from 'node:os'
import { DEFAULT_BIND } from './constants.mjs'

export const reachableHostAddresses = () => Object.values(networkInterfaces()).flat()
  .filter((entry) => entry && !entry.internal && (entry.family === 'IPv4' || entry.family === 4))
  .map((entry) => entry.address)

export const formatListenAnnouncement = ({ host, port }) => {
  const bind = `${host}:${port}`
  const reachable = `http://${hostname()}:${port}`
  return `Listening on ${bind} (reachable at ${reachable})`
}

export const listenServer = (server, { host = DEFAULT_BIND.host, port = DEFAULT_BIND.port } = {}) =>
  new Promise((resolve, reject) => {
    const onError = (error) => reject(error)
    server.once('error', onError)
    server.listen(port, host, () => {
      server.off('error', onError)
      resolve(server.address())
    })
  })

export const closeServer = (server) => new Promise((resolve) => {
  if (!server) return resolve()
  server.close(() => resolve())
})
