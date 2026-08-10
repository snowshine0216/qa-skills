import { access, cp, lstat, mkdir, readFile, readdir, realpath, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { dirname, join, relative } from 'node:path'
import { createReconciler } from './reconciliation.mjs'
import { createSemanticArchiveReader } from './semanticArchiveReader.mjs'
import { expectedSemanticGroups, validateSemanticGroupRows } from './semanticContract.mjs'

const exists = path => access(path).then(() => true, () => false)
const readJson = path => readFile(path, 'utf8').then(JSON.parse)
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const hashFile = async path => sha(await readFile(path))
const rootFor = (root, identity) => join(root, 'evaluations', identity.case_id, identity.lane, `trial-${identity.trial}`, `attempt-${identity.attempt}`)

const filesBelow = async root => {
  const walk = async path => (await Promise.all((await readdir(path, { withFileTypes: true })).map(async entry => entry.isDirectory() ? walk(join(path, entry.name)) : [join(path, entry.name)]))).flat()
  return walk(root)
}
const hashDirectory = async root => {
  const hash = createHash('sha256')
  for (const path of (await filesBelow(root)).toSorted()) hash.update(relative(root, path)).update('\0').update(await readFile(path)).update('\0')
  return hash.digest('hex')
}
const issued = async (path, value) => {
  await mkdir(dirname(path), { recursive: true }); await writeFile(path, `${JSON.stringify(value, null, 2)}\n`, { flag: 'wx' })
  return { path, digest: await hashFile(path), issued: true }
}
const archiveReader = () => createSemanticArchiveReader({
  fs: { readdir, readFile, lstat, realpath }, hashBytes: sha,
  hashDirectorySnapshot: files => files.toSorted((left, right) => left.relativePath.localeCompare(right.relativePath)).reduce((hash, file) => hash.update(file.relativePath).update('\0').update(file.bytes).update('\0'), createHash('sha256')).digest('hex'),
})
const archiveKey = row => `${row.judge}/${row.run}/${row.destination}`
const groupRows = receipts => [...new Map(receipts.map(row => [archiveKey(row), { row, rows: receipts.filter(other => archiveKey(other) === archiveKey(row)), ids: receipts.filter(other => archiveKey(other) === archiveKey(row)).map(other => other.id).toSorted() }])).values()]
const validateArchives = async ({ reader, receipts, expected }) => {
  if (!Array.isArray(receipts) || receipts.length !== expected.reduce((sum, group) => sum + group.ids.length, 0)) throw new Error('CAMPAIGN_RUNTIME: semantic receipt set is incomplete')
  const actual = groupRows(receipts)
  if (actual.length !== expected.length) throw new Error('CAMPAIGN_RUNTIME: semantic receipt groups are incomplete or extra')
  return Promise.all(expected.map(group => {
    const found = actual.find(item => archiveKey(item.row) === archiveKey(group))
    if (!found || JSON.stringify(found.ids) !== JSON.stringify(group.ids) || !found.ids.every(id => receipts.filter(row => archiveKey(row) === archiveKey(group) && row.id === id).length === 1) || !receipts.filter(row => archiveKey(row) === archiveKey(group)).every(row => row.destination === group.destination && row.judge === group.judge && row.run === group.run && row.role === group.role && JSON.stringify(row.identity) === JSON.stringify(group.identity))) throw new Error('CAMPAIGN_RUNTIME: semantic receipt group contract failed')
    return reader.readSemanticArchive({ destination: group.destination, receipt: found.row, identity: group.identity, judge: group.judge, run: group.run, expectedVerdictIds: group.ids }).then(snapshot => validateSemanticGroupRows({ rows: found.rows, group, snapshot }))
  }))
}

const requestRows = (identity, exact, evaluationRoot, outputRoot) => expectedSemanticGroups({ exact, identity, outputRoot }).map(group => {
  const { judge, run, role } = group
  const root = join(evaluationRoot, 'semantic-inbox', judge, `run-${run}`)
  return { ...group, identity, judge, run, role, root, result: join(root, 'result.json'), manifest: join(root, 'spawn-manifest.json') }
})

const ensureManifest = async (row, exact) => {
  await mkdir(row.root, { recursive: true })
  if (!await exists(row.manifest)) await writeFile(row.manifest, `${JSON.stringify({ schema_version: 1, status: 'pending', role: row.role, identity: row.identity, judge: row.judge, run: row.run, exact_receipt: exact.issued_receipt, output_path: row.result }, null, 2)}\n`, { flag: 'wx' })
  return row.manifest
}

const archiveResult = async ({ row }) => {
  const value = await readJson(row.result)
  const ids = row.ids
  if (value.role !== row.role || JSON.stringify(Object.keys(value.verdicts ?? {}).toSorted()) !== JSON.stringify(ids) || ids.some(id => !['covered', 'missing'].includes(value.verdicts?.[id]))) throw new Error('CAMPAIGN_RUNTIME: semantic judge output contract failed')
  const destination = row.destination
  await mkdir(dirname(destination), { recursive: true }); await cp(row.root, destination, { recursive: true, errorOnExist: true, force: false })
  const digest = await hashDirectory(row.root)
  if (await hashDirectory(destination) !== digest) throw new Error('CAMPAIGN_RUNTIME: semantic archive digest mismatch')
  const artifact = join(destination, 'result.json')
  const artifactDigest = await hashFile(artifact)
  return ids.map(id => ({ schema_version: 1, issuer: 'plan-quality-semantic-archive', status: 'issued', identity: row.identity, judge: row.judge, run: row.run, role: row.role, source: row.root, destination, source_digest: digest, destination_digest: digest, created: true, no_replace: true, receipt: { source: row.root, destination, source_digest: digest, destination_digest: digest, created: true, no_replace: true }, artifact: { path: artifact, digest: artifactDigest }, id, verdict: value.verdicts[id] }))
}

export const createProductionEvaluation = ({ outputRoot, semanticBoundary = async () => {} }) => {
  const canonicalOutputRoot = realpath(outputRoot)
  const semanticEvaluate = async ({ identity, exact }) => {
    const archiveOutputRoot = await canonicalOutputRoot
    const root = rootFor(archiveOutputRoot, identity); const receiptPath = join(root, 'semantic-receipts.json')
    if (await exists(receiptPath)) {
      const reusable = await readJson(receiptPath)
      await validateArchives({ reader: archiveReader(), receipts: reusable.receipts ?? [], expected: expectedSemanticGroups({ exact, identity, outputRoot: archiveOutputRoot }) })
      return { ...reusable, issued_receipt: { path: receiptPath, digest: await hashFile(receiptPath), issued: true } }
    }
    const rows = requestRows(identity, exact, root, archiveOutputRoot)
    const ready = await Promise.all(rows.map(requireResult)); const pending = rows.filter((_row, index) => !ready[index])
    if (pending.length) return { pending: true, spawn_manifests: await Promise.all(pending.map(row => ensureManifest(row, exact))) }
    await semanticBoundary({ identity, exact })
    const receipts = (await Promise.all(rows.map(row => archiveResult({ row })))).flat()
    const value = { archives: receipts.map(({ artifact: _artifact, id: _id, verdict: _verdict, ...archive }) => archive), receipts }
    return { ...value, issued_receipt: await issued(receiptPath, value) }
  }
  const reconcile = async ({ identity, exact, semantic }) => {
    const archiveOutputRoot = await canonicalOutputRoot
    const root = rootFor(archiveOutputRoot, identity)
    const reader = archiveReader(); const cache = new Map(); const expected = expectedSemanticGroups({ exact, identity, outputRoot: archiveOutputRoot })
    const snapshots = await validateArchives({ reader, receipts: semantic.receipts ?? [], expected })
    const service = createReconciler({
      readExactReceipt: async () => readJson(exact.issued_receipt.path),
      readSemanticArchive: async query => {
        const group = expected.find(item => item.judge === query.judge && item.run === query.run && item.ids.includes(query.id))
        if (!group) return null
        const key = archiveKey(group)
        if (!cache.has(key)) cache.set(key, Promise.resolve(snapshots.find(snapshot => snapshot.receipt.destination === group.destination)))
        return cache.get(key)
      },
    })
    const result = await service.reconcile({ identity, exact_receipt: exact.issued_receipt })
    const reconciliation = await issued(join(root, 'reconciliation.json'), result)
    await issued(join(root, 'issued-receipts.json'), { exact: exact.issued_receipt, semantic: semantic.issued_receipt, reconciliation })
    return result
  }
  return Object.freeze({ semanticEvaluate, reconcile })
}

const requireResult = row => Boolean(row.role) && access(row.result).then(() => true, () => false)
