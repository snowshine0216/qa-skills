import { randomUUID } from 'node:crypto'
import { renameSync } from 'node:fs'
import { lstat, open, readFile, readdir, readlink, rename, rm, symlink, unlink } from 'node:fs/promises'
import { join } from 'node:path'

const JOURNAL = '.evaluation-trace-migration.json'
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}'
const BACKUP = new RegExp(`^\\.legacy-traces\\.(${UUID})\\.backup$`)
const PREPARED = new RegExp(`^\\.legacy-traces\\.(${UUID})\\.link$`)
const MANAGED = new RegExp(`^\\.artifacts\\.${UUID}\\.published$`)
const TRACE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*\.json$/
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
    const backup = BACKUP.exec(value.backup_name)
    const prepared = PREPARED.exec(value.prepared_name)
    if (value.schema_version !== 1 || !backup || !prepared
      || backup[1] !== prepared[1] || !MANAGED.test(value.target_name)) {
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
const readTraceSet = async (root, label, allowSymlinks = false) => {
  const rootState = await state(root)
  if (!rootState?.isDirectory() || rootState.isSymbolicLink()) {
    throw new Error(`Evaluation ${label} trace directory is invalid`)
  }
  const entries = await readdir(root, { withFileTypes: true })
  if (entries.some(entry => !TRACE_NAME.test(entry.name)
    || (!entry.isFile() && !(allowSymlinks && entry.isSymbolicLink())))) {
    throw new Error(`Evaluation ${label} trace set is invalid`)
  }
  const files = await Promise.all(entries.map(async entry => Object.freeze({
    name: entry.name, body: await readFile(join(root, entry.name)),
  })))
  return Object.freeze(files.toSorted((left, right) => left.name.localeCompare(right.name)))
}
const assertSameTraceSet = (candidate, target, label) => {
  if (!sameNames(candidate.map(file => file.name), target.map(file => file.name))) {
    throw new Error(`Evaluation ${label} trace set conflicts with the managed target`)
  }
  for (let index = 0; index < candidate.length; index += 1) {
    if (!candidate[index].body.equals(target[index].body)) {
      throw new Error(`Evaluation ${label} trace content conflicts with the managed target: ${candidate[index].name}`)
    }
  }
}
const validatePrepared = async (prepared, preparedState) => {
  if (!preparedState?.isSymbolicLink()) throw new Error('Evaluation trace migration prepared link is missing')
  if (await readlink(prepared) !== expectedLink) throw new Error('Evaluation trace migration prepared link target is invalid')
}
const validateTarget = async (outputDir, journal) => {
  const artifacts = join(outputDir, 'artifacts')
  const artifactsState = await state(artifacts)
  if (!artifactsState?.isSymbolicLink()) throw new Error('Evaluation artifacts current target is invalid')
  if (await readlink(artifacts) !== journal.target_name) {
    throw new Error('Evaluation trace migration journal target is not the current artifacts target')
  }
  const target = join(outputDir, journal.target_name)
  const targetState = await state(target)
  if (!targetState?.isDirectory() || targetState.isSymbolicLink()) {
    throw new Error('Evaluation trace migration managed target is invalid')
  }
  return readTraceSet(join(target, 'traces'), 'managed target')
}
const validateSwap = async (outputDir, journal, expectedNames) => {
  const traces = join(outputDir, 'traces')
  const backup = join(outputDir, journal.backup_name)
  const prepared = join(outputDir, journal.prepared_name)
  const targetSet = await validateTarget(outputDir, journal)
  if (expectedNames && !sameNames(targetSet.map(file => file.name), expectedNames)) {
    throw new Error('Evaluation trace migration target set changed before recovery')
  }
  const tracesState = await state(traces)
  const backupState = await state(backup)
  const preparedState = await state(prepared)
  if (tracesState?.isDirectory() && !tracesState.isSymbolicLink()) {
    if (backupState) throw new Error('Evaluation trace migration backup conflicts with the public directory')
    await validatePrepared(prepared, preparedState)
    assertSameTraceSet(await readTraceSet(traces, 'public', true), targetSet, 'public')
    return Object.freeze({ mode: 'directory', targetSet })
  }
  if (!tracesState) {
    await validatePrepared(prepared, preparedState)
    assertSameTraceSet(await readTraceSet(backup, 'backup', true), targetSet, 'backup')
    return Object.freeze({ mode: 'missing', targetSet })
  }
  if (!tracesState.isSymbolicLink() || await readlink(traces) !== expectedLink) {
    throw new Error('Evaluation traces public entry conflicts with migration recovery')
  }
  if (preparedState) await validatePrepared(prepared, preparedState)
  if (backupState) assertSameTraceSet(await readTraceSet(backup, 'backup', true), targetSet, 'backup')
  return Object.freeze({ mode: 'linked', targetSet })
}
const verifyTraceSet = async (outputDir, targetName, targetSet) => {
  const publicRoot = join(outputDir, 'traces')
  const targetRoot = join(outputDir, targetName, 'traces')
  if (await readlink(publicRoot) !== expectedLink) throw new Error('Evaluation traces compatibility link is invalid')
  assertSameTraceSet(await readTraceSet(targetRoot, 'managed target'), targetSet, 'managed target')
  const publicSet = await Promise.all(targetSet.map(async file => Object.freeze({
    name: file.name, body: await readFile(join(publicRoot, file.name)),
  })))
  assertSameTraceSet(publicSet, targetSet, 'public')
}
const finishSwap = async (outputDir, journal, expectedNames) => {
  const traces = join(outputDir, 'traces')
  const backup = join(outputDir, journal.backup_name)
  const prepared = join(outputDir, journal.prepared_name)
  const validated = await validateSwap(outputDir, journal, expectedNames)
  if (validated.mode === 'directory') {
    renameSync(traces, backup)
    renameSync(prepared, traces)
  } else if (validated.mode === 'missing') {
    renameSync(prepared, traces)
  }
  await syncDirectory(outputDir)
  await verifyTraceSet(outputDir, journal.target_name, validated.targetSet)
  await rm(backup, { recursive: true, force: true })
  try { await unlink(prepared) } catch (error) { if (error.code !== 'ENOENT') throw error }
  await unlink(journalPath(outputDir))
  await syncDirectory(outputDir)
}

export async function recoverTraceMigration(outputDir) {
  const journal = await readJournal(outputDir)
  if (!journal) return false
  await finishSwap(outputDir, journal)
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
