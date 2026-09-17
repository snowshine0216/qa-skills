import { createHash } from 'node:crypto'
import { existsSync, lstatSync, realpathSync } from 'node:fs'
import { readdir, readFile, writeFile } from 'node:fs/promises'
import { isAbsolute, relative, resolve, sep } from 'node:path'
import { resolveMainRepoRoot } from '../../../../../lib/run-trace/paths.mjs'

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex')
const logical = value => value.split(sep).join('/')
const canonical = entries => JSON.stringify({ schema: 'cdt-stage7-fixture-tree/v1', entries })
const PREPARATION_SUFFIX = 'output/customer-defect-trends/recovery/2026-09-16-stage7/s7/isolated-preparation'

function authority({ authorizedRoot, trustedRoot, env }) {
  if (authorizedRoot) {
    return { authorized: resolve(authorizedRoot), anchor: resolve(trustedRoot ?? authorizedRoot) }
  }
  const mainRoot = resolveMainRepoRoot({ env })
  return { authorized: resolve(mainRoot, PREPARATION_SUFFIX), anchor: mainRoot }
}

function assertTrustedPath(anchor, candidate) {
  const offset = relative(anchor, candidate)
  if (offset.startsWith('..') || isAbsolute(offset)) {
    throw new Error(`Stage7 preparation root escapes trusted root: ${candidate}`)
  }
  let current = anchor
  for (const component of ['', ...offset.split(sep).filter(Boolean)]) {
    current = component ? resolve(current, component) : current
    if (existsSync(current) && lstatSync(current).isSymbolicLink()) {
      throw new Error(`Stage7 preparation path contains symlink: ${current}`)
    }
  }
  if (existsSync(candidate)) {
    const realAnchor = realpathSync(anchor)
    const realCandidate = realpathSync(candidate)
    const realOffset = relative(realAnchor, realCandidate)
    if (realOffset.startsWith('..') || isAbsolute(realOffset)) {
      throw new Error(`Stage7 preparation realpath escapes trusted root: ${candidate}`)
    }
  }
}

export function deriveStage7PreparationPaths({
  preparationRoot, authorizedRoot, trustedRoot, env,
} = {}) {
  const { authorized, anchor } = authority({ authorizedRoot, trustedRoot, env })
  const requested = resolve(preparationRoot ?? '')
  if (!isAbsolute(preparationRoot ?? '') || requested !== authorized) {
    throw new Error(`Unsafe Stage7 preparation root: ${preparationRoot}`)
  }
  assertTrustedPath(anchor, requested)
  return Object.freeze({
    preparationRoot: requested,
    sourcePackageRoot: resolve(requested, 'source-package'),
    fixtureRoot: resolve(requested, 'fixture-root'),
    sourceManifestPath: resolve(requested, 'source-manifest.json'),
    fixturePublicationPath: resolve(requested, 'fixture-publication.json'),
    sourceIdentityPath: resolve(requested, 'source-identity.json'),
    stage7IdentityPath: resolve(requested, 'stage7-identity.json'),
  })
}

async function filesBelow(root, current = root) {
  const rows = await readdir(current, { withFileTypes: true })
  const nested = await Promise.all(rows.map(async row => {
    const path = resolve(current, row.name)
    if (row.isSymbolicLink()) throw new Error(`Fixture tree contains symlink: ${path}`)
    if (row.isDirectory()) return filesBelow(root, path)
    if (!row.isFile()) throw new Error(`Fixture tree contains unsupported entry: ${path}`)
    return [logical(relative(root, path))]
  }))
  return nested.flat().sort()
}

export async function measureFixtureTree(fixtureRoot) {
  const paths = await filesBelow(fixtureRoot)
  const entries = await Promise.all(paths.map(async path => {
    const bytes = await readFile(resolve(fixtureRoot, path))
    return { path, byteLength: bytes.length, sha256: sha256(bytes) }
  }))
  return { entries, fixtureTreeRevision: sha256(canonical(entries)) }
}

export async function writeStage7FixturePublication({ path, fixtureRoot, pins }) {
  const measured = await measureFixtureTree(fixtureRoot)
  const publication = {
    schema: 'cdt-stage7-fixture-publication/v1', fixtureRoot, ...measured,
    snapshotId: pins.snapshotId, bundleVersion: pins.bundleVersion,
    reviewRevision: pins.reviewRevision,
  }
  await writeFile(path, `${JSON.stringify(publication, null, 2)}\n`)
  return publication
}

export async function verifyStage7FixturePublication({ publication, fixtureRoot }) {
  try {
    if (publication?.schema !== 'cdt-stage7-fixture-publication/v1'
      || resolve(publication.fixtureRoot) !== resolve(fixtureRoot)) {
      return { valid: false, state: 'unsafe-fixture-root' }
    }
    const actual = await measureFixtureTree(fixtureRoot)
    const valid = actual.fixtureTreeRevision === publication.fixtureTreeRevision
      && JSON.stringify(actual.entries) === JSON.stringify(publication.entries)
    return { valid, state: valid ? 'ready' : 'tampered-fixture-file', actual }
  } catch (error) {
    return { valid: false, state: 'missing-fixture-file', error: error.message }
  }
}
