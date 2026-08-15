import { createHash } from 'node:crypto'
import { relative, resolve } from 'node:path'
import { validateFrozenManifest } from '../../../../scripts/lib/frozenEvidence/manifestSchema.mjs'
import { boundTracePrefix } from './boundTracePrefix.mjs'

const SHA = /^[0-9a-f]{64}$/
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const same = (left, right) => ['campaign', 'case_id', 'lane', 'trial', 'attempt'].every(key => left?.[key] === right?.[key])
const contained = (root, path) => { const rel = relative(root, path); return rel !== '' && !rel.startsWith('..') && !rel.startsWith('/') }
const parse = (bytes, label) => { try { return JSON.parse(Buffer.from(bytes).toString('utf8')) } catch { throw new Error(`EXACT_ATTEMPT: ${label} is not valid JSON`) } }
const key = path => resolve(path)
const fileRows = manifest => Object.values(manifest?.families ?? {}).flatMap(family => family?.status === 'frozen' ? family.files ?? [] : [])
const auditOnly = file => file?.audit_only === true && file?.generator_visible === false && String(file?.target_path ?? '').startsWith('audit/')
const laneLock = (lock, identity) => lock?.cases?.[identity.case_id]?.lanes?.[identity.lane]
  ? { frozen_root: lock.frozen_root, ...lock.cases[identity.case_id].lanes[identity.lane] }
  : lock
const artifactLedger = ({ families, sourceRoot, pathField }) => Object.entries(families ?? {}).flatMap(([family, record]) => record?.status === 'frozen'
  ? (record.files ?? []).map(file => ({ family, path: key(pathField === 'source_path' ? resolve(sourceRoot, file.source_path) : file.path), digest: file.sha256, auditOnly: auditOnly(file) }))
  : []).sort((left, right) => `${left.family}:${left.path}`.localeCompare(`${right.family}:${right.path}`))
const sameLedger = (left, right) => left.length > 0 && left.length === right.length && JSON.stringify(left) === JSON.stringify(right)
const fail = message => { throw new Error(`EXACT_ATTEMPT: ${message}`) }
const derivedOnly = new Set(['manifest_path', 'source_root', 'orchestrator_receipt_path', 'knowledge_root', 'approved_manifest_path', 'approved_manifest_digest', 'materialization_receipt', 'materialization_receipt_digest'])
const withoutDerived = value => Object.fromEntries(Object.entries(value ?? {}).filter(([name]) => !derivedOnly.has(name)))
const lineAt = (text, offset) => text.slice(0, offset).split('\n').length

// A small JSON scanner: it tracks quoted strings, escapes and nesting rather than
// guessing object boundaries with regular expressions.
export const jsonArrayObjectCoordinates = ({ bytes, arrayKey, path, digest }) => {
  const text = Buffer.from(bytes).toString('utf8'); const marker = `"${arrayKey}"`; const keyAt = text.indexOf(marker)
  if (keyAt < 0) return []
  const start = text.indexOf('[', keyAt + marker.length); if (start < 0) throw new Error(`EXACT_ATTEMPT: ${arrayKey} is not an array`)
  const rows = []; let depth = 0; let quoted = false; let escaped = false; let objectStart = -1
  for (let index = start + 1; index < text.length; index += 1) {
    const char = text[index]
    if (quoted) { if (escaped) { escaped = false; continue } if (char === '\\') { escaped = true; continue } if (char === '"') quoted = false; continue }
    if (char === '"') { quoted = true; continue }
    if (char === '{') { if (depth === 0) objectStart = index; depth += 1; continue }
    if (char === '}') { depth -= 1; if (depth === 0) rows.push({ path, digest, line: lineAt(text, objectStart), ordinal: rows.length + 1 }); continue }
    if (char === ']' && depth === 0) return rows
  }
  throw new Error(`EXACT_ATTEMPT: ${arrayKey} JSON array is incomplete`)
}

export const createExactSourceSnapshot = ({ readFile, realpath = async path => path } = {}) => {
  if (typeof readFile !== 'function' || typeof realpath !== 'function') throw new Error('EXACT_ATTEMPT: source snapshot requires readFile and realpath')
  const cache = new Map()
  const read = async path => {
    const resolved = key(path)
    if (!cache.has(resolved)) cache.set(resolved, Promise.resolve(readFile(resolved)).then(bytes => Buffer.from(bytes)))
    return cache.get(resolved)
  }
  const exact = async ({ path, digest, label }) => {
    if (typeof path !== 'string' || !SHA.test(digest ?? '')) fail(`${label} coordinate is invalid`)
    const bytes = await read(path)
    if (hash(bytes) !== digest) fail(`${label} bytes drifted`)
    return Object.freeze({ path: key(path), digest, bytes })
  }
  const json = async value => ({ ...value, json: parse(value.bytes, value.path) })
  const coordinate = async path => { const bytes = await read(path); return { path: key(path), digest: hash(bytes), bytes } }
  const boundTrace = async ({ path, digest }) => {
    const result = boundTracePrefix({ bytes: await read(path), digest })
    return result ? { path: key(path), digest, bytes: result.bytes, appended: result.appended } : null
  }
  const readJson = async path => { const value = await coordinate(path); return { ...value, json: parse(value.bytes, value.path) } }
  const noSymlink = async ({ root, path, label }) => {
    const [actualRoot, actualPath] = await Promise.all([realpath(root), realpath(path)])
    if (!contained(actualRoot, actualPath) || actualPath !== key(path)) fail(`${label} escapes snapshot root or is an alias`)
  }
  const snapshot = async ({ identity, binding, approvedLock }) => {
    const proof = binding?.materialization; const receiptProof = proof?.receipt; const manifestProof = proof?.manifest
    if (!proof || !same(manifestProof?.identity, identity) || !same(receiptProof?.identity, identity) || !SHA.test(proof?.approved_manifest_digest ?? '')) fail('materialization proof is required')
    const [lock, bindingManifest, receipt] = await Promise.all([
      json(await exact({ path: approvedLock.path, digest: approvedLock.digest, label: 'approved lock' })),
      json(await exact({ path: manifestProof.path, digest: manifestProof.digest, label: 'derived manifest' })),
      json(await exact({ path: receiptProof.path, digest: receiptProof.digest, label: 'materialization receipt' })),
    ])
    const approvedPath = receipt.json?.approved_manifest?.path
    const approved = await json(await exact({ path: approvedPath, digest: proof.approved_manifest_digest, label: 'approved manifest' }))
    if (approved.json?.schema_version !== 1) {
      if (lock.json?.schema_version === 2 || approved.json?.schema_version !== undefined) fail('approved manifest schema version must be 1')
    } else {
      const schema = validateFrozenManifest({ ...approved.json, manifest_path: approved.path }, { manifestPath: approved.path })
      if (schema.ok !== true) fail(`approved manifest schema is invalid: ${schema.failures.join('; ')}`)
    }
    const value = receipt.json
    if (value?.schema_version !== 1 || value?.issuer !== 'plan-quality-input-materializer' || value?.status !== 'issued' || value?.no_replace !== true || !same(value.identity, identity)
      || value?.approved_lock?.path !== lock.path || value?.approved_lock?.digest !== lock.digest || value?.approved_manifest?.path !== approved.path || value?.approved_manifest?.digest !== approved.digest
      || value?.derived_manifest?.path !== bindingManifest.path) fail('materialization receipt is invalid')
    const snapshotRoot = proof.snapshot_root
    if (typeof snapshotRoot !== 'string') fail('materialization snapshot root is missing')
    if (bindingManifest.json?.manifest_path !== bindingManifest.path || bindingManifest.json?.source_root !== snapshotRoot || bindingManifest.json?.approved_manifest_path !== approved.path || bindingManifest.json?.approved_manifest_digest !== approved.digest || bindingManifest.json?.materialization_receipt !== receipt.path || bindingManifest.json?.materialization_receipt_digest !== receipt.digest || JSON.stringify(withoutDerived(bindingManifest.json)) !== JSON.stringify(withoutDerived(approved.json))) fail('derived manifest metadata is invalid')
    if (approved.json?.feature_id !== identity.case_id || approved.json?.lane !== identity.lane || approved.json?.trial !== identity.trial || !approved.json?.as_of || !approved.json?.qpo_commit) fail('approved manifest identity is invalid')
    const lockLane = lock.json?.cases?.[identity.case_id]?.lanes?.[identity.lane] ?? lock.json
    if (lockLane?.as_of !== approved.json.as_of || lockLane?.qpo_commit !== approved.json.qpo_commit) fail('approved manifest disagrees with lock identity')
    const protectedLane = laneLock(lock.json, identity)
    const lockFamilies = new Set(Object.keys(protectedLane?.families ?? {}))
    const lockArtifacts = artifactLedger({ families: protectedLane?.families, pathField: 'path' }).filter(row => !row.auditOnly)
    const approvedArtifacts = artifactLedger({ families: approved.json.families, sourceRoot: approved.json.source_root, pathField: 'source_path' })
    const approvedLockedArtifacts = approvedArtifacts.filter(row => lockFamilies.has(row.family))
    const manifestOnlyArtifacts = approvedArtifacts.filter(row => !lockFamilies.has(row.family))
    if (!sameLedger(lockArtifacts, approvedLockedArtifacts)) fail('approved lock and manifest artifact ledgers disagree')
    if (manifestOnlyArtifacts.length > 0) {
      const selected = (protectedLane?.manifest_ledger ?? []).filter(row => row?.trial === identity.trial)
      if (selected.length !== 1 || resolve(selected[0].manifest_path) !== approved.path || selected[0].manifest_digest !== approved.digest) fail('manifest-only families are not bound by the approved lock')
    }
    const sourceRows = fileRows(approved.json); const derivedRows = fileRows(bindingManifest.json); const mappings = value.files
    if (!Array.isArray(mappings) || mappings.length === 0 || mappings.length < sourceRows.length || derivedRows.length !== sourceRows.length) fail('materialization mapping is incomplete')
    const originals = new Map(sourceRows.map(row => [key(resolve(approved.json.source_root, row.source_path)), row]))
    const derived = new Map(derivedRows.map(row => [key(resolve(bindingManifest.json.source_root, row.source_path)), row]))
    const seenOriginals = new Set(); const seenMaterialized = new Set(); const materialized = new Map()
    for (const row of mappings) {
      const original = row?.original; const target = row?.materialized
      if (!original?.path || !originals.has(key(original.path))) continue
      const source = originals.get(key(original.path))
      if (!source || seenOriginals.has(key(original.path)) || seenMaterialized.has(key(target?.path)) || original.digest !== source.sha256 || target?.digest !== original.digest) fail('materialization mapping is incomplete, swapped, or changed')
      if (relative(approved.json.source_root, key(original.path)) !== relative(snapshotRoot, key(target.path))) fail('materialization mapping changes the approved artifact coordinate')
      if (!derived.has(key(target.path)) || derived.get(key(target.path)).sha256 !== target.digest) fail('materialization mapping does not match derived manifest')
      await noSymlink({ root: approved.json.source_root, path: original.path, label: 'approved input' })
      await noSymlink({ root: snapshotRoot, path: target.path, label: 'materialized input' })
      const [originalBytes, materializedBytes] = await Promise.all([read(original.path), read(target.path)])
      if (hash(originalBytes) !== original.digest || hash(materializedBytes) !== target.digest || !originalBytes.equals(materializedBytes)) fail('materialized input bytes drifted')
      seenOriginals.add(key(original.path)); seenMaterialized.add(key(target.path)); materialized.set(key(original.path), Object.freeze({ path: key(target.path), digest: target.digest, bytes: materializedBytes }))
    }
    if (seenOriginals.size !== originals.size || seenMaterialized.size !== derived.size) fail('materialization mapping is not one-to-one')
    const protectedRows = mappings.filter(row => !seenOriginals.has(key(row?.original?.path)))
    if (typeof bindingManifest.json?.orchestrator_receipt_path === 'string') {
      const expectedTarget = key(bindingManifest.json.orchestrator_receipt_path)
      const attemptReceipt = binding?.sources?.receipt
      if (key(attemptReceipt?.path ?? '') !== expectedTarget || !SHA.test(attemptReceipt?.digest ?? '')) fail('orchestrator receipt binding provenance is missing')
      const rows = protectedRows.filter(row => key(row?.materialized?.path) === expectedTarget)
      if (rows.length !== 1 || rows[0].original.digest !== rows[0].materialized.digest || rows[0].materialized.digest !== attemptReceipt.digest) fail('orchestrator receipt materialization mapping is incomplete')
      const row = rows[0]; const [original, materialized] = await Promise.all([exact({ path: row.original.path, digest: row.original.digest, label: 'orchestrator receipt input' }), exact({ path: row.materialized.path, digest: row.materialized.digest, label: 'orchestrator receipt snapshot' })])
      if (!original.bytes.equals(materialized.bytes)) fail('orchestrator receipt materialization bytes drifted')
      seenOriginals.add(key(row.original.path)); seenMaterialized.add(key(row.materialized.path))
    }
    if (typeof protectedLane?.knowledge_root === 'string') {
      const knowledgeRows = protectedRows.filter(row => !seenOriginals.has(key(row?.original?.path)))
      if (knowledgeRows.length === 0) fail('knowledge materialization mapping is incomplete')
      const expectedRoot = key(resolve(snapshotRoot, 'knowledge')); const directoryHash = createHash('sha256'); const seenKnowledgeOriginals = new Set(); const seenKnowledgeMaterialized = new Set()
      for (const row of knowledgeRows.toSorted((left, right) => key(left.original.path) < key(right.original.path) ? -1 : key(left.original.path) > key(right.original.path) ? 1 : 0)) {
        const original = row?.original; const target = row?.materialized
        if (!original?.path || !target?.path || !SHA.test(original.digest ?? '') || original.digest !== target.digest || !contained(key(protectedLane.knowledge_root), key(original.path)) || key(target.path) !== key(resolve(expectedRoot, relative(protectedLane.knowledge_root, original.path))) || seenKnowledgeOriginals.has(key(original.path)) || seenKnowledgeMaterialized.has(key(target.path))) fail('knowledge materialization mapping is incomplete, swapped, or changed')
        const [source, materialized] = await Promise.all([exact({ path: original.path, digest: original.digest, label: 'knowledge input' }), exact({ path: target.path, digest: target.digest, label: 'knowledge snapshot' })])
        if (!source.bytes.equals(materialized.bytes)) fail('knowledge materialization bytes drifted')
        directoryHash.update(relative(protectedLane.knowledge_root, original.path)).update('\0').update(source.bytes).update('\0')
        seenKnowledgeOriginals.add(key(original.path)); seenKnowledgeMaterialized.add(key(target.path)); seenOriginals.add(key(original.path)); seenMaterialized.add(key(target.path))
      }
      if (directoryHash.digest('hex') !== protectedLane.knowledge_digest) fail('knowledge materialization ledger digest disagrees with lock')
    }
    if (seenOriginals.size !== mappings.length || seenMaterialized.size !== mappings.length) fail('materialization mapping contains unrecognized protected inputs')
    const auditRows = Object.values(protectedLane?.families ?? {}).flatMap(family => family?.status === 'frozen' ? family.files ?? [] : []).filter(auditOnly)
    const audit = new Map(await Promise.all(auditRows.map(async row => {
      if (typeof protectedLane?.frozen_root !== 'string') fail('audit-only input root is missing')
      await noSymlink({ root: protectedLane.frozen_root, path: row.path, label: 'audit-only input' })
      const value = await exact({ path: row.path, digest: row.sha256, label: 'audit-only input' })
      await noSymlink({ root: protectedLane.frozen_root, path: row.path, label: 'audit-only input' })
      return [value.path, value]
    })))
    return Object.freeze({ lock, approved, derived: bindingManifest, receipt, materialized, audit, readCount: cache.size })
  }
  return Object.freeze({ read, exact, json, coordinate, boundTrace, readJson, snapshot, hash, readCount: () => cache.size })
}
