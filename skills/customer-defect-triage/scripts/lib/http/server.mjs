import { createServer } from 'node:http'
import { DEFAULT_BIND } from './constants.mjs'
import { handleRequest } from './router.mjs'

export { DEFAULT_BIND }

export const createTriageServer = (options = {}) =>
  createServer((request, response) => {
    handleRequest(request, response, options).catch(() => {
      if (!response.headersSent) {
        response.writeHead(500, { 'content-type': 'application/json' })
        response.end('{"error":"internal_error"}\n')
      }
    })
  })
