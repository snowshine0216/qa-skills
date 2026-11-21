import { createHash } from 'node:crypto'
import { execFile } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import { promisify } from 'node:util'
import { canonicalLeanJson } from '../../canonical-json.mjs'
import { parseJsonNamed } from '../../json-io.mjs'
import { validateReuseEvidence } from './validateReuseEvidence.mjs'
import { isPageObjectPath } from './validateReuseOwnership.mjs'
import { sourceDefinitions } from './sourceDefinitions.mjs'

const execFileAsync = promisify(execFile)

export function reuseEvidencePath(runDir) {
  return join(runDir, 'context', 'page_object_reuse.json')
}

export function sourceInventoryPath(runDir) {
  return join(runDir, 'context', 'source_inventory.json')
}

export function reuseEvidenceDigest(evidence) {
  const hex = createHash('sha256').update(canonicalLeanJson(evidence)).digest('hex')
  return `sha256:${hex}`
}

async function readJsonDocument(path, label) {
  try {
    return { value: parseJsonNamed(await readFile(path, 'utf8'), path), errors: [] }
  } catch (error) {
    const missing = error?.code === 'ENOENT'
    return {
      value: null,
      errors: [missing ? `${label} is required at ${path}` : `${label} is invalid: ${error.message}`],
    }
  }
}

// gitIsolation { args, env } (approved-draft: the recorded gitdir, no fsmonitor / hooks); none → git as before.
const gitCall = (gitIsolation, args, options) => execFileAsync('git', [...(gitIsolation?.args ?? []), ...args],
  gitIsolation?.env ? { ...options, env: { ...process.env, ...gitIsolation.env } } : options)

async function resolveRevision(checkoutRoot, sourceRevision, gitIsolation) {
  try {
    const { stdout } = await gitCall(gitIsolation, ['rev-parse', '--verify', `${sourceRevision}^{commit}`],
      { cwd: checkoutRoot, encoding: 'utf8', timeout: 5000 })
    const resolved = stdout.trim().toLowerCase()
    if (resolved !== String(sourceRevision).toLowerCase()) {
      return { value: null, errors: ['sourceRevision must be the full resolved commit id'] }
    }
    return { value: resolved, errors: [] }
  } catch (error) {
    return { value: null, errors: [`sourceRevision cannot be resolved in ${checkoutRoot}: ${error.message}`] }
  }
}

function referencedPaths(evidence, contract) {
  const paths = (Array.isArray(evidence?.operations) ? evidence.operations : []).flatMap((operation) => [
    ...(Array.isArray(operation?.similarSpecs) ? operation.similarSpecs.map((row) => row?.path) : []),
    ...(Array.isArray(operation?.candidates) ? operation.candidates.map((row) => row?.path) : []),
  ])
  const owners = (Array.isArray(evidence?.operations) ? evidence.operations : [])
    .filter((operation) => operation?.decision !== 'new_surface')
    .map((operation) => operation?.ownerPath)
  const changes = Array.isArray(contract?.declared_changes) ? contract.declared_changes : []
  const declaredOwners = changes.filter((change) => change?.action === 'modify')
    .map((change) => change?.path)
    .filter(isPageObjectPath)
  const required = [...new Set([...paths, ...owners, ...declaredOwners].filter(Boolean))].sort()
  const requiredSet = new Set(required)
  const optional = changes.filter((change) => change?.action === 'create')
    .map((change) => change?.path)
    .filter((path) => isPageObjectPath(path) && !requiredSet.has(path))
  return { required, optional: [...new Set(optional)].sort() }
}

function loadTargetParser(checkoutRoot) {
  try {
    const require = createRequire(join(checkoutRoot, 'tests/wdio/package.json'))
    const specifier = process.env.WDIO_SPEC_ARCHITECTURE_PARSER_MODULE || '@babel/parser'
    return require(specifier).parse
  } catch {
    return null
  }
}

function isAbsentAtRevision(error) {
  const detail = `${String(error?.stderr ?? '')} ${String(error?.message ?? '')}`
  return /does not exist in|exists on disk, but not in/.test(detail)
}

async function readRevisionFile({ checkoutRoot, revision, targetParserFn, gitIsolation }, path, optional = false) {
  try {
    const { stdout } = await gitCall(gitIsolation, ['show', `${revision}:${path}`],
      { cwd: checkoutRoot, encoding: 'buffer', maxBuffer: 10 * 1024 * 1024, timeout: 5000 })
    const bytes = Buffer.from(stdout)
    const text = bytes.toString('utf8')
    const parsed = sourceDefinitions(text, { path, targetParserFn })
    return {
      path,
      value: {
        text,
        sha256: createHash('sha256').update(bytes).digest('hex'),
        lineCount: text === '' ? 0 : text.split('\n').length,
        definitions: parsed.definitions,
        parseError: parsed.error,
      },
      error: null,
    }
  } catch (error) {
    const message = `${path} is absent at sourceRevision: ${error.message}`
    return { path, value: null, error: optional && isAbsentAtRevision(error) ? null : message }
  }
}

async function readSources(source, evidence, contract) {
  const paths = referencedPaths(evidence, contract)
  const rows = await Promise.all([
    ...paths.required.map((path) => readRevisionFile(source, path)),
    ...paths.optional.map((path) => readRevisionFile(source, path, true)),
  ])
  return {
    value: Object.fromEntries(rows.filter((row) => row.value).map((row) => [row.path, row.value])),
    errors: rows.map((row) => row.error).filter(Boolean),
  }
}

export async function readReuseEvidence({
  runDir, contract = {}, checkoutRoot, targetParserFn, gitIsolation,
} = {}) {
  const [evidenceRead, inventoryRead] = await Promise.all([
    readJsonDocument(reuseEvidencePath(runDir), 'page_object_reuse.json'),
    readJsonDocument(sourceInventoryPath(runDir), 'source_inventory.json'),
  ])
  const readErrors = [...evidenceRead.errors, ...inventoryRead.errors]
  if (readErrors.length > 0) return { ok: false, errors: readErrors, evidence: null, digest: null }
  const root = checkoutRoot || inventoryRead.value?.checkout_root
  if (!root) return { ok: false, errors: ['source_inventory.json checkout_root is required'], evidence: evidenceRead.value, digest: null }
  const revision = await resolveRevision(root, evidenceRead.value?.sourceRevision, gitIsolation)
  if (revision.errors.length > 0) return { ok: false, errors: revision.errors, evidence: evidenceRead.value, digest: null, checkoutRoot: root }
  const parser = targetParserFn ?? loadTargetParser(root)
  const source = { checkoutRoot: root, revision: revision.value, targetParserFn: parser, gitIsolation }
  const sources = await readSources(source, evidenceRead.value, contract)
  const validated = validateReuseEvidence({
    evidence: evidenceRead.value,
    contract,
    inventory: inventoryRead.value,
    sourceFiles: sources.value,
  })
  const errors = [...sources.errors, ...validated.errors]
  return {
    ok: errors.length === 0,
    errors,
    evidence: evidenceRead.value,
    digest: reuseEvidenceDigest(evidenceRead.value),
    sourceFiles: sources.value,
    checkoutRoot: root,
  }
}
