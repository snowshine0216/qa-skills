import { randomUUID } from 'node:crypto'
import { renameSync } from 'node:fs'
import { lstat, open, readFile, readdir, readlink, rename, rm, symlink, unlink } from 'node:fs/promises'
import { join } from 'node:path'

const JOURNAL = '.evaluation-trace-migration.json'
const BACKUP = /^\.legacy-traces\.[0-9a-f-]+\.backup$/
const PREPARED = /^\.legacy-traces\.[0-9a-f-]+\.link$/
const MANAGED = /^\.artifacts\.[0-9a-f-]+\.published$/
const expectedLink = join('artifacts', 'traces')
const syncDirectory = async root => {
  const handle = await open(root, 'r')
  try { await handle.sync() } finally { await handle.close() }
}
const durableFile = async (path, value) => {
  const handle = await open(path, 'wx', 0o600)
  try { await handle.writeFile(value); await handle.sync() } finally { await handle.close() }
}
const state = async path => {
  try { return await lstat(path) } catch (error) {
    if (error.code === 'ENOENT') return null
    throw error
  }
}
const sameNames = (left, right) => JSON.stringify([...left].toSorted()) === JSON.stringify([...right].toSorted())
const journalPath = outputDir => join(outputDir, JOURNAL)
const readJournal = async outputDir => {
  try {
    const value = JSON.parse(await readFile(journalPath(outputDir), 'utf8'))
    if (value.schema_version !== 1 || !BACKUP.test(value.backup_name)
      || !PREPARED.test(value.prepared_name) || !MANAGED.test(value.target_name)) {
      throw new Error('Evaluation trace migration journal is invalid')
    }
    return value
  } catch (error) {
    if (error.code === 'ENOENT') return null
    throw error
  }
}
const writeJournal = async (outputDir, value) => {
  const temporary = join(outputDir, `.${JOURNAL}.${randomUUID()}.tmp`)
  await durableFile(temporary, `${JSON.stringify(value, null, 2)}\n`)
  await rename(temporary, journalPath(outputDir))
  await syncDirectory(outputDir)
}
const verifyTraceSet = async (outputDir, targetName, expectedNames) => {
  const publicRoot = join(outputDir, 'traces')
  const targetRoot = join(outputDir, targetName, 'traces')
  if (await readlink(publicRoot) !== expectedLink) throw new Error('Evaluation traces compatibility link is invalid')
  const names = await readdir(publicRoot)
  if (!sameNames(names, expectedNames)) throw new Error('Evaluation traces compatibility set is incomplete')
  for (const name of names) {
    if (!(await readFile(join(publicRoot, name))).equals(await readFile(join(targetRoot, name)))) {
      throw new Error(`Evaluation trace compatibility content differs: ${name}`)
    }
  }
}
const finishSwap = async (outputDir, journal, expectedNames) => {
  const traces = join(outputDir, 'traces')
  const backup = join(outputDir, journal.backup_name)
  const prepared = join(outputDir, journal.prepared_name)
  const tracesState = await state(traces)
  const backupState = await state(backup)
  if (tracesState?.isDirectory() && !tracesState.isSymbolicLink()) {
    if (backupState) throw new Error('Evaluation trace migration backup conflicts with the public directory')
    if (!(await state(prepared))?.isSymbolicLink()) throw new Error('Evaluation trace migration prepared link is missing')
    renameSync(traces, backup)
    renameSync(prepared, traces)
  } else if (!tracesState) {
    if (!backupState?.isDirectory() || !(await state(prepared))?.isSymbolicLink()) {
      throw new Error('Evaluation trace migration cannot recover the missing public entry')
    }
    renameSync(prepared, traces)
  } else if (!tracesState.isSymbolicLink() || await readlink(traces) !== expectedLink) {
    throw new Error('Evaluation traces public entry conflicts with migration recovery')
  }
  await syncDirectory(outputDir)
  await verifyTraceSet(outputDir, journal.target_name, expectedNames)
  await rm(backup, { recursive: true, force: true })
  try { await unlink(prepared) } catch (error) { if (error.code !== 'ENOENT') throw error }
  await unlink(journalPath(outputDir))
  await syncDirectory(outputDir)
}

export async function recoverTraceMigration(outputDir) {
  const journal = await readJournal(outputDir)
  if (!journal) return false
  const targetNames = await readdir(join(outputDir, journal.target_name, 'traces'))
  await finishSwap(outputDir, journal, targetNames)
  return true
}

export async function convertTraceDirectory(outputDir, targetName, expectedNames) {
  const traces = join(outputDir, 'traces')
  const entries = await readdir(traces, { withFileTypes: true })
  if (!sameNames(entries.map(entry => entry.name), expectedNames)
    || entries.some(entry => !entry.isFile() && !entry.isSymbolicLink())) {
    throw new Error('Managed evaluation trace directory conflicts with the current generation')
  }
  for (const entry of entries) {
    if (!(await readFile(join(traces, entry.name))).equals(await readFile(join(outputDir, targetName, 'traces', entry.name)))) {
      throw new Error(`Managed evaluation trace content differs: ${entry.name}`)
    }
  }
  const id = randomUUID()
  const journal = Object.freeze({
    schema_version: 1,
    backup_name: `.legacy-traces.${id}.backup`,
    prepared_name: `.legacy-traces.${id}.link`,
    target_name: targetName,
  })
  await symlink(expectedLink, join(outputDir, journal.prepared_name))
  await syncDirectory(outputDir)
  await writeJournal(outputDir, journal)
  await finishSwap(outputDir, journal, expectedNames)
}
