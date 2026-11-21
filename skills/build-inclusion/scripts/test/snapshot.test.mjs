import { describe, it, expect } from 'vitest'
import { snapshotVersion, installTag, evaluateSnapshot } from '../lib/snapshot.mjs'
import { compareVersions } from '../lib/containerWalk.mjs'
import { routeFor } from '../lib/routes.mjs'

describe('compareVersions', () => {
  it('compares segment by segment as numbers', () => {
    expect(compareVersions('11.6.1200.0146', '11.7.0100.0001')).toBeLessThan(0)
    expect(compareVersions('11.6.1200.0146', '11.6.1200.0142')).toBeGreaterThan(0)
    expect(compareVersions('11.6.1200.0146', '11.6.1200.0146')).toBe(0)
  })
})

describe('snapshotVersion', () => {
  const refs = [
    'refs/tags/11.6.1200.0142_installation_start',
    'refs/tags/11.6.1200.0146_installation_start',
    'refs/tags/11.6.1200.0146_container_start',
    'refs/tags/11.6.1200.0150_installation_start',
  ]
  it('picks the newest installation snapshot at or below the container', () => {
    expect(snapshotVersion(refs, '11.6.1200.0146')).toBe('11.6.1200.0146')
    expect(snapshotVersion(refs, '11.6.1200.0145')).toBe('11.6.1200.0142')
  })
  it('crosses to the older line for a container-only build on a new line', () => {
    expect(snapshotVersion(refs.slice(0, 2), '11.7.0100.0001')).toBe('11.6.1200.0146')
  })
  it('null when no snapshot is old enough', () => {
    expect(snapshotVersion(refs, '11.6.1200.0100')).toBeNull()
  })
  it('names the tag', () => {
    expect(installTag('11.6.1200.0146')).toBe('11.6.1200.0146_installation_start')
  })
})

const ISERVER = 'm2021-.-11.6.1200.00680'
const iserver = (tag) => ({ name: 'iserver', tag, components: {} })

function deps({ tagsByVersion = {}, refs = [], status = 'ahead' } = {}) {
  const calls = []
  return {
    calls,
    devops: {
      dockerTagsUrl: (v) => `tags?${v}`,
      dockerTags: async (v) => {
        calls.push(`tags ${v}`)
        if (!tagsByVersion[v]) throw new Error(`devops-api tags?${v} returned HTTP 500`)
        return tagsByVersion[v]
      },
    },
    github: {
      tagRefs: (repo, prefix) => { calls.push(`refs ${repo} ${prefix}`); return refs },
      compare: (repo, base, head) => { calls.push(`compare ${repo} ${base}...${head}`); return { status, aheadBy: 5, behindBy: 0 } },
    },
  }
}

const target = (containerVersion, tag = ISERVER) => ({
  label: 'env TEC',
  entryFor: async (name) => (name === 'iserver' ? { entry: iserver(tag), containerVersion, source: `tags?${containerVersion}` } : null),
})

const input = (t, d) => ({
  pr: { repoFull: 'mstr-kiai/binsource', number: 1402 },
  route: routeFor('mstr-kiai/binsource'),
  merge: { merged: true, mergeSha: '59f4d34', baseRef: 'm2021' },
  target: t,
  deps: d,
})

describe('evaluateSnapshot', () => {
  it('compares the merge with the binsource snapshot the iserver image was built from', async () => {
    const d = deps({
      tagsByVersion: { '11.6.1200.0145': { images: [iserver('m2021-.-11.6.1200.00675')] } },
      refs: ['refs/tags/11.6.1200.0142_installation_start', 'refs/tags/11.6.1200.0146_installation_start'],
    })
    const result = await evaluateSnapshot(input(target('11.6.1200.0146'), d))
    expect(d.calls).toEqual([
      'tags 11.6.1200.0145',
      'refs mstr-kiai/binsource 11.6.1200.',
      'compare mstr-kiai/binsource 59f4d34...11.6.1200.0146_installation_start',
    ])
    expect(result).toMatchObject({
      method: 'sha',
      verdict: 'included',
      evidence: {
        image: 'iserver', tag: ISERVER, containerVersion: '11.6.1200.0146', imageBuiltAt: '11.6.1200.0146',
        snapshot: '11.6.1200.0146_installation_start', deployed: '11.6.1200.0146_installation_start', compareStatus: 'ahead',
      },
    })
  })
  it('uses the oldest container that ran the same iserver image', async () => {
    const same = { images: [iserver(ISERVER)] }
    const d = deps({
      tagsByVersion: { '11.6.1200.0144': same, '11.6.1200.0143': same, '11.6.1200.0142': { images: [iserver('older')] } },
      refs: ['refs/tags/11.6.1200.0142_installation_start', 'refs/tags/11.6.1200.0144_installation_start'],
    })
    const result = await evaluateSnapshot(input(target('11.6.1200.0145'), { ...d, devops: { ...d.devops, dockerTags: async (v) => (v === '11.6.1200.0145' ? same : d.devops.dockerTags(v)) } }))
    expect(result.evidence).toMatchObject({ imageBuiltAt: '11.6.1200.0143', snapshot: '11.6.1200.0142_installation_start' })
  })
  it('unknown when the walk back cannot see where the image first ran (unreadable version)', async () => {
    const d = deps({ refs: ['refs/tags/11.6.1200.0142_installation_start', 'refs/tags/11.6.1200.0144_installation_start'] })
    const result = await evaluateSnapshot(input(target('11.6.1200.0145'), d))
    expect(result).toMatchObject({
      verdict: 'unknown',
      reason: 'cannot tell which container first ran iserver m2021-.-11.6.1200.00680: 11.6.1200.0144 is unreadable (devops-api tags?11.6.1200.0144 returned HTTP 500)',
    })
    expect(d.calls.some((c) => c.startsWith('compare'))).toBe(false)
  })
  it('unknown when the image ran in every container the walk can read', async () => {
    const same = { images: [iserver(ISERVER)] }
    const d = deps({ tagsByVersion: { '11.6.1200.0001': same, '11.6.1200.0000': same } })
    const result = await evaluateSnapshot(input(target('11.6.1200.0002'), d))
    expect(result.reason).toBe('cannot tell which container first ran iserver m2021-.-11.6.1200.00680: no container before 11.6.1200.0000 on its line')
  })
  it('unknown when the image was built on an older line than the container that first ran it', async () => {
    const d = deps({ tagsByVersion: { '11.7.0100.0000': { images: [iserver('m2021-.-11.6.1200.00680')] } }, refs: ['refs/tags/11.6.1200.0146_installation_start'] })
    const newer = { images: [iserver('m2021-.-11.6.1200.00684')] }
    const t = { label: 'container 11.7.0100.0001', entryFor: async () => ({ entry: newer.images[0], containerVersion: '11.7.0100.0001', source: 's' }) }
    const result = await evaluateSnapshot(input(t, d))
    expect(result).toMatchObject({
      verdict: 'unknown',
      reason: 'iserver m2021-.-11.6.1200.00684 was built on line 11.6.1200 but first ran in container 11.7.0100.0001; '
        + 'that line may have newer installation snapshots than the image',
    })
  })
  it('unknown when no snapshot is at or below the image build', async () => {
    const d = deps({ tagsByVersion: { '11.6.1200.0145': { images: [iserver('older')] } }, refs: ['refs/tags/11.6.1200.0150_installation_start'] })
    const result = await evaluateSnapshot(input(target('11.6.1200.0146'), d))
    expect(result).toMatchObject({
      verdict: 'unknown',
      reason: 'no mstr-kiai/binsource installation snapshot (<version>_installation_start) at or below container 11.6.1200.0146',
    })
  })
  it('unknown when the target runs no iserver', async () => {
    const result = await evaluateSnapshot(input({ label: 'env TEC', entryFor: async () => null }, deps()))
    expect(result).toMatchObject({ verdict: 'unknown', reason: 'env TEC has no iserver image' })
  })
})
