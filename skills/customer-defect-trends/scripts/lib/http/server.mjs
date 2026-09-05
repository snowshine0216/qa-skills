import { createServer } from 'node:http'
import { DEFAULT_BIND } from './constants.mjs'
import { handleRequest } from './router.mjs'
import { writeError } from './security.mjs'

export { DEFAULT_BIND }

export function createTrendsServer(options = {}) {
  return createServer((request, response) => {
    handleRequest(request, response, options).catch(() => {
      if (!response.headersSent) writeError(response, 500, 'internal_error')
    })
  })
}
