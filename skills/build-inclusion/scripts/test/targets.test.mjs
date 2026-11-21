import { describe, it, expect } from 'vitest'
import { containerTarget, envTarget, noImageTarget, failedTarget } from '../lib/targets.mjs'

function fakeDevops(tagsByVersion, latest = '11.6.1200.0093') {
  const asked = []
  return {
    asked,
    dockerTagsUrl: (v) => `tags?${v}`,
    latest: async (branch) => { asked.push(`latest:${branch}`); return { latest_container_version: latest } },
    dockerTags: async (v) => { asked.push(v); return tagsByVersion[v] ?? { images: [] } },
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
})

describe('envTarget', () => {
  it('walks container versions down from the latest for the tag branch until name+tag match', async () => {
    const devops = fakeDevops({ '11.6.1200.0091': { images: [iserver('m2021-.-11.6.1200.00470', 'c91')] } })
    const target = envTarget({ label: 'env TEC', images: { iserver: 'm2021-.-11.6.1200.00470' } }, { devops, branch: 'm2026' })
    expect(await target.tagFor('iserver')).toBe('m2021-.-11.6.1200.00470')
    const hit = await target.entryFor('iserver')
    expect(hit.containerVersion).toBe('11.6.1200.0091')
    expect(devops.asked).toEqual(['latest:m2021', '11.6.1200.0093', '11.6.1200.0092', '11.6.1200.0091'])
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

const httpError = (status) => Object.assign(new Error(`devops-api tags returned HTTP ${status}`), { status })

// devops-api on a version rollover: the new line's docker/tags answer HTTP 500.
function rolloverDevops(tagsByVersion, { failing = /^11\.7\.0100\./, status = 500, official = '11.6.1200.0146' } = {}) {
  const asked = []
  return {
    asked,
    dockerTagsUrl: (v) => `tags?${v}`,
    latest: async (branch) => {
      asked.push(`latest:${branch}`)
      return { latest_container_version: '11.7.0100.0001', ...(official ? { latest_official_build_number: official } : {}) }
    },
    dockerTags: async (v) => {
      asked.push(v)
      if (failing.test(v)) throw httpError(status)
      return tagsByVersion[v] ?? { images: [] }
    },
  }
}

describe('envTarget on a version rollover', () => {
  const tag = 'm2021-.-11.6.1200.00878'
  const spec = { label: 'env TEC', images: { iserver: tag } }

  it('skips versions that answer 5xx and continues from the previous line (latest_official_build_number)', async () => {
    const devops = rolloverDevops({ '11.6.1200.0145': { images: [iserver(tag, 'c145')] } })
    const hit = await envTarget(spec, { devops, branch: 'm2021' }).entryFor('iserver')
    expect(hit).toMatchObject({ containerVersion: '11.6.1200.0145', source: 'tags?11.6.1200.0145' })
    expect(hit.skipped).toEqual(['11.7.0100.0001: devops-api tags returned HTTP 500', '11.7.0100.0000: devops-api tags returned HTTP 500'])
    expect(devops.asked).toEqual(['latest:m2021', '11.7.0100.0001', '11.7.0100.0000', '11.6.1200.0146', '11.6.1200.0145'])
  })
  it('a hit with nothing skipped carries no skipped field', async () => {
    const devops = fakeDevops({ '11.6.1200.0093': { images: [iserver('t', 'c')] } })
    const hit = await envTarget({ label: 'env E', images: { iserver: 't' } }, { devops, branch: 'm2021' }).entryFor('iserver')
    expect(hit).not.toHaveProperty('skipped')
  })
  it.each([401, 403])('HTTP %i is an auth failure: it surfaces instead of being skipped', async (status) => {
    const devops = rolloverDevops({}, { status })
    await expect(envTarget(spec, { devops, branch: 'm2021' }).entryFor('iserver')).rejects.toThrow(`HTTP ${status}`)
    expect(devops.asked).toEqual(['latest:m2021', '11.7.0100.0001'])
  })
  it('an error without an HTTP status (config, network) surfaces', async () => {
    const devops = { ...rolloverDevops({}), dockerTags: async () => { throw new Error('fetch failed') } }
    await expect(envTarget(spec, { devops, branch: 'm2021' }).entryFor('iserver')).rejects.toThrow('fetch failed')
  })
  it('names every walked range and the skipped versions when nothing matches', async () => {
    const devops = rolloverDevops({}, { official: '11.6.1200.0001' })
    await expect(envTarget(spec, { devops, branch: 'm2021' }).entryFor('iserver'))
      .rejects.toThrow(`iserver:${tag} not found in container versions 11.7.0100.0001 down to 11.7.0100.0000, `
        + '11.6.1200.0001 down to 11.6.1200.0000 (skipped after HTTP 5xx: 11.7.0100.0001, 11.7.0100.0000)')
  })
})

describe('noImageTarget / failedTarget', () => {
  it('noImageTarget has no images', async () => {
    const target = noImageTarget({ ios: { path: '/a.app' } })
    expect(await target.entryFor('iserver')).toBeNull()
    expect(target.ios).toEqual({ path: '/a.app' })
  })
  it('failedTarget rethrows its read error for every image', async () => {
    const target = failedTarget('env TEC', 'k3s image read failed (exit 255): denied')
    await expect(target.entryFor('iserver')).rejects.toThrow(/denied/)
    await expect(target.tagFor('iserver')).rejects.toThrow(/denied/)
  })
})
