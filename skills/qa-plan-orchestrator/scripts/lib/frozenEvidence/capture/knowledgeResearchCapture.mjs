import { createHash } from 'node:crypto'
import { lstat, readFile, writeFile } from 'node:fs/promises'
import { isAbsolute, join, relative, resolve } from 'node:path'
import { validateNoReplaceTarget } from './captureRequest.mjs'
import { readBoundArtifact } from './designStorage.mjs'

const freeze = value => Object.freeze(structuredClone(value))
const fail = message => { throw new Error(`CAMPAIGN_CAPTURE: research ${message}`) }
const terminal = new Set(['complete', 'zero_results'])
const rowTerminal = new Set(['complete', 'zero_results', 'reviewed'])
const SHA = /^[0-9a-f]{64}$/
const COMMIT = /^[0-9a-f]{40}$/
const contained = (root, path) => { const child = relative(resolve(root), resolve(path)); return Boolean(child) && !child.startsWith('..') && !isAbsolute(child) }
const digest = bytes => createHash('sha256').update(bytes).digest('hex')
const normalize = value => Array.isArray(value) ? value.map(normalize) : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map(key => [key, normalize(value[key])])) : value
const canonical = value => Buffer.from(`${JSON.stringify(normalize(value), null, 2)}\n`)

const mapsAuthority = authority => authority?.query
  ? { provider: authority.provider, query_inventory: [{ query: authority.query, result_policy: 'nonzero' }], source_selection: [{ url_prefix: authority.source_url_prefix, required: true }] }
  : authority
const inventory = authority => {
  const normalized = mapsAuthority(authority)
  if (!normalized || typeof normalized.provider !== 'string' || !normalized.provider || !Array.isArray(normalized.query_inventory) || !Array.isArray(normalized.source_selection)) fail('authoritative research contract is invalid')
  if (normalized.query_inventory.some(row => typeof row?.query !== 'string' || !row.query || !new Set(['nonzero', 'zero_allowed']).has(row.result_policy))) fail('authoritative query inventory is invalid')
  if (new Set(normalized.query_inventory.map(row => row.query)).size !== normalized.query_inventory.length) fail('authoritative query inventory is duplicated')
  if (normalized.source_selection.some(row => typeof row !== 'object' || (!row.source_id && !row.url_prefix))) fail('authoritative source selection is invalid')
  return normalized
}
const expectedQueries = authority => inventory(authority).query_inventory
const queryMatches = ({ row, expected }) => row?.query === expected.query && rowTerminal.has(row?.status) && Array.isArray(row?.results) && (expected.result_policy !== 'nonzero' || (row.status === 'complete' && row.results.length > 0))
const selectionMatches = ({ row, expected }) => row?.status === 'reviewed'
  && row?.provenance?.provider && typeof row.provenance.url === 'string'
  && (!expected.source_id || row.source_id === expected.source_id)
  && (!expected.url_prefix || row.provenance.url.startsWith(expected.url_prefix))

const validateSelectorAttestation = ({ authority, qpoCommit, trustedSelector }) => {
  const selector = authority?.selector_provenance
  const selectorDigest = digest(canonical(selector?.output))
  if (!COMMIT.test(qpoCommit ?? '') || selector?.owner !== 'qpo' || selector?.qpo_commit !== qpoCommit || !SHA.test(selector?.output_sha256 ?? '') || selector.output_sha256 !== selectorDigest) fail('authoritative research contract must come from a pinned QPO selector')
  if (trustedSelector?.parent_attested !== true || trustedSelector?.qpo_commit !== qpoCommit || trustedSelector?.output_sha256 !== selectorDigest) fail('authoritative research selector is not parent-attested')
  return selector.output
}

export const validateQpoResearchAuthority = ({ authority, qpoCommit, trustedSelector }) => {
  const selected = validateSelectorAttestation({ authority, qpoCommit, trustedSelector })
  if (authority?.not_applicable === true) {
    if (selected?.not_applicable !== true || selected.reason !== authority.reason) fail('authoritative research N/A does not match the pinned QPO selector')
    return freeze({ not_applicable: true, reason: authority.reason })
  }
  const contract = inventory(authority)
  return freeze(contract)
}

const validateAuthority = ({ payload, authority }) => {
  if (!authority) return
  const contract = inventory(authority)
  if (payload.source_provenance.provider !== contract.provider) fail('research provenance provider does not match the authoritative contract')
  const rows = payload.query_ledger
  const expected = expectedQueries(contract)
  if (rows.length !== expected.length || !expected.every(item => rows.some(row => row?.query === item.query))) fail('research query inventory does not match the authoritative contract')
  if (!expected.every(item => rows.some(row => queryMatches({ row, expected: item })))) fail('authoritative query requires a non-zero terminal result')
  if (!contract.source_selection.every(expectedSelection => !expectedSelection.required || payload.selection_ledger.some(row => selectionMatches({ row, expected: expectedSelection })))) fail('research has no reviewed authoritative source selection')
}

export const renderKnowledgeResearchCapture = (payload, { authority } = {}) => {
  if (!payload?.source_provenance || typeof payload.source_provenance !== 'object') fail('source provenance is required')
  if (!terminal.has(payload?.terminal_status) || !Array.isArray(payload?.query_ledger) || !Array.isArray(payload?.selection_ledger)) fail('terminal query and selection ledgers are required')
  if (payload.query_ledger.some(row => typeof row?.query !== 'string' || !row.query || !rowTerminal.has(row?.status) || !Array.isArray(row?.results))) fail('each query needs a terminal status and result ledger (including zero results)')
  if (payload.selection_ledger.some(row => !row?.provenance || typeof row.provenance !== 'object' || row.status !== 'reviewed')) fail('all selections must be reviewable and provenance-backed')
  validateAuthority({ payload, authority })
  return freeze({ ...payload, query_ledger: [...payload.query_ledger].sort((left, right) => left.query.localeCompare(right.query)) })
}

export const bindReviewedResearchBodies = async ({ payload, outputRoot }) => {
  if (typeof outputRoot !== 'string' || !isAbsolute(outputRoot) || !Array.isArray(payload?.selection_ledger)) fail('reviewed research bodies require an absolute output root')
  const bound = await Promise.all(payload.selection_ledger.map(async row => {
    if (typeof row?.body_text !== 'string') return row
    const bytes = Buffer.from(row.body_text)
    const body_sha256 = digest(bytes); const body_path = join('research-bodies', `${body_sha256}.txt`); const path = resolve(outputRoot, body_path)
    if (!contained(outputRoot, path)) fail('reviewed source body path is outside the trusted root')
    if (!await lstat(path).then(() => true, error => error?.code === 'ENOENT' ? false : Promise.reject(error))) await validateNoReplaceTarget({ outputRoot, path })
    try { await writeFile(path, bytes, { flag: 'wx' }) } catch (error) {
      if (error?.code !== 'EEXIST') throw error
    }
    await readBoundArtifact({ outputRoot, artifact: { path, sha256: body_sha256, byte_size: bytes.length }, label: 'reviewed research body' })
    const { body_text, ...rest } = row
    return { ...rest, body_path, body_sha256, body_byte_size: bytes.length }
  }))
  return freeze({ ...payload, selection_ledger: bound })
}

export const validateAuthoritativeResearchBodies = async ({ provider, authority, sourceRoot }) => {
  const contract = inventory(authority)
  if (typeof sourceRoot !== 'string' || !isAbsolute(sourceRoot)) fail('authoritative source root is invalid')
  const required = contract.source_selection.filter(row => row.required)
  const selected = required.map(expected => provider.selection_ledger.find(row => selectionMatches({ row, expected })))
  for (const row of selected) {
    if (typeof row?.body_path !== 'string' || !row.body_path || isAbsolute(row.body_path)) fail('reviewed source body path is invalid')
    const path = resolve(sourceRoot, row.body_path)
    if (!contained(sourceRoot, path)) fail('reviewed source body path is outside the trusted root')
    const info = await lstat(path)
    if (info.isSymbolicLink() || !info.isFile()) fail('reviewed source body must be a regular file')
    const bytes = await readFile(path)
    if (!SHA.test(row.body_sha256 ?? '') || row.body_sha256 !== digest(bytes)) fail('reviewed source body digest does not match')
    if (!Number.isInteger(row.body_byte_size) || row.body_byte_size !== bytes.length) fail('reviewed source body size does not match')
  }
  return freeze(selected)
}

export const validateAuthoritativeGoogleMapsResearch = ({ payload, authority }) => {
  const normalized = mapsAuthority(authority)
  renderKnowledgeResearchCapture(payload, { authority: normalized })
  return freeze(authority)
}
