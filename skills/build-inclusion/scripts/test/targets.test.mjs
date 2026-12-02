import { describe, it, expect } from 'vitest'
import { containerTarget, envTarget, noImageTarget, failedTarget } from '../lib/targets.mjs'

function fakeDevops(tagsByVersion, latest = '11.6.1200.0093', { official = null, failing = [] } = {}) {
  const asked = []
  return {
    asked,
    dockerTagsUrl: (v) => `tags?${v}`,
    latest: async (branch) => {
      asked.push(`latest:${branch}`)
      return { latest_container_version: latest, ...(official ? { latest_official_build_number: official } : {}) }
    },
    dockerTags: async (v) => {
      asked.push(v)
      if (failing.includes(v)) throw new Error(`devops-api tags?${v} returned HTTP 500`)
      return tagsByVersion[v] ?? { images: [] }
    },
  }
}

const iserver = (tag, commit) => ({ name: 'iserver', tag, components: { BIN: { git_repo: 'mstr-kiai/server', commit_hash: commit } } })

describe('containerTarget', () => {
  it('reads entries and tags straight from that container version', async () => {
    const devops = fakeDevops({ '11.6.1200.0093': { images: [iserver('t93', 'c93')] } })
    const target = containerTarget('11.6.1200.0093', devops)
    expect(target.label).toBe('container 11.6.1200.0093')
    expect(await target.tagFor('iserver')).toBe('t93')
    expect(await target.entryFor('iserver')).toEqual({ entry: iserver('t93', 'c93'), containerVersion: '11.6.1200.0093', source: 'tags?11.6.1200.0093' })
    expect(await target.entryFor('biweb')).toBeNull()
  })
  it('reports the branch its images were built from', async () => {
    const devops = fakeDevops({ '11.6.1200.0093': { images: [iserver('m2612-.-11.6.1200.00680', 'c93')] } })
    expect(await containerTarget('11.6.1200.0093', devops).branch()).toBe('m2612')
  })
})

describe('envTarget', () => {
  it('reports the branch of the deployed image tags', async () => {
    const target = envTarget({ label: 'env TEC', images: { iserver: 'm2612-.-11.6.1200.00680' } }, { devops: fakeDevops({}) })
    expect(await target.branch()).toBe('m2612')
  })
  it('walks container versions down from the latest for the tag branch until name+tag match', async () => {
    const devops = fakeDevops({ '11.6.1200.0091': { images: [iserver('m2021-.-11.6.1200.00470', 'c91')] } })
    const target = envTarget({ label: 'env TEC', images: { iserver: 'm2021-.-11.6.1200.00470' } }, { devops, branch: 'm2026' })
    expect(await target.tagFor('iserver')).toBe('m2021-.-11.6.1200.00470')
    const hit = await target.entryFor('iserver')
    expect(hit.containerVersion).toBe('11.6.1200.0091')
    expect(devops.asked).toEqual(['latest:m2021', '11.6.1200.0093', '11.6.1200.0092', '11.6.1200.0091'])
  })
  it('finds an 11.6.1200 env after the branch rolled over to 11.7.0100 (issue #1242)', async () => {
    const tag = 'm2021-.-11.6.1200.00680'
    const devops = fakeDevops({ '11.6.1200.0146': { images: [iserver(tag, '40494bf7')] } }, '11.7.0100.0001', { official: '11.6.1200.0146', failing: ['11.7.0100.0000'] })
    const hit = await envTarget({ label: 'env TEC', images: { iserver: tag } }, { devops }).entryFor('iserver')
    expect(hit.containerVersion).toBe('11.6.1200.0146')
    expect(devops.asked).toEqual(['latest:m2021', '11.6.1200.0146'])
  })
  it('skips an unreadable version instead of aborting the walk', async () => {
    const devops = fakeDevops({ '11.6.1200.0146': { images: [iserver('t', 'c')] } }, '11.7.0100.0001', { official: '11.6.1200.0146', failing: ['11.7.0100.0000'] })
    const hit = await envTarget({ label: 'env TEC', images: { iserver: 't' } }, { devops }).entryFor('iserver')
    expect(hit.containerVersion).toBe('11.6.1200.0146')
    expect(hit.skipped).toEqual(['11.7.0100.0000: devops-api tags?11.7.0100.0000 returned HTTP 500'])
    expect(devops.asked).toEqual(['latest:m2021', '11.7.0100.0001', '11.7.0100.0000', '11.6.1200.0146'])
  })
  it('gives up after 5 unreadable versions in a row and says so', async () => {
    const failing = ['11.6.1200.0093', '11.6.1200.0092', '11.6.1200.0091', '11.6.1200.0090', '11.6.1200.0089']
    const devops = fakeDevops({}, '11.6.1200.0093', { failing })
    const target = envTarget({ label: 'env TEC', images: { iserver: 'm2021-.-11.6.1200.00470' } }, { devops })
    await expect(target.entryFor('iserver')).rejects.toThrow(/5 container versions in a row were unreadable \(last: 11\.6\.1200\.0089: devops-api .*HTTP 500\)/)
    expect(devops.asked).toHaveLength(6)
  })
  it('names every walked range and the skipped versions when nothing matches', async () => {
    const devops = fakeDevops({}, '11.7.0100.0001', { official: '11.6.1200.0001', failing: ['11.7.0100.0000'] })
    const target = envTarget({ label: 'env TEC', images: { iserver: 'x' } }, { devops })
    await expect(target.entryFor('iserver')).rejects.toThrow(
      'iserver:x not found in container versions 11.7.0100.0001 down to 11.7.0100.0000, 11.6.1200.0001 down to 11.6.1200.0000; '
      + 'unreadable: 11.7.0100.0000: devops-api tags?11.7.0100.0000 returned HTTP 500',
    )
  })
  it('starts at walkStart when the slot names its build', async () => {
    const devops = fakeDevops({ '11.6.1200.0090': { images: [iserver('t', 'c')] } })
    const target = envTarget({ label: 'env E', images: { iserver: 't' }, walkStart: '11.6.1200.0090' }, { devops, branch: 'm2021' })
    await target.entryFor('iserver')
    expect(devops.asked).toEqual(['11.6.1200.0090'])
  })
  it('throws a clear error for an unparseable build number', async () => {
    const devops = fakeDevops({})
    const target = envTarget({ label: 'env E', images: { iserver: 't' }, walkStart: 'build-77' }, { devops, branch: 'm2021' })
    await expect(target.entryFor('iserver')).rejects.toThrow("cannot parse build number 'build-77'")
    expect(devops.asked).toEqual([])
  })
  it('null for an image the env does not run; throws when the walk finds nothing', async () => {
    const devops = fakeDevops({}, '11.6.1200.0001')
    const target = envTarget({ label: 'env E', images: { iserver: 'm2021-.-x' } }, { devops, branch: 'm2021' })
    expect(await target.entryFor('biweb')).toBeNull()
    await expect(target.entryFor('iserver')).rejects.toThrow(/iserver:m2021-.-x not found in container versions 11.6.1200.0001 down to 11.6.1200.0000/)
  })
})

describe('envTarget nearest container below', () => {
  const wd = (tag, commit) => ({ name: 'web-dossier', tag, components: { WD: { git_repo: 'mstr-kiai/web-dossier', commit_hash: commit } } })
  it('uses the newest same-branch build below the deployed tag when no container lists the exact tag', async () => {
    const devops = fakeDevops({
      '11.7.0100.0025': { images: [wd('m2021-.-11.7.0100.00307', 'c307')] },
      '11.7.0100.0024': { images: [wd('m2021-.-11.7.0100.00286', 'c286')] },
      '11.7.0100.0023': { images: [wd('m2021-.-11.7.0100.00270', 'c270')] },
    }, '11.7.0100.0025', { failing: ['11.7.0100.0000'] })
    const hit = await envTarget({ label: 'env TEC', images: { 'web-dossier': 'm2021-.-11.7.0100.00306' } }, { devops }).entryFor('web-dossier')
    expect(hit.containerVersion).toBe('11.7.0100.0024')
    expect(hit.entry.tag).toBe('m2021-.-11.7.0100.00286')
    expect(hit.nearestBelow).toEqual({ deployedTag: 'm2021-.-11.7.0100.00306', usedTag: 'm2021-.-11.7.0100.00286' })
  })
  it('never uses a build from another branch or above the deployed one', async () => {
    const devops = fakeDevops({
      '11.7.0100.0025': { images: [wd('m2021-.-11.7.0100.00307', 'c307')] },
      '11.7.0100.0024': { images: [wd('m2612-.-11.7.0100.00290', 'x')] },
    }, '11.7.0100.0025')
    const target = envTarget({ label: 'env TEC', images: { 'web-dossier': 'm2021-.-11.7.0100.00306' } }, { devops })
    await expect(target.entryFor('web-dossier')).rejects.toThrow(/not found in container versions/)
  })
  it('prefers the exact tag over a nearest build', async () => {
    const devops = fakeDevops({
      '11.7.0100.0025': { images: [wd('m2021-.-11.7.0100.00300', 'c300')] },
      '11.7.0100.0024': { images: [wd('m2021-.-11.7.0100.00306', 'c306')] },
    }, '11.7.0100.0025')
    const hit = await envTarget({ label: 'env TEC', images: { 'web-dossier': 'm2021-.-11.7.0100.00306' } }, { devops }).entryFor('web-dossier')
    expect(hit.entry.tag).toBe('m2021-.-11.7.0100.00306')
    expect(hit.nearestBelow).toBeUndefined()
  })
})

describe('noImageTarget / failedTarget', () => {
  it('noImageTarget has no images', async () => {
    const target = noImageTarget({ ios: { path: '/a.app' } })
    expect(await target.entryFor('iserver')).toBeNull()
    expect(await target.branch()).toBeNull()
    expect(target.ios).toEqual({ path: '/a.app' })
  })
  it('failedTarget rethrows its read error for every image', async () => {
    const target = failedTarget('env TEC', 'k3s image read failed (exit 255): denied')
    await expect(target.entryFor('iserver')).rejects.toThrow(/denied/)
    await expect(target.tagFor('iserver')).rejects.toThrow(/denied/)
    expect(await target.branch()).toBeNull()
  })
})
