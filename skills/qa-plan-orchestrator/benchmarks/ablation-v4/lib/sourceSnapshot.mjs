import { createHash } from 'node:crypto'
import { copyFile, mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { basename, dirname, join, relative, sep } from 'node:path'
import { isSafeRelativePath, REQUIRED_SOURCE_FAMILIES } from './contracts.mjs'

const FAMILY_MATCHERS = Object.freeze([
  ['jira', (path) => /^context\/jira_(issue|related_issues)_/.test(path)],
  ['confluence', (path) => /^context\/confluence_design_/.test(path)],
  ['github', (path) => /^context\/github_(diff|traceability|raw_diff)_/.test(path)],
  ['figma', (path) => /^context\/figma_(metadata|frames_manifest|frames\/)/.test(path)],
  ['wiki', (path) => /^context\/wiki_knowledge_/.test(path)],
  ['xf', (path) => /^xf_(audit|audit_summary|feature_keyword_bag)\.json$/.test(path)],
])

const digest = (bytes) => createHash('sha256').update(bytes).digest('hex')
const canonical = (value) => JSON.stringify(value)

function portableRelative(root, path) {
  return relative(root, path).split(sep).join('/')
}

async function filesBelow(root, current = root) {
  const entries = await readdir(current, { withFileTypes: true })
  const rows = await Promise.all(entries.map(async (entry) => {
    const path = join(current, entry.name)
    return entry.isDirectory() ? filesBelow(root, path) : [portableRelative(root, path)]
  }))
  return rows.flat().sort()
}

export function sourceFamilyOf(path) {
  return FAMILY_MATCHERS.find(([, matches]) => matches(path))?.[0] ?? null
}

function snapshotDigest(snapshot) {
  const { sha256: _ignored, ...unsigned } = snapshot
  return digest(canonical(unsigned))
}

function resolvedFamilies(requiredFamilies) {
  return requiredFamilies ?? REQUIRED_SOURCE_FAMILIES
}

function familyRows(files, requiredFamilies) {
  return resolvedFamilies(requiredFamilies).map((id) => ({
    id,
    files: files.filter((file) => file.family === id).map((file) => file.path),
  }))
}

function requireFamilies(families) {
  for (const family of families) {
    if (family.files.length === 0) throw new Error(`missing required source family: ${family.id}`)
  }
}

export async function buildSourceSnapshot({ sourceRunDir, outputDir, featureId, requiredFamilies }) {
  const selected = (await filesBelow(sourceRunDir))
    .map((path) => ({ path, family: sourceFamilyOf(path) }))
    .filter((row) => row.family)
  const files = []
  for (const row of selected) {
    const bytes = await readFile(join(sourceRunDir, row.path))
    const target = join(outputDir, 'sources', row.path)
    await mkdir(dirname(target), { recursive: true })
    await copyFile(join(sourceRunDir, row.path), target)
    files.push({ ...row, bytes: bytes.length, sha256: digest(bytes) })
  }
  const families = familyRows(files, requiredFamilies)
  requireFamilies(families)
  const unsigned = {
    schema_version: '1.0.0',
    feature_id: featureId,
    source_run_id: basename(sourceRunDir),
    families,
    files,
  }
  const snapshot = { ...unsigned, sha256: snapshotDigest(unsigned) }
  await writeFile(join(outputDir, 'source_snapshot.json'), `${JSON.stringify(snapshot, null, 2)}\n`, 'utf8')
  return snapshot
}

export async function validateSnapshot(snapshot, outputDir, { requiredFamilies } = {}) {
  const seen = new Set()
  for (const file of snapshot?.files ?? []) {
    if (!isSafeRelativePath(file.path)) throw new Error(`unsafe source path: ${file.path}`)
    if (seen.has(file.path)) throw new Error(`duplicate source path: ${file.path}`)
    seen.add(file.path)
    const bytes = await readFile(join(outputDir, 'sources', file.path))
    if (digest(bytes) !== file.sha256) throw new Error(`digest mismatch: ${file.path}`)
  }
  const families = familyRows(snapshot.files ?? [], requiredFamilies)
  requireFamilies(families)
  if (snapshotDigest(snapshot) !== snapshot.sha256) throw new Error('source snapshot digest mismatch')
  return true
}
