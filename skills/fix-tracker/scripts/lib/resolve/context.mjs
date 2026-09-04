import { createLimiter } from '../execution/concurrency.mjs'

function memoizedAdapter(adapter, memoize) {
  if (!adapter) return adapter
  return Object.fromEntries(Object.entries(adapter).map(([name, value]) => [name,
    typeof value === 'function' ? memoize(value) : value,
  ]))
}

export function createResolverEvidenceContext({ deps, manifests, concurrency = 4 }) {
  const limiter = createLimiter(concurrency)
  const functions = new WeakMap()
  const memoize = (fn) => {
    if (functions.has(fn)) return functions.get(fn)
    const cache = new Map()
    const wrapped = (...args) => {
      const key = JSON.stringify(args)
      if (!cache.has(key)) cache.set(key, limiter.run(() => fn(...args)))
      return cache.get(key)
    }
    functions.set(fn, wrapped)
    return wrapped
  }
  const baseDeps = {
    ...deps,
    github: memoizedAdapter(deps.github, memoize),
    jenkins: memoizedAdapter(deps.jenkins, memoize),
    artifacts: memoizedAdapter(deps.artifacts, memoize),
  }
  const withManifests = (nextManifests) => ({
    concurrency,
    limiter,
    deps: {
      ...baseDeps,
      manifests: memoizedAdapter(nextManifests, memoize),
    },
    withManifests,
  })
  return withManifests(manifests ?? deps.manifests)
}
