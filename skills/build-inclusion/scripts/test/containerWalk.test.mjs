import { describe, it, expect } from 'vitest'
import { candidateVersions, findImageEntry, componentCommit, entryByName, versionLine, walkSeeds, walkVersions } from '../lib/containerWalk.mjs'

describe('candidateVersions', () => {
  it('walks down from the latest version, keeping zero padding', () => {
    expect(candidateVersions('11.6.1200.0093', 3)).toEqual([
      '11.6.1200.0093',
      '11.6.1200.0092',
      '11.6.1200.0091',
    ])
  })
  it('stops at zero', () => {
    expect(candidateVersions('11.6.1200.0002', 10)).toEqual([
      '11.6.1200.0002',
      '11.6.1200.0001',
      '11.6.1200.0000',
    ])
  })
  it('crosses a padding boundary without changing width', () => {
    expect(candidateVersions('11.6.1200.0100', 2)).toEqual(['11.6.1200.0100', '11.6.1200.0099'])
  })
  it('empty for a malformed version', () => {
    expect(candidateVersions('latest', 5)).toEqual([])
  })
})

describe('versionLine', () => {
  it('drops the build counter', () => {
    expect(versionLine('11.6.1200.0146')).toBe('11.6.1200')
    expect(versionLine('latest')).toBeNull()
  })
})

describe('walkSeeds', () => {
  const latest = { latest_container_version: '11.7.0100.0001', latest_official_build_number: '11.6.1200.0146' }
  it('starts on the image tag version line first (release-line rollover)', () => {
    expect(walkSeeds({ latest, line: '11.6.1200' })).toEqual(['11.6.1200.0146', '11.7.0100.0001'])
    expect(walkSeeds({ latest, line: '11.7.0100' })).toEqual(['11.7.0100.0001', '11.6.1200.0146'])
  })
  it('keeps devops order when the line is unknown, and drops duplicates', () => {
    expect(walkSeeds({ latest, line: null })).toEqual(['11.7.0100.0001', '11.6.1200.0146'])
    expect(walkSeeds({ latest: { latest_container_version: 'a.1', latest_official_build_number: 'a.1' }, line: null })).toEqual(['a.1'])
  })
  it('a known build number (EKS spec.buildNumber) is the only seed', () => {
    expect(walkSeeds({ walkStart: '11.6.1200.0090', latest, line: '11.6.1200' })).toEqual(['11.6.1200.0090'])
  })
})

describe('walkVersions', () => {
  it('concatenates the countdown of each seed without repeats', () => {
    expect(walkVersions(['1.0002', '1.0001', '2.0001'], 2)).toEqual(['1.0002', '1.0001', '1.0000', '2.0001', '2.0000'])
  })
})

const TAGS = {
  images: [
    {
      name: 'iserver',
      tag: 'm2021-.-11.6.1200.00477',
      components: {
        BIN_linux_release: { git_repo: 'mstr-kiai/server', commit_hash: 'bfc5' },
        ApachePOI: { git_repo: 'mstr-kiai/poi', commit_hash: 'aaaa' },
      },
    },
    { name: 'web-dossier', tag: 'm2021-.-11.6.1200.00678', components: { 'web-dossier': { git_repo: 'mstr-kiai/web-dossier', commit_hash: '3342' } } },
  ],
  cgr_images: [{ name: 'iserver', tag: 'cgr-tag', components: {} }],
}

describe('findImageEntry', () => {
  it('matches name and tag across image lists', () => {
    expect(findImageEntry(TAGS, 'iserver', 'm2021-.-11.6.1200.00477').components.BIN_linux_release.commit_hash).toBe('bfc5')
    expect(findImageEntry(TAGS, 'iserver', 'cgr-tag').tag).toBe('cgr-tag')
  })
  it('null when the tag does not match', () => {
    expect(findImageEntry(TAGS, 'iserver', 'other')).toBeNull()
    expect(findImageEntry({}, 'iserver', 'x')).toBeNull()
  })
})

describe('entryByName', () => {
  it('prefers the standard image list', () => {
    expect(entryByName(TAGS, 'iserver').tag).toBe('m2021-.-11.6.1200.00477')
    expect(entryByName(TAGS, 'nope')).toBeNull()
  })
})

describe('componentCommit', () => {
  it('returns the commit of the component built from the repo', () => {
    expect(componentCommit(TAGS.images[0], 'mstr-kiai/server')).toEqual({ component: 'BIN_linux_release', commit: 'bfc5' })
  })
  it('accepts several components that agree on one commit', () => {
    const entry = { components: { A: { git_repo: 'r', commit_hash: 'c' }, B: { git_repo: 'r', commit_hash: 'c' } } }
    expect(componentCommit(entry, 'r')).toEqual({ component: 'A', commit: 'c' })
  })
  it('null when components disagree or none match', () => {
    const entry = { components: { A: { git_repo: 'r', commit_hash: 'c1' }, B: { git_repo: 'r', commit_hash: 'c2' } } }
    expect(componentCommit(entry, 'r')).toBeNull()
    expect(componentCommit(TAGS.images[0], 'mstr-kiai/x')).toBeNull()
  })
})
