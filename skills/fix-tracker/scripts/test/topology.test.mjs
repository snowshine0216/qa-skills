// skills/fix-tracker/scripts/test/topology.test.mjs
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { terminalFor, downstreamOf, manifestOf, packageOf, withDiscoveredHop, canonicalReleaseLine, branchFor } from '../lib/topology.mjs'

const TOPO = JSON.parse(
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'config', 'topology.json'), 'utf8'),
)

describe('terminalFor', () => {
  it('resolves the m2021 war + image jobs', () => {
    const t = terminalFor(TOPO, 'm2021')
    expect(t.repo).toBe('mstr-kiai/web-dossier')
    expect(t.ci).toBe('mstr_internal')
    expect(t.war_job).toBe('web-dossier-.-m2021-.-stage-1-dev')
    expect(t.image_job).toBe('container-web-dossier-.-m2021-.-stage-1-docker')
    expect(t.image_variants).toHaveLength(2)
  })
  it('returns null for an unknown release line', () => {
    expect(terminalFor(TOPO, 'nope')).toBeNull()
  })
})

describe('downstream / manifest / package lookup', () => {
  it('object-browser downstream is report-editor', () => {
    expect(downstreamOf(TOPO, 'mstr-modules/react-object-browser').repo).toBe('mstr-modules/react-report-editor')
  })
  it('report-editor downstream is web-dossier', () => {
    expect(downstreamOf(TOPO, 'mstr-modules/react-report-editor').repo).toBe('mstr-kiai/web-dossier')
  })
  it('resolves manifest + package for a module', () => {
    expect(manifestOf(TOPO, 'mstr-modules/react-object-browser')).toBe('production/package.json')
    expect(packageOf(TOPO, 'mstr-modules/react-report-editor')).toBe('@mstr/react-report-editor')
  })
})

describe('canonicalReleaseLine (cross-repo branch-name aliasing)', () => {
  it('reverses an aliased branch name back to the canonical release line', () => {
    // react-object-browser's mainline branch is called "next", not "m2021" — confirmed
    // live: react-report-editor/web-dossier have a bare "m2021" branch, object-browser
    // does not; object-browser has "next", the others don't.
    expect(canonicalReleaseLine(TOPO, 'mstr-modules/react-object-browser', 'next')).toBe('m2021')
  })
})

describe('branchFor (cross-repo branch-name aliasing)', () => {
  it('returns the repo-specific branch name for a repo with an alias', () => {
    expect(branchFor(TOPO, 'mstr-modules/react-object-browser', 'm2021')).toBe('next')
  })
})

describe('withDiscoveredHop (immutable append)', () => {
  it('appends a new leaf and does not mutate the input', () => {
    const snapshot = JSON.stringify(TOPO)
    const next = withDiscoveredHop(TOPO, {
      repo: 'mstr-modules/react-new-leaf', package: '@mstr/react-new-leaf',
      manifest: 'production/package.json', downstream: 'mstr-modules/react-report-editor',
    })
    expect(next.modules['mstr-modules/react-new-leaf'].downstream).toBe('mstr-modules/react-report-editor')
    expect(JSON.stringify(TOPO)).toBe(snapshot)
    expect(TOPO.modules['mstr-modules/react-new-leaf']).toBeUndefined()
  })
})
