import { builtinModules, createRequire } from 'node:module'
import { readFileSync, realpathSync } from 'node:fs'
import { readdir, readFile } from 'node:fs/promises'
import { dirname, extname, isAbsolute, relative, resolve, sep } from 'node:path'
import { parse } from 'acorn'
import { candidateRevision, measureFrozenPackage, sha256 } from './stage7FrozenPackage.mjs'

const BACKEND_ROOTS = Object.freeze([
  'skills/customer-defect-trends/scripts/test/browser/recovery/prepared-server-bootstrap.mjs',
  'skills/customer-defect-trends/scripts/test/browser/recovery/prepared-server-runtime.mjs',
])
const SHARED_ROOTS = Object.freeze([
  'skills/customer-defect-trends/scripts/lib/series/defectRelease.mjs',
  'skills/customer-defect-trends/scripts/lib/overlay/rcaLabels.mjs',
])
const STATIC_ROOT = 'skills/customer-defect-trends/static'
const NODE_BUILTINS = new Set([...builtinModules, ...builtinModules.map(name => `node:${name}`)])
const logical = value => value.split(sep).join('/')
const packageName = specifier => specifier.startsWith('@')
  ? specifier.split('/').slice(0, 2).join('/') : specifier.split('/')[0]

function importSpecifiers(node, found = []) {
  if (!node || typeof node !== 'object') return found
  if ((node.type === 'ImportDeclaration' || node.type === 'ExportNamedDeclaration'
    || node.type === 'ExportAllDeclaration') && typeof node.source?.value === 'string') {
    found.push(node.source.value)
  }
  if (node.type === 'ImportExpression') {
    if (typeof node.source?.value !== 'string') throw new Error('Unsupported dynamic import')
    found.push(node.source.value)
  }
  for (const value of Object.values(node)) {
    if (value && typeof value === 'object') importSpecifiers(value, found)
  }
  return found
}

async function resolveLocal(parent, specifier) {
  const base = resolve(dirname(parent), specifier)
  const candidates = extname(base) ? [base] : [base, `${base}.mjs`, `${base}.js`, resolve(base, 'index.mjs')]
  for (const path of candidates) {
    try { await readFile(path); return path } catch (error) { if (error.code !== 'ENOENT') throw error }
  }
  throw new Error(`Unresolved local import ${specifier} from ${parent}`)
}

async function collectClosure(repoRoot, roots) {
  const pending = roots.map(path => resolve(repoRoot, path))
  const visited = new Set(); const bare = new Set(); const builtins = new Set()
  while (pending.length) {
    const path = pending.shift()
    if (visited.has(path)) continue
    const rel = relative(repoRoot, path)
    if (rel.startsWith('..') || isAbsolute(rel)) throw new Error(`Local import escapes repository: ${path}`)
    visited.add(path)
    const source = await readFile(path, 'utf8')
    const ast = parse(source, { ecmaVersion: 'latest', sourceType: 'module' })
    for (const specifier of importSpecifiers(ast)) {
      if (specifier.startsWith('.')) pending.push(await resolveLocal(path, specifier))
      else if (NODE_BUILTINS.has(specifier)) builtins.add(specifier.replace(/^node:/, ''))
      else bare.add(specifier)
    }
  }
  return { paths: [...visited].map(path => logical(relative(repoRoot, path))).sort(), bare, builtins }
}

async function treeFiles(root, current = root) {
  const rows = await readdir(current, { withFileTypes: true })
  const nested = await Promise.all(rows.map(async row => {
    const path = resolve(current, row.name)
    if (row.isSymbolicLink()) throw new Error(`Source tree contains symlink: ${path}`)
    return row.isDirectory() ? treeFiles(root, path) : [path]
  }))
  return nested.flat()
}

async function dependencyBoundary(repoRoot, bareSpecifiers, builtins) {
  const require = createRequire(resolve(repoRoot, 'package.json'))
  const nodeModulesRoot = realpathSync(resolve(repoRoot, 'node_modules'))
  const dependencies = await Promise.all([...bareSpecifiers].sort().map(async specifier => {
    const entry = realpathSync(require.resolve(specifier))
    const root = resolve(nodeModulesRoot, packageName(specifier))
    const packagePath = resolve(root, 'package.json')
    const [packageBytes, entryBytes] = await Promise.all([readFile(packagePath), readFile(entry)])
    return {
      specifier, version: JSON.parse(packageBytes).version,
      resolvedEntry: logical(relative(nodeModulesRoot, entry)),
      packageJson: logical(relative(nodeModulesRoot, packagePath)),
      packageJsonSha256: sha256(packageBytes), entrySha256: sha256(entryBytes),
    }
  }))
  const [packageJson, packageLock] = await Promise.all([
    readFile(resolve(repoRoot, 'package.json')), readFile(resolve(repoRoot, 'package-lock.json')),
  ])
  return {
    node: { version: process.version, platform: process.platform, arch: process.arch },
    nodeModulesRoot, packageJsonSha256: sha256(packageJson), packageLockSha256: sha256(packageLock),
    builtins: [...builtins].sort(), dependencies,
  }
}

async function entryFor(repoRoot, path, role) {
  const bytes = await readFile(resolve(repoRoot, path))
  return { path, role, byteLength: bytes.length, sha256: sha256(bytes) }
}

export async function buildStage7SourceManifest({
  repoRoot, sourcePackageRoot = null, runtimeRoot = repoRoot,
}) {
  const backend = await collectClosure(repoRoot, BACKEND_ROOTS)
  const shared = await collectClosure(repoRoot, SHARED_ROOTS)
  const staticPaths = (await treeFiles(resolve(repoRoot, STATIC_ROOT)))
    .map(path => logical(relative(repoRoot, path))).sort()
  const roles = new Map(staticPaths.map(path => [path, 'static']))
  for (const path of shared.paths) roles.set(path, 'shared')
  for (const path of backend.paths) roles.set(path, 'backend')
  const entries = await Promise.all([...roles.keys()].sort()
    .map(path => entryFor(repoRoot, path, roles.get(path))))
  const runtimeBoundary = await dependencyBoundary(runtimeRoot,
    new Set([...backend.bare, ...shared.bare]), new Set([...backend.builtins, ...shared.builtins]))
  const index = entries.find(row => row.path === `${STATIC_ROOT}/index.html`)
  return {
    schema: 'cdt-stage7-source-manifest/v1', sourcePackageRoot,
    entries, candidateRevision: candidateRevision(entries), staticSha: index?.sha256,
    runtimeBoundary,
  }
}

export function verifyRuntimeBoundary(expected) {
  try {
    const repoRoot = resolve(expected.nodeModulesRoot, '..')
    const require = createRequire(resolve(repoRoot, 'package.json'))
    const validNode = expected.node.version === process.version
      && expected.node.platform === process.platform && expected.node.arch === process.arch
    const validRoot = realpathSync(resolve(repoRoot, 'node_modules')) === expected.nodeModulesRoot
      && sha256(readFileSync(resolve(repoRoot, 'package.json'))) === expected.packageJsonSha256
      && sha256(readFileSync(resolve(repoRoot, 'package-lock.json'))) === expected.packageLockSha256
    const validDeps = expected.dependencies.every(row => {
      const entry = realpathSync(require.resolve(row.specifier))
      const packagePath = resolve(expected.nodeModulesRoot, row.packageJson)
      return logical(relative(expected.nodeModulesRoot, entry)) === row.resolvedEntry
        && sha256(readFileSync(entry)) === row.entrySha256
        && sha256(readFileSync(packagePath)) === row.packageJsonSha256
        && JSON.parse(readFileSync(packagePath, 'utf8')).version === row.version
    })
    const valid = validNode && validRoot && validDeps
    return { valid, state: valid ? 'ready' : 'runtime-boundary-drift' }
  } catch (error) { return { valid: false, state: 'runtime-boundary-drift', error: error.message } }
}

export async function verifyStage7SourceManifest({ manifest, packageRoot }) {
  try {
    const roles = new Map(manifest.entries.map(row => [row.path, row.role]))
    const actual = await measureFrozenPackage({ packageRoot, roles })
    const sameEntries = JSON.stringify(actual.entries) === JSON.stringify(manifest.entries)
    const valid = manifest.schema === 'cdt-stage7-source-manifest/v1' && sameEntries
      && resolve(manifest.sourcePackageRoot ?? '') === resolve(packageRoot)
      && actual.candidateRevision === manifest.candidateRevision
    return { valid, state: valid ? 'ready' : 'tampered-source', actual }
  } catch (error) { return { valid: false, state: 'missing-source', error: error.message } }
}
