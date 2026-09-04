import { validateRouteCatalog } from './validateRouteCatalog.mjs'

export class RouteCatalogError extends Error {
  constructor(errors) {
    super(`Invalid route catalog: ${errors.join(', ')}`)
    this.name = 'RouteCatalogError'
    this.errors = errors
  }
}

export function compileRouteCatalog(topology) {
  const errors = validateRouteCatalog(topology)
  if (errors.length > 0) throw new RouteCatalogError(errors)
  return topology.routes
}

export function routeFor(topology, repository, releaseLine) {
  const route = compileRouteCatalog(topology)[repository]?.[releaseLine]
  return route ? structuredClone(route) : null
}
