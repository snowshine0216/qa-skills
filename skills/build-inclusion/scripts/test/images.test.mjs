import { describe, it, expect } from 'vitest'
import { lineFromTag,
  parseImageRef,
  imagesFromK3sJson,
  imagesFromMstrEnvironment,
  branchFromTag,
} from '../lib/images.mjs'

const REG = 'jfrog.internal.microstrategy.com/mstr-docker-ci-virtual'

describe('parseImageRef', () => {
  it('splits registry path, name, and tag', () => {
    expect(parseImageRef(`${REG}/iserver:m2021-.-11.6.1200.00477`)).toEqual({
      name: 'iserver',
      tag: 'm2021-.-11.6.1200.00477',
    })
  })
  it('handles a registry with a port', () => {
    expect(parseImageRef('host:5000/a/web-dossier:t1')).toEqual({ name: 'web-dossier', tag: 't1' })
  })
  it('returns null without a tag or for digests', () => {
    expect(parseImageRef(`${REG}/iserver`)).toBeNull()
    expect(parseImageRef(`${REG}/iserver@sha256:abc`)).toBeNull()
  })
})

function workload(kind, name, containers, initContainers = []) {
  return { kind, metadata: { name }, spec: { template: { spec: { containers, initContainers } } } }
}

describe('imagesFromK3sJson', () => {
  it('maps image name to tag from main containers only', () => {
    const json = {
      items: [
        workload('Deployment', 'x-library', [{ image: `${REG}/web-dossier:m2021-.-11.6.1200.00678` }], [
          { image: `${REG}/mstr-utilbox:m2021-.-11.6.1200.00022` },
        ]),
        workload('StatefulSet', 'x-iserver', [{ image: `${REG}/iserver:m2021-.-11.6.1200.00477` }]),
      ],
    }
    expect(imagesFromK3sJson(json)).toEqual({
      'web-dossier': 'm2021-.-11.6.1200.00678',
      iserver: 'm2021-.-11.6.1200.00477',
    })
  })
  it('keeps the first tag when one image name runs two tags', () => {
    const json = {
      items: [
        workload('Deployment', 'a', [{ image: `${REG}/biweb:t1` }]),
        workload('Deployment', 'b', [{ image: `${REG}/biweb:t2` }]),
      ],
    }
    expect(imagesFromK3sJson(json)).toEqual({ biweb: 't1' })
  })
  it('returns an empty map for no items', () => {
    expect(imagesFromK3sJson({})).toEqual({})
  })
})

describe('imagesFromMstrEnvironment', () => {
  it('reads spec.imageTags and spec.buildNumber of the single CR', () => {
    const json = { items: [{ spec: { imageTags: { iserver: 't1' }, buildNumber: '11.6.1200.0093' } }] }
    expect(imagesFromMstrEnvironment(json)).toEqual({
      images: { iserver: 't1' },
      buildNumber: '11.6.1200.0093',
    })
  })
  it('throws unless exactly one CR exists', () => {
    expect(() => imagesFromMstrEnvironment({ items: [] })).toThrow(/exactly one/)
  })
})

describe('branchFromTag', () => {
  it('reads the branch prefix', () => {
    expect(branchFromTag('m2021-.-11.6.1200.00477')).toBe('m2021')
  })
  it('null when absent', () => {
    expect(branchFromTag('1.2.3')).toBeNull()
  })
})

describe('lineFromTag', () => {
  it('reads the release line of a product image tag', () => {
    expect(lineFromTag('m2021-.-11.6.1200.00680')).toBe('11.6.1200')
    expect(lineFromTag('m2612-.-11.7.0100.00010')).toBe('11.7.0100')
  })
  it('null for tags without a line', () => {
    expect(lineFromTag('cgr-tag')).toBeNull()
  })
})
