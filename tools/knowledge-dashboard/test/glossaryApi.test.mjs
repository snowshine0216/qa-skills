import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync, lstatSync, writeFileSync, unlinkSync, symlinkSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { startServer } from '../server.mjs'
import { createDashboardRoots } from '../lib/dashboardRoots.mjs'

const repoRoot = resolve(import.meta.dirname, '..', '..', '..')
const canonicalGlossary = join(repoRoot, 'knowledge', 'glossary', 'company-abbreviations.json')
const originalGlossary = readFileSync(canonicalGlossary, 'utf8')
const governedPaths = [
  join(repoRoot, 'knowledge', '_catalog.json'), join(repoRoot, 'knowledge', 'cross_functional'),
  join(repoRoot, 'skills', 'qa-plan-orchestrator', 'benchmarks', 'knowledge-corpus', 'cases', 'golden-plans.json'),
  join(repoRoot, 'skills', 'qa-plan-orchestrator', 'benchmarks', 'knowledge-corpus', 'baselines', 'golden-baseline.json'),
]
const pathStatus = (path, optionalPath) => {
  try { return statSync(path) }
  catch (error) {
    if (error.code !== 'ENOENT' || path !== optionalPath) throw error
    try { lstatSync(path) }
    catch (presenceError) {
      if (presenceError.code !== 'ENOENT') throw presenceError
      if (!statSync(dirname(path)).isDirectory()) throw error
      return null
    }
    throw error
  }
}
const hashPath = (path, optionalPath = governedPaths[0]) => {
  const status = pathStatus(path, optionalPath)
  if (status === null) return 'OPTIONAL_DERIVED_CATALOG_ABSENT'
  return status.isDirectory()
    ? readdirSync(path).sort().map(name => `${name}:${hashPath(join(path, name), null)}`).join('|')
    : createHash('sha256').update(readFileSync(path)).digest('hex')
}
const governedDigest = (paths = governedPaths, optionalPath = governedPaths[0]) =>
  createHash('sha256').update(paths.map(path => hashPath(path, optionalPath)).join('|')).digest('hex')
const originalGovernedDigest = governedDigest()
let server, baseUrl, stateRoot

beforeAll(async () => {
  stateRoot = mkdtempSync(join(tmpdir(), 'knowledge-dashboard-governance-'))
  const roots = Object.freeze({
    ...createDashboardRoots({ codeRoot: repoRoot, mainRoot: repoRoot }), stateRoot,
    syncRoot: join(stateRoot, 'sync'), evaluationRoot: join(stateRoot, 'eval'),
  })
  server = await startServer({ testRoots: roots, port: 0, syncMode: 'fixture' })
  baseUrl = `http://127.0.0.1:${server.address().port}`
})
afterAll(async () => {
  await new Promise(resolveClose => server.close(resolveClose))
  rmSync(stateRoot, { recursive: true, force: true })
})

const request = async (path, body) => {
  const response = await fetch(`${baseUrl}${path}`, body ? {
    method: 'POST', headers: { 'content-type': 'application/json', origin: baseUrl }, body: JSON.stringify(body),
  } : undefined)
  return { response, body: await response.json() }
}

describe('governance dashboard API', () => {
  it('lists owner-scoped proposal and atomic golden bundles', async () => {
    const result = await request('/api/review-bundles')
    expect(result.response.status).toBe(200)
    expect(result.body.bundles).toHaveLength(25)
    expect(result.body.bundles.filter(bundle => bundle.bundle_type === 'golden')).toHaveLength(8)
    expect(result.body.bundles.find(bundle => bundle.bundle_type === 'domain')).toMatchObject({ owner: 'strategy-knowledge', ready: true })
    expect(result.body.bundles.find(bundle => bundle.bundle_type === 'golden')).toMatchObject({ ready: false, application_state: 'not-applied' })
  }); it('blocks incomplete golden approval but journals proposal decisions without publishing', async () => {
    const bundles = (await request('/api/review-bundles')).body.bundles; const golden = bundles.find(bundle => bundle.bundle_type === 'golden')
    const blocked = await request(`/api/review-bundles/${encodeURIComponent(golden.bundle_id)}/decisions`, {
      decision: 'approve', reviewer: 'qa-owner', reason: '', expected_digest: golden.bundle_digest,
    })
    expect(blocked.response.status).toBe(400)
    const proposal = bundles.find(bundle => bundle.bundle_type === 'domain')
    const approved = await request(`/api/review-bundles/${encodeURIComponent(proposal.bundle_id)}/decisions`, {
      decision: 'approve', reviewer: 'qa-owner', reason: 'Approve the complete proposal.', expected_digest: proposal.bundle_digest,
    })
    expect(approved.response.status).toBe(201)
    expect(approved.body.bundle).toMatchObject({ decision_state: 'approve', application_state: 'not-applied' })
    for (const decision of ['reject', 'feedback']) {
      const saved = await request(`/api/review-bundles/${encodeURIComponent(proposal.bundle_id)}/decisions`, {
        decision, reviewer: 'qa-owner', reason: `${decision} reason`, expected_digest: proposal.bundle_digest,
      })
      expect(saved.response.status).toBe(201)
      expect(saved.body.bundle.application_state).toBe('not-applied')
    }
    expect(readFileSync(canonicalGlossary, 'utf8')).toBe(originalGlossary)
    expect(governedDigest()).toBe(originalGovernedDigest)
  }); it('previews and saves glossary insert/update/archive under output with stale protection', async () => {
    const current = (await request('/api/glossary')).body
    const input = { action: 'insert', abbreviation: 'RWD', expansion: 'Responsive Web Design', reviewer: 'qa-owner', reason: 'Company term', expected_digest: current.digest }
    const preview = await request('/api/glossary/preview', input)
    expect(preview.response.status).toBe(200)
    expect(preview.body.application_state).toBe('pending-apply')
    const saved = await request('/api/glossary/mutations', input)
    expect(saved.response.status).toBe(201)
    expect(saved.body.entries.find(entry => entry.abbreviation === 'RWD')).toMatchObject({ version: 1, status: 'active' })
    const stale = await request('/api/glossary/mutations', input)
    expect(stale.response.status).toBe(400)
    const deleted = await request('/api/glossary/mutations', { ...input, action: 'delete', expected_digest: saved.body.digest })
    expect(deleted.response.status).toBe(400)
    expect(readFileSync(canonicalGlossary, 'utf8')).toBe(originalGlossary)
  }); it('exposes the validated review and glossary journey', async () => {
    const result = await request('/api/journey')
    expect(result.response.status).toBe(200)
    expect(result.body.events.map(event => event.type)).toEqual(expect.arrayContaining(['review.approved', 'glossary.inserted']))
    expect(result.body.events.every(event => event.event_hash?.startsWith('sha256:'))).toBe(true)
  })
})

describe('optional derived catalog digest presence', () => {
  it('represents only an absent optional catalog distinctly from present empty content', () => {
    const root = mkdtempSync(join(tmpdir(), 'optional-catalog-digest-'))
    const catalog = join(root, '_catalog.json')
    try {
      expect(hashPath(catalog, catalog)).toBe('OPTIONAL_DERIVED_CATALOG_ABSENT')
      expect(hashPath(catalog, catalog)).toBe('OPTIONAL_DERIVED_CATALOG_ABSENT')
    } finally { rmSync(root, { recursive: true, force: true }) }
  })

  it('detects optional creation, deletion and modification in the aggregate digest', () => {
    const root = mkdtempSync(join(tmpdir(), 'optional-catalog-transitions-'))
    const catalog = join(root, '_catalog.json'), required = join(root, 'required.json')
    try {
      writeFileSync(required, 'required')
      const digest = () => governedDigest([required, catalog], catalog)
      const absent = digest()
      writeFileSync(catalog, '')
      const empty = digest()
      expect(empty).not.toBe(absent)
      expect(hashPath(catalog, catalog)).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855')
      writeFileSync(catalog, 'changed')
      expect(digest()).not.toBe(empty)
      unlinkSync(catalog)
      expect(digest()).toBe(absent)
    } finally { rmSync(root, { recursive: true, force: true }) }
  })


  it('keeps required absence, dangling links and non-ENOENT errors fail-closed', () => {
    const root = mkdtempSync(join(tmpdir(), 'optional-catalog-errors-'))
    const catalog = join(root, '_catalog.json'), required = join(root, 'required.json')
    try {
      expect(() => governedDigest([required, catalog], catalog)).toThrow(/ENOENT/)
      expect(() => hashPath(join(root, 'missing-parent', '_catalog.json'), join(root, 'missing-parent', '_catalog.json'))).toThrow(/ENOENT/)
      symlinkSync(join(root, 'missing-target'), catalog)
      expect(() => hashPath(catalog, catalog)).toThrow(/ENOENT/)
      unlinkSync(catalog)
      const directory = join(root, 'required-directory'), member = join(directory, '_catalog.json')
      mkdirSync(directory); symlinkSync(join(root, 'missing-member'), member)
      expect(() => hashPath(directory, member)).toThrow(/ENOENT/)
      writeFileSync(required, 'not a directory')
      const inaccessible = join(required, '_catalog.json')
      expect(() => hashPath(inaccessible, inaccessible)).toThrow(/ENOTDIR/)
    } finally { rmSync(root, { recursive: true, force: true }) }
  })

})
