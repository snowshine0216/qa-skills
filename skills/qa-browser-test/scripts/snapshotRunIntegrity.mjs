#!/usr/bin/env node
import { createHash } from 'node:crypto'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { writeJsonAtomic } from '../../../lib/json-io.mjs'

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')

async function filesUnder(dir) {
  const entries = await readdir(dir, { withFileTypes: true })
  const rows = await Promise.all(entries.sort((a, b) => a.name.localeCompare(b.name)).map(async (entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return filesUnder(path)
    return entry.isFile() ? [path] : []
  }))
  return rows.flat()
}

export async function snapshotRunIntegrity(runDir) {
  const paths = await filesUnder(runDir)
  const files = await Promise.all(paths.map(async (path) => ({ path, sha256: sha256(await readFile(path)) })))
  return { schema_version: 1, run_dir: runDir, files }
}

const args = process.argv.slice(2)
const runDir = args[args.indexOf('--run-dir') + 1]
const output = args[args.indexOf('--output') + 1]
if (!runDir || !output) {
  process.stderr.write('Usage: snapshotRunIntegrity.mjs --run-dir <path> --output <json>\n')
  process.exitCode = 1
} else {
  const snapshot = await snapshotRunIntegrity(runDir)
  await writeJsonAtomic(output, snapshot)
  process.stdout.write(`${JSON.stringify({ output, files: snapshot.files.length })}\n`)
}
