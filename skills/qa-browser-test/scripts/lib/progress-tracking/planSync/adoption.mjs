import { readFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { digest, reject } from './diagnostics.mjs'

async function boundFile(base, spec) {
  if (typeof spec?.path !== 'string' || !/^[a-f0-9]{64}$/.test(spec?.sha256)) reject('SYNC_PACKET_INVALID')
  const path = resolve(base, spec.path)
  const bytes = await readFile(path)
  if (digest(bytes) !== spec.sha256) reject('SYNC_ADOPTION_INPUT_STALE')
  return { bytes, path }
}

export async function loadAdoption(path, manifest, inputHashes) {
  if (!path) return null
  const bytes = await readFile(path)
  const packet = JSON.parse(bytes.toString('utf8'))
  if (packet.schema_version !== 1 || packet.previous_manifest_hash !== manifest.content_hash
    || !packet.input_hashes || Array.isArray(packet.input_hashes)) reject('SYNC_PACKET_INVALID')
  for (const [file, hash] of Object.entries(packet.input_hashes)) {
    if (inputHashes[file] !== hash) reject('SYNC_ADOPTION_INPUT_STALE')
  }
  const source = await boundFile(dirname(path), packet.source_plan)
  const objects = packet.objects ? await boundFile(dirname(path), packet.objects) : null
  return { packet, source, objects, boundInputs: [{ path: resolve(path), sha256: digest(bytes) }, source,
    ...(objects ? [objects] : [])].map((entry) => ({ path: entry.path, sha256: entry.sha256 ?? digest(entry.bytes) })) }
}

function uniqueRows(rows, key) {
  if (!Array.isArray(rows) || new Set(rows.map(key)).size !== rows.length) reject('SYNC_PACKET_MEMBERSHIP')
  return rows
}

function lineContext(lines) {
  let unitId = null
  let section = null
  let fenced = false
  return lines.map((line, index) => {
    if (/^\s*(?:```|~~~)/.test(line)) fenced = !fenced
    if (!fenced) {
      const anchor = /^<!-- unit: (\S+) -->$/.exec(line)
      if (anchor) { unitId = anchor[1]; section = null }
      const heading = /^\*\*([^*]+):\*\*/.exec(line)
      if (heading) section = heading[1]
    }
    return { line, index, unitId, section, fenced }
  })
}

// Only explicit ID metadata edits; the action/expected/fixture bytes never change.
export function adoptCheckBindings(bytes, file, adoption, manifest) {
  const bindings = uniqueRows(adoption?.packet.check_bindings ?? [], (row) => `${row.unit_id}/${row.authored_line_sha256}`)
    .filter((row) => row.shard_file === file)
  const text = bytes.toString('utf8')
  const lines = text.split(/\r\n|\r|\n/)
  const contexts = lineContext(lines)
  const replacements = bindings.map((binding) => {
    const matches = contexts.filter((row) => !row.fenced && row.section === 'Checks' && row.unitId === binding.unit_id
      && digest(row.line) === binding.authored_line_sha256)
    const checks = manifest.checks.filter((check) => check.check_id === binding.check_id && check.unit_id === binding.unit_id)
    if (matches.length !== 1 || checks.length !== 1) reject('SYNC_CHECK_BINDING_INVALID', { unitId: binding.unit_id })
    const row = matches[0]
    const match = /^(\s*- \[.\] )(?:`[^`]+` )?(.*)$/.exec(row.line)
    if (!match) reject('SYNC_CHECK_BINDING_INVALID', { unitId: binding.unit_id, lineNumber: row.index + 1, sha256: digest(row.line) })
    return { index: row.index, after: `${match[1]}\`${binding.check_id}\` ${match[2]}` }
  })
  const byIndex = new Map(replacements.map((row) => [row.index, row.after]))
  const records = [...text.matchAll(/[^\r\n]*(?:\r\n|\r|\n|$)/g)].filter((match) => match[0])
  return Buffer.from(records.map((record, index) => byIndex.has(index)
    ? byIndex.get(index) + (/[\r\n]+$/.exec(record[0])?.[0] ?? '') : record[0]).join(''))
}

export function adoptedExclusions(shards, adoption, manifest) {
  if (!adoption || adoption.packet.excluded_units === undefined) return null
  const rows = uniqueRows(adoption.packet.excluded_units, (row) => row.unit_id)
  for (const row of rows) {
    const shard = shards.find((entry) => entry.file === row.shard_file && entry.unit_ids.includes(row.unit_id))
    if (!shard || manifest.execution_units.filter((unit) => unit.id === row.unit_id).length !== 1) reject('SYNC_EXCLUSION_INVALID')
    const lines = lineContext(shard.bytes.toString('utf8').split(/\r\n|\r|\n/))
    const matches = lines.filter((line) => !line.fenced && line.unitId === row.unit_id && digest(line.line) === row.evidence_sha256
      && /exclud|out.of.scope/i.test(line.line))
    if (matches.length !== 1) reject('SYNC_EXCLUSION_INVALID', { unitId: row.unit_id })
  }
  return rows.map((row) => row.unit_id)
}

export function validatePacketCoverage(adoption, changedPaths, captured) {
  if (!adoption) return
  if (changedPaths.some((path) => captured[path] && adoption.packet.input_hashes[path] !== captured[path])) reject('SYNC_PACKET_HASH_MISSING')
}
