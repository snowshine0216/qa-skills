import { dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { portableCorpusRoot } from './portableFrozenCorpus.mjs'
import { assertProjectedCampaign } from './campaignCorpusContract.mjs'
import { validateFrozenManifest } from '../../../../scripts/lib/frozenEvidence/manifestSchema.mjs'
import { resolveDesignEvidence } from '../../../../scripts/lib/frozenEvidence/designEvidencePolicy.mjs'

const SHA = /^[0-9a-f]{64}$/
const FAMILIES = Object.freeze(['jira', 'github', 'confluence', 'figma', 'wiki_knowledge', 'capability', 'knowledge_pack', 'deep_research', 'supplemental_research', 'xf_knowledge'])
const fail = message => { throw new Error(`CAMPAIGN_CORPUS_PUBLICATION: ${message}`) }
const contained = (root, path) => { const child = relative(resolve(root), resolve(path)); return child !== '' && !child.startsWith('..') && !child.startsWith('/') }
const canonical = value => Buffer.from(`${JSON.stringify(value, null, 2)}\n`)
const safeRelative = value => typeof value === 'string' && !isAbsolute(value) && value.split('/').every(part => part && part !== '.' && part !== '..')
const forbidden = value => /(?:provider-response|raw-provider|answer(?:[_-]?(?:sets?|key))?|golden|defect[_-]?oracle|secret|credential|password|(?:access|api)[_-]?token|cookie|webhook)/i.test(value)
const inlineCredentials = /\bwith credentials\s+`[^`\r\n]+`\s*\/\s*`[^`\r\n]+`/gi
const redactPublicationText = value => value.replace(inlineCredentials, 'with credentials supplied out-of-band')
const forbiddenText = value => /(?:-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|\bBearer\s+[A-Za-z0-9._~+/=-]{16,}|(?:access|api)[_-]?token\s*[:=]\s*["']?[A-Za-z0-9._~+/=-]{16,}|\b(?:answer(?:[_-]?(?:sets?|key))?|golden[_-]?answer|expected[_-]?scenario)\s*[:=]|https:\/\/hooks\.(?:slack|office)\.com\/)/i.test(value)
const filesFor = record => record?.status === 'frozen' ? (record.files ?? record.primary ? record.files ?? [record.primary] : []) : []
const normalPath = ({ stagingRoot, path }) => {
  const coordinate = typeof path === 'string' ? relative(resolve(stagingRoot), resolve(path)) : ''
  if (typeof path !== 'string' || !isAbsolute(path) || !contained(stagingRoot, path) || forbidden(coordinate)) fail('source path is outside staging or forbidden')
  return resolve(path)
}
const digestOk = row => SHA.test(row?.sha256 ?? '') && Number.isInteger(row?.byte_size) && row.byte_size >= 0
const lanePairs = ({ campaign, stagingLock }) => {
  if (stagingLock?.schema_version !== 1 || stagingLock?.campaign_id !== campaign?.id || !Array.isArray(campaign?.cases) || !Array.isArray(campaign?.lanes)) fail('staging lock or campaign is invalid')
  const expected = campaign.cases.flatMap(caseId => campaign.lanes.map(lane => `${caseId}/${lane}`))
  const actual = Object.entries(stagingLock.cases ?? {}).flatMap(([caseId, record]) => Object.entries(record?.lanes ?? {}).map(([lane, value]) => ({ caseId, lane, value })))
  if (!expected.length || actual.length !== expected.length || new Set(actual.map(row => `${row.caseId}/${row.lane}`)).size !== expected.length || !expected.every(key => actual.some(row => `${row.caseId}/${row.lane}` === key))) fail('campaign lane staging input is incomplete')
  return actual
}
const assertLane = ({ campaign, stagingRoot, caseId, lane, value }) => {
  const expectedDesign = resolveDesignEvidence({ lane, laneContract: campaign.laneContracts?.[lane] })
  if (value?.case_id !== caseId || value?.lane !== lane || value?.design_evidence !== expectedDesign || typeof value?.knowledge_root !== 'string' || !Array.isArray(value?.manifest_ledger) || !FAMILIES.every(name => value?.families?.[name])) fail(`lane is incomplete or has invalid design evidence: ${caseId}/${lane}`)
  normalPath({ stagingRoot, path: value.knowledge_root })
  for (const family of FAMILIES) for (const file of filesFor(value.families[family])) if (!digestOk(file)) fail(`family file is unbound: ${family}`)
}
const trustedPath = async ({ fs, stagingRoot, path }) => {
  const root = resolve(stagingRoot); const target = resolve(path); const parts = relative(root, target).split('/').filter(Boolean)
  if (target !== root && !contained(root, target)) fail(`source escapes staging: ${path}`)
  let current = root
  for (const part of parts) { current = join(current, part); const info = await fs.lstat(current).catch(() => fail(`source is missing: ${current}`)); if (info.isSymbolicLink()) fail(`symlink is forbidden: ${current}`) }
  const [canonicalRoot, canonicalTarget] = await Promise.all([fs.realpath(root), fs.realpath(target)])
  if (canonicalTarget !== canonicalRoot && !contained(canonicalRoot, canonicalTarget)) fail(`source canonical path escapes staging: ${path}`)
}
const fileBytes = async ({ fs, hashBytes, stagingRoot, path, expected }) => {
  await trustedPath({ fs, stagingRoot, path })
  const info = await fs.lstat(path).catch(() => fail(`source is missing: ${path}`))
  if (info.isSymbolicLink() || !info.isFile()) fail(`source is not a regular file: ${path}`)
  const bytes = await fs.readFile(path)
  await trustedPath({ fs, stagingRoot, path })
  if (expected && (expected.sha256 !== hashBytes(bytes) || (Number.isInteger(expected.byte_size) && expected.byte_size !== bytes.length))) fail(`source drift: ${path}`)
  return bytes
}
const tree = async ({ fs, root }) => {
  const info = await fs.lstat(root).catch(() => fail(`directory is missing: ${root}`))
  if (info.isSymbolicLink() || !info.isDirectory()) fail(`directory is unsafe: ${root}`)
  const walk = async path => (await Promise.all((await fs.readdir(path, { withFileTypes: true })).map(async entry => {
    const child = join(path, entry.name)
    if (entry.isSymbolicLink()) fail(`symlink is forbidden: ${child}`)
    return entry.isDirectory() ? walk(child) : entry.isFile() ? [child] : fail(`unsupported source entry: ${child}`)
  }))).flat()
  return walk(root)
}
const targetFor = ({ stagingRoot, caseId, lane, path }) => resolve(path) === resolve(join(stagingRoot, 'frozen-inputs', caseId, lane, 'lane-lock.json'))
  ? `${caseId}/${lane}/ledger/lane-lock.json`
  : `${caseId}/${lane}/source/${relative(join(stagingRoot, 'frozen-inputs', caseId, lane), path)}`
const checkedTarget = ({ stagingRoot, caseId, lane, path }) => {
  const target = targetFor({ stagingRoot, caseId, lane, path })
  if (!safeRelative(target) || target.includes('provider-response')) fail('projection coordinate is unsafe or provider raw')
  return target
}
const projectedFile = ({ files, stagingRoot, caseId, lane, path }) => files.get(checkedTarget({ stagingRoot, caseId, lane, path }))
const projectedDigest = ({ files, hashBytes, stagingRoot, caseId, lane, file }) => {
  const path = normalPath({ stagingRoot, path: file.path })
  return hashBytes(projectedFile({ files, stagingRoot, caseId, lane, path }))
}
const figmaNotApplicableReason = ({ campaign, caseId }) => campaign.designSources?.[caseId]?.figma_not_applicable_reason ?? null
const rewriteFamily = ({ files, hashBytes, stagingRoot, root, caseId, lane, record }) => {
  if (record?.status !== 'frozen') return structuredClone(record)
  const { primary: _legacyPrimary, files: _legacyFiles, ...metadata } = structuredClone(record)
  return { ...metadata, files: filesFor(record).map(file => {
  const path = normalPath({ stagingRoot, path: file.path }); const bytes = projectedFile({ files, stagingRoot, caseId, lane, path })
  return { ...file, path: `${root}/${checkedTarget({ stagingRoot, caseId, lane, path })}`, sha256: hashBytes(bytes), byte_size: bytes.length }
  }) }
}
const manifestFiles = record => (record?.files ?? []).filter(file => file?.generator_visible !== false && file?.audit_only !== true)
const rewriteManifest = ({ campaign, files, hashBytes, stagingRoot, root, caseId, lane, manifestPath, bytes }) => {
  let manifest; try { manifest = JSON.parse(bytes) } catch { fail(`manifest is not JSON: ${manifestPath}`) }
  const sourceRoot = dirname(manifestPath)
  const reason = figmaNotApplicableReason({ campaign, caseId })
  const families = Object.fromEntries(Object.entries(manifest.families ?? {}).map(([name, record]) => [name, record?.status !== 'frozen'
    ? (name === 'figma' && record?.status === 'not_applicable' && reason ? { ...record, reason } : record)
    : ({ ...record, files: manifestFiles(record).map(file => {
    const path = normalPath({ stagingRoot, path: resolve(sourceRoot, file.source_path) }); const projected = projectedFile({ files, stagingRoot, caseId, lane, path })
    return { ...file, source_path: relative(dirname(checkedTarget({ stagingRoot, caseId, lane, path: manifestPath })), checkedTarget({ stagingRoot, caseId, lane, path })), sha256: hashBytes(projected), byte_size: projected.length }
  }) })]))
  return canonical({ ...manifest, manifest_path: `${root}/${checkedTarget({ stagingRoot, caseId, lane, path: manifestPath })}`, source_root: `${root}/${caseId}/${lane}/source`, families })
}
const manifestSources = ({ manifestPath, bytes }) => {
  let manifest; try { manifest = JSON.parse(bytes) } catch { fail(`manifest is not JSON: ${manifestPath}`) }
  const schema = validateFrozenManifest(manifest, { manifestPath })
  if (schema.ok !== true) fail(`manifest schema is invalid: ${manifestPath}: ${schema.failures.join('; ')}`)
  return Object.values(manifest.families ?? {}).flatMap(record => record?.status === 'frozen' ? manifestFiles(record).map(file => ({ path: resolve(dirname(manifestPath), file.source_path), expected: file })) : [])
}
const addFile = async ({ files, fs, hashBytes, stagingRoot, root, caseId, lane, path, expected, rewrite }) => {
  const source = normalPath({ stagingRoot, path }); const target = checkedTarget({ stagingRoot, caseId, lane, path: source }); const bytes = await fileBytes({ fs, hashBytes, stagingRoot, path: source, expected })
  const projected = rewrite ? rewrite(bytes) : rewriteArtifact({ bytes, stagingRoot, root, caseId, lane, path: source })
  files.set(target, projected)
  return { source, target, bytes: projected }
}
const coordinateField = key => typeof key === 'string' && /(?:^|_)(?:paths?|roots?)$/.test(key)
const portableValue = ({ value, stagingRoot, root, caseId, lane, key = null }) => {
  if (Array.isArray(value)) return value.map(child => portableValue({ value: child, stagingRoot, root, caseId, lane, key }))
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([childKey, child]) => [childKey, portableValue({ value: child, stagingRoot, root, caseId, lane, key: childKey })]))
  if (typeof value === 'string' && forbiddenText(value)) fail('projection contains credential- or answer-like text')
  if (typeof value !== 'string' || !isAbsolute(value) || !coordinateField(key)) return value
  if (!contained(stagingRoot, value)) fail(`projection contains an absolute path outside staging: ${value}`)
  if (value === join(stagingRoot, 'frozen-inputs', caseId, lane, 'lane-lock.json')) return `${root}/${caseId}/${lane}/ledger/lane-lock.json`
  return `${root}/${checkedTarget({ stagingRoot, caseId, lane, path: value })}`
}
const rewriteArtifact = ({ bytes, stagingRoot, root, caseId, lane, path }) => {
  const text = redactPublicationText(Buffer.from(bytes).toString('utf8'))
  if (forbiddenText(text)) fail(`projection contains credential- or answer-like text: ${path}`)
  try { return canonical(portableValue({ value: JSON.parse(text), stagingRoot, root, caseId, lane })) } catch (error) { if (String(error?.message ?? error).includes('CAMPAIGN_CORPUS_PUBLICATION')) throw error; return Buffer.from(text) }
}
const receiptSourcePath = path => path.replace(/\.(?:dispatch-receipt|output-attestation)\.json$/, '')
const rewriteReceipt = ({ bytes, hashBytes, files, path, stagingRoot, root, caseId, lane }) => {
  let value; try { value = JSON.parse(bytes) } catch { fail('capture receipt is not JSON') }
  const sourcePath = receiptSourcePath(path); const projected = projectedFile({ files, stagingRoot, caseId, lane, path: sourcePath })
  if (!projected) fail('capture receipt has no projected output')
  return canonical({
    schema_version: 2,
    kind: 'qpo-portable-publication-receipt',
    source_receipt_digest: hashBytes(bytes),
    source_output_digest: value.digest ?? value.output_digest ?? null,
    projected_output: { path: `${root}/${checkedTarget({ stagingRoot, caseId, lane, path: sourcePath })}`, sha256: hashBytes(projected), byte_size: projected.length },
    runtime_attestation: Object.fromEntries(['runtime', 'agent_id', 'agent_type', 'model', 'model_source', 'profile_digest', 'dispatched_at', 'issuer', 'status', 'no_replace'].filter(key => value[key] !== undefined).map(key => [key, value[key]])),
  })
}
const addReceiptSidecars = async ({ files, fs, hashBytes, stagingRoot, root, caseId, lane, path }) => {
  for (const suffix of ['.dispatch-receipt.json', '.output-attestation.json']) {
    const sidecar = `${path}${suffix}`
    const exists = await fs.lstat(sidecar).then(info => info.isFile() && !info.isSymbolicLink(), error => error?.code === 'ENOENT' ? false : Promise.reject(error))
    if (exists) await addFile({ files, fs, hashBytes, stagingRoot, root, caseId, lane, path: sidecar, rewrite: bytes => rewriteReceipt({ bytes, hashBytes, files, path: sidecar, stagingRoot, root, caseId, lane }) })
  }
}
const laneProjection = async ({ campaign, fs, hashBytes, stagingRoot, root, caseId, lane, value, files }) => {
  assertLane({ campaign, stagingRoot, caseId, lane, value })
  for (const family of FAMILIES) for (const file of filesFor(value.families[family])) {
    await addFile({ files, fs, hashBytes, stagingRoot, root, caseId, lane, path: file.path, expected: file })
    await addReceiptSidecars({ files, fs, hashBytes, stagingRoot, root, caseId, lane, path: file.path })
  }
  const knowledgeRoot = normalPath({ stagingRoot, path: value.knowledge_root })
  await trustedPath({ fs, stagingRoot, path: knowledgeRoot })
  for (const path of await tree({ fs, root: knowledgeRoot })) await addFile({ files, fs, hashBytes, stagingRoot, root, caseId, lane, path })
  const manifests = []
  for (const row of value.manifest_ledger) {
    if (!Number.isInteger(row?.trial) || row.trial < 1 || !SHA.test(row?.manifest_digest ?? '')) fail('manifest ledger is invalid')
    const manifestPath = normalPath({ stagingRoot, path: row.manifest_path })
    const manifestBytes = await fileBytes({ fs, hashBytes, stagingRoot, path: manifestPath, expected: { sha256: row.manifest_digest } })
    for (const source of manifestSources({ manifestPath, bytes: manifestBytes })) await addFile({ files, fs, hashBytes, stagingRoot, root, caseId, lane, path: source.path, expected: source.expected })
    const result = await addFile({ files, fs, hashBytes, stagingRoot, root, caseId, lane, path: row.manifest_path, expected: { sha256: row.manifest_digest }, rewrite: bytes => rewriteManifest({ campaign, files, hashBytes, stagingRoot, root, caseId, lane, manifestPath: row.manifest_path, bytes }) })
    manifests.push({ ...row, manifest_path: `${root}/${result.target}`, manifest_digest: hashBytes(result.bytes) })
  }
  const families = Object.fromEntries(FAMILIES.map(name => [name, rewriteFamily({ files, hashBytes, stagingRoot, root, caseId, lane, record: value.families[name] })]))
  const reason = figmaNotApplicableReason({ campaign, caseId })
  if (families.figma?.status === 'not_applicable' && reason) families.figma = { ...families.figma, reason }
  const knowledgePrefix = checkedTarget({ stagingRoot, caseId, lane, path: knowledgeRoot })
  const knowledgeRows = [...files.entries()].filter(([path]) => path.startsWith(`${knowledgePrefix}/`)).sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0)
  const knowledgeDigest = hashBytes(Buffer.concat(knowledgeRows.flatMap(([path, bytes]) => [Buffer.from(relative(knowledgePrefix, path)), Buffer.from('\0'), bytes, Buffer.from('\0')])))
  const figmaDigests = (value.figma?.digests ?? []).map(digest => {
    const source = filesFor(value.families.figma).find(file => file.sha256 === digest)
    return source ? projectedDigest({ files, hashBytes, stagingRoot, caseId, lane, file: source }) : digest
  })
  const projected = { ...structuredClone(value), frozen_root: root, knowledge_root: `${root}/${knowledgePrefix}`, knowledge_digest: knowledgeDigest, families, figma: { ...(value.figma ?? {}), digests: figmaDigests }, manifest_ledger: manifests }
  const laneLockPath = join(stagingRoot, 'frozen-inputs', caseId, lane, 'lane-lock.json')
  files.set(`${caseId}/${lane}/ledger/lane-lock.json`, canonical(projected))
  await addReceiptSidecars({ files, fs, hashBytes, stagingRoot, root, caseId, lane, path: laneLockPath })
  return projected
}
const ledger = ({ root, files, hashBytes }) => [...files.entries()].sort(([left], [right]) => left.localeCompare(right)).map(([path, bytes]) => ({ path: `${root}/${path}`, sha256: hashBytes(bytes), byte_size: bytes.length }))
const digest = ({ hashBytes, files }) => hashBytes(Buffer.concat([...files.entries()].sort(([left], [right]) => left.localeCompare(right)).flatMap(([path, bytes]) => [Buffer.from(path), Buffer.from('\0'), bytes, Buffer.from('\0')])))


export const publishCampaignFrozenCorpus = async ({ fs, hashBytes, repositoryRoot, campaign, stagingRoot, stagingLock, portableCorpus }) => {
  if (!fs || !['lstat', 'readFile', 'readdir', 'realpath'].every(name => typeof fs[name] === 'function') || typeof hashBytes !== 'function' || typeof portableCorpus?.publish !== 'function' || typeof repositoryRoot !== 'string') fail('trusted filesystem, digest, repository, and corpus boundaries are required')
  const root = portableCorpusRoot(campaign?.id); const pairs = lanePairs({ campaign, stagingLock }); const files = new Map()
  const lanes = await Promise.all(pairs.map(async ({ caseId, lane, value }) => ({ caseId, lane, value: await laneProjection({ campaign, fs, hashBytes, stagingRoot, root, caseId, lane, value, files }) })))
  const cases = Object.fromEntries(campaign.cases.map(caseId => [caseId, { lanes: Object.fromEntries(lanes.filter(row => row.caseId === caseId).map(row => [row.lane, row.value])) }]))
  const lock = { schema_version: 2, kind: 'qpo-portable-frozen-input-lock', campaign_id: campaign.id, frozen_root: root, cases, files: ledger({ root, files, hashBytes }), corpus_tree_digest: digest({ hashBytes, files }) }
  assertProjectedCampaign({ campaign, lanes, files, hashBytes, root })
  const published = await portableCorpus.publish({ repositoryRoot, campaignId: campaign.id, destination: resolve(repositoryRoot, root), files: Object.fromEntries(files) })
  return Object.freeze({ lock: Object.freeze(lock), published })
}
