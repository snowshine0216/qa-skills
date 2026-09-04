import { describe, expect, it } from 'vitest'
import { createResolverEvidenceContext } from '../../lib/resolve/context.mjs'

describe('createResolverEvidenceContext', () => {
  it('memoizes identical evidence calls across resolves and bounds in-flight work', async () => {
    let calls = 0
    let active = 0
    let peak = 0
    const context = createResolverEvidenceContext({
      deps: { github: { commitContains: async () => {
        calls += 1
        active += 1
        peak = Math.max(peak, active)
        await new Promise((resolve) => setTimeout(resolve, 5))
        active -= 1
        return true
      } } },
      concurrency: 1,
    })

    const evidence = context.deps.github.commitContains
    await Promise.all([evidence('repo', 'a', 'b'), evidence('repo', 'a', 'b'), evidence('repo', 'a', 'c')])

    expect(calls).toBe(2)
    expect(peak).toBe(1)
  })

  it('reuses manifest memoization when a route binds its manifest adapter', async () => {
    let reads = 0
    const manifests = { webDossier: async () => { reads += 1; return {} } }
    const context = createResolverEvidenceContext({ deps: { github: {} }, concurrency: 2 })
    const bound = context.withManifests(manifests)
    await Promise.all([bound.deps.manifests.webDossier('war-1'), bound.deps.manifests.webDossier('war-1')])
    expect(reads).toBe(1)
  })
})
