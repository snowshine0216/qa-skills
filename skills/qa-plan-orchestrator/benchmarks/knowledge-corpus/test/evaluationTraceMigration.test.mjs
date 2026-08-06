import { access, lstat, mkdir, mkdtemp, readFile, readdir, rename, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { recoverTraceMigration } from '../lib/evaluationTraceMigration.mjs'

const CURRENT_ID = '11111111-1111-4111-8111-111111111111'
const STALE_ID = '22222222-2222-4222-8222-222222222222'
const OTHER_ID = '33333333-3333-4333-8333-333333333333'
const CURRENT_TARGET = `.artifacts.${CURRENT_ID}.published`
const TRACE = 'P0-status-single.json'
const CANONICAL = '{"source":"managed"}\n'
const CONFLICTING = '{"source":"conflicting"}\n'
const outputs = []

const writeTraceDirectory = async (path, value = CANONICAL) => {
  await mkdir(path, { recursive: true })
  await writeFile(resolve(path, TRACE), value)
}
const createManagedOutput = async () => {
  const output = await mkdtemp(resolve(tmpdir(), 'evaluation-trace-recovery-'))
  outputs.push(output)
  await writeTraceDirectory(resolve(output, CURRENT_TARGET, 'traces'))
  await symlink(CURRENT_TARGET, resolve(output, 'artifacts'))
  await writeTraceDirectory(resolve(output, 'traces'))
  return output
}
const namesFor = (backupId = CURRENT_ID, preparedId = backupId) => ({
  backupName: `.legacy-traces.${backupId}.backup`,
  preparedName: `.legacy-traces.${preparedId}.link`,
})
const installJournal = async (output, {
  backupId = CURRENT_ID, preparedId = backupId, targetName = CURRENT_TARGET,
  preparedTarget = 'artifacts/traces',
} = {}) => {
  const { backupName, preparedName } = namesFor(backupId, preparedId)
  await symlink(preparedTarget, resolve(output, preparedName))
  await writeFile(resolve(output, '.evaluation-trace-migration.json'), `${JSON.stringify({
    schema_version: 1, backup_name: backupName, prepared_name: preparedName, target_name: targetName,
  })}\n`)
  return { backupName, preparedName }
}
const directorySnapshot = async path => {
  const metadata = await lstat(path)
  const names = await readdir(path)
  return { inode: metadata.ino, directory: metadata.isDirectory(), names, body: await readFile(resolve(path, TRACE), 'utf8') }
}
const expectMissing = path => expect(access(path)).rejects.toMatchObject({ code: 'ENOENT' })

afterEach(async () => {
  await Promise.all(outputs.splice(0).map(output => rm(output, { recursive: true, force: true })))
})

describe('evaluation trace migration recovery validation', () => {
  it('rejects a wrong prepared link target without mutating the public trace directory', async () => {
    const output = await createManagedOutput()
    const before = await directorySnapshot(resolve(output, 'traces'))
    await installJournal(output, { preparedTarget: 'wrong/traces' })

    await expect(recoverTraceMigration(output)).rejects.toThrow(/prepared.*target/i)

    expect(await directorySnapshot(resolve(output, 'traces'))).toEqual(before)
  })

  it('rejects a stale journal target without mutating the public trace directory', async () => {
    const output = await createManagedOutput()
    const staleTarget = `.artifacts.${STALE_ID}.published`
    await writeTraceDirectory(resolve(output, staleTarget, 'traces'))
    const before = await directorySnapshot(resolve(output, 'traces'))
    await installJournal(output, { targetName: staleTarget })

    await expect(recoverTraceMigration(output)).rejects.toThrow(/journal.*target|current.*target/i)

    expect(await directorySnapshot(resolve(output, 'traces'))).toEqual(before)
  })

  it('rejects journal backup and prepared names with different UUIDs without public mutation', async () => {
    const output = await createManagedOutput()
    const before = await directorySnapshot(resolve(output, 'traces'))
    await installJournal(output, { preparedId: OTHER_ID })

    await expect(recoverTraceMigration(output)).rejects.toThrow(/journal.*invalid|identit/i)

    expect(await directorySnapshot(resolve(output, 'traces'))).toEqual(before)
  })

  it('rejects a conflicting public trace directory before preserving or replacing it', async () => {
    const output = await createManagedOutput()
    await writeFile(resolve(output, 'traces', TRACE), CONFLICTING)
    const before = await directorySnapshot(resolve(output, 'traces'))
    const { backupName } = await installJournal(output)

    await expect(recoverTraceMigration(output)).rejects.toThrow(/public.*conflict|trace.*content/i)

    expect(await directorySnapshot(resolve(output, 'traces'))).toEqual(before)
    await expectMissing(resolve(output, backupName))
  })

  it('rejects a conflicting preserved backup before recreating a missing public entry', async () => {
    const output = await createManagedOutput()
    const { backupName } = namesFor()
    await rename(resolve(output, 'traces'), resolve(output, backupName))
    await writeFile(resolve(output, backupName, TRACE), CONFLICTING)
    const before = await directorySnapshot(resolve(output, backupName))
    await installJournal(output)

    await expect(recoverTraceMigration(output)).rejects.toThrow(/backup.*conflict|trace.*content/i)

    await expectMissing(resolve(output, 'traces'))
    expect(await directorySnapshot(resolve(output, backupName))).toEqual(before)
  })

  it('recovers a validated normal public directory', async () => {
    const output = await createManagedOutput()
    const { backupName, preparedName } = await installJournal(output)

    await expect(recoverTraceMigration(output)).resolves.toBe(true)

    expect((await lstat(resolve(output, 'traces'))).isSymbolicLink()).toBe(true)
    expect(await readFile(resolve(output, 'traces', TRACE), 'utf8')).toBe(CANONICAL)
    await Promise.all([backupName, preparedName, '.evaluation-trace-migration.json']
      .map(name => expectMissing(resolve(output, name))))
  })

  it('recovers a validated missing public entry from its preserved backup', async () => {
    const output = await createManagedOutput()
    const { backupName } = namesFor()
    await rename(resolve(output, 'traces'), resolve(output, backupName))
    const { preparedName } = await installJournal(output)

    await expect(recoverTraceMigration(output)).resolves.toBe(true)

    expect((await lstat(resolve(output, 'traces'))).isSymbolicLink()).toBe(true)
    expect(await readFile(resolve(output, 'traces', TRACE), 'utf8')).toBe(CANONICAL)
    await Promise.all([backupName, preparedName, '.evaluation-trace-migration.json']
      .map(name => expectMissing(resolve(output, name))))
  })
})
