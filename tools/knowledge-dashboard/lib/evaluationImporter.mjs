import { createHash, randomUUID } from 'node:crypto'
import { constants } from 'node:fs'
import { copyFile, lstat, mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises'
import { basename, dirname, join, relative } from 'node:path'

const POLICY = 'legacy-v1/non-xmind-policy'
const RUN_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex')
const readJson = async path => JSON.parse(await readFile(path, 'utf8'))
const exists = async path => { try { await lstat(path); return true } catch (error) { if (error.code === 'ENOENT') return false; throw error } }

const walkFiles = async (root, current = root) => {
  const entries = await readdir(current, { withFileTypes: true })
  const rows = await Promise.all(entries.sort((a, b) => a.name.localeCompare(b.name)).map(async entry => {
    const path = join(current, entry.name)
    if (entry.isSymbolicLink()) throw new Error(`Historical evaluation contains a symlink: ${relative(root, path)}`)
    if (entry.isDirectory()) return walkFiles(root, path)
    if (!entry.isFile()) throw new Error(`Historical evaluation contains an unsupported entry: ${relative(root, path)}`)
    const bytes = await readFile(path)
    return [{ relative_path: relative(root, path), bytes: bytes.length, sha256: sha256(bytes) }]
  }))
  return rows.flat()
}
const validateResult = result => result?.schema_version === 1
  && ['phase0', 'phase45', 'golden', 'all'].includes(result.suite)
  && result.offline === true && Array.isArray(result.suites)
  && Array.isArray(result.mutations) && Array.isArray(result.network_attempts)

const inspectSourceRun = async directory => {
  const name = basename(directory)
  if (!RUN_NAME.test(name)) return { issue: { source_name: name, code: 'INVALID_RUN_ID' } }
  try {
    const bytes = await readFile(join(directory, 'result.json'))
    const result = JSON.parse(bytes.toString('utf8'))
    if (!validateResult(result)) return { issue: { source_name: name, code: 'INVALID_RESULT' } }
    const expected = (await readFile(join(directory, 'result-digest.txt'), 'utf8')).trim().replace(/^sha256:/, '')
    if (expected !== sha256(bytes)) return { issue: { source_name: name, code: 'DIGEST_MISMATCH' } }
    const files = await walkFiles(directory)
    return { run: { source_name: name, run_id: `legacy-v1-${name}`, suite: result.suite, files } }
  } catch (error) {
    return { issue: { source_name: name, code: 'RUN_INVALID', message: error.message } }
  }
}
const sameFiles = async (sourceFiles, target) => {
  const targetFiles = (await walkFiles(target)).filter(file => file.relative_path !== 'import-metadata.json')
  return JSON.stringify(sourceFiles) === JSON.stringify(targetFiles)
}
const copyTree = async (source, target) => {
  const temporary = await mkdtemp(join(dirname(target), `.eval-import-${process.pid}-`))
  try {
    const files = await walkFiles(source)
    await Promise.all(files.map(async file => {
      const destination = join(temporary, file.relative_path)
      await mkdir(dirname(destination), { recursive: true })
      await copyFile(join(source, file.relative_path), destination, constants.COPYFILE_EXCL)
    }))
    await writeFile(join(temporary, 'import-metadata.json'), `${JSON.stringify({ schema_version: 1, imported: true, policy: POLICY }, null, 2)}\n`)
    await rename(temporary, target)
  } catch (error) {
    await rm(temporary, { recursive: true, force: true })
    throw error
  }
}
const importRun = async ({ sourceRoot, destinationRoot, run }) => {
  const target = join(destinationRoot, run.run_id)
  if (await exists(target)) {
    const occupied = await lstat(target)
    if (occupied.isSymbolicLink()) throw new Error(`Import target is a symlink: ${run.run_id}`)
    if (!occupied.isDirectory()) throw new Error(`Import target is not a directory: ${run.run_id}`)
    if (!await sameFiles(run.files, target)) throw new Error(`Import target is occupied and differs: ${run.run_id}`)
    return { ...run, files: run.files.map(({ bytes, ...file }) => ({ ...file, bytes })), status: 'already-present', policy: POLICY }
  }
  await copyTree(join(sourceRoot, run.source_name), target)
  return { ...run, status: 'copied', policy: POLICY }
}
const writeManifest = async (destinationRoot, manifest) => {
  const path = join(destinationRoot, 'import-manifest-legacy-v1.json')
  const temporary = `${path}.${process.pid}.${randomUUID()}.tmp`
  await writeFile(temporary, `${JSON.stringify(manifest, null, 2)}\n`)
  await rename(temporary, path)
}

export async function importHistoricalEvaluations({ sourceRoot, destinationRoot, emptyEvidencePath, now = () => new Date().toISOString() }) {
  const empty = await readJson(emptyEvidencePath)
  if (empty.state !== 'absent' || empty.entry_count !== 0) throw new Error('Historical import requires the recorded empty precondition')
  await mkdir(destinationRoot, { recursive: true })
  const entries = (await readdir(sourceRoot, { withFileTypes: true })).filter(entry => entry.isDirectory())
  const inspected = await Promise.all(entries.map(entry => inspectSourceRun(join(sourceRoot, entry.name))))
  const valid = inspected.flatMap(item => item.run ? [item.run] : []).sort((a, b) => a.run_id.localeCompare(b.run_id))
  const runs = []
  for (const run of valid) runs.push(await importRun({ sourceRoot, destinationRoot, run }))
  const manifest = {
    schema_version: 1, imported_at: now(), source_root: sourceRoot, destination_root: destinationRoot,
    empty_evidence: emptyEvidencePath, policy: POLICY, runs,
    rejected: inspected.flatMap(item => item.issue ? [item.issue] : []).sort((a, b) => a.source_name.localeCompare(b.source_name)),
  }
  await writeManifest(destinationRoot, manifest)
  return manifest
}
