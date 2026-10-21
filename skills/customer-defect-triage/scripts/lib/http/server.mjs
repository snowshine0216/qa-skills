import { validSnapshot } from '../snapshot/schema.mjs'
import { createServer } from 'node:http'
import { DEFAULT_BIND } from './constants.mjs'
import { handleRequest } from './router.mjs'

export { DEFAULT_BIND }

export const createTriageServer = (options = {}) => {
  const retained = new Map()
  const snapshotStore = options.snapshotStore ?? {
    read: async (id) => retained.get(id) ?? null,
    write: async (snapshot) => {
      if (!validSnapshot(snapshot)) throw new Error('invalid_snapshot')
      retained.set(snapshot.id, structuredClone(snapshot))
    },
  }
  return createServer((request, response) => {
    handleRequest(request, response, { ...options, snapshotStore }).catch(() => {
      if (!response.headersSent) {
        response.writeHead(500, { 'content-type': 'application/json' })
        response.end('{"error":"internal_error"}\n')
      }
    })
  })

}
