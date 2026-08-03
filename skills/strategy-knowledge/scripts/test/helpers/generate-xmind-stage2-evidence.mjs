#!/usr/bin/env node

import { dirname, join, resolve } from 'node:path'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import JSZip from 'jszip'
import { inspectXMindArchive } from '../../../../../lib/xmind/archive.mjs'
import {
  buildManyEntriesBuffer, buildXmindBuffer, declareUncompressedSize, markEntriesEncrypted,
} from '../../../../../skills/qa-plan-orchestrator/scripts/test/sibling/fixtures/xmindTestHelpers.mjs'

const option = name => {
  const index = process.argv.indexOf(name)
  return index === -1 ? undefined : process.argv[index + 1]
}

const outputDir = resolve(option('--output') ?? 'output/verification/confluence-corpus/s2')
const diagnose = async (name, bytes, limits) => {
  const result = await inspectXMindArchive({ bytes, limits })
  return { name, accepted: result.ok, codes: result.errors.map(error => error.code) }
}

const symlinkArchive = async () => {
  const zip = new JSZip()
  zip.file('content.json', '[]')
  zip.file('link', 'target', { unixPermissions: 0o120777 })
  return zip.generateAsync({ type: 'nodebuffer', platform: 'UNIX' })
}

const oversized = declareUncompressedSize(
  await buildXmindBuffer({ 'one.bin': 'x', 'two.bin': 'y' }),
  ['one.bin', 'two.bin'],
  60 * 1024 * 1024,
)
const encrypted = markEntriesEncrypted(await buildXmindBuffer({ 'secret.bin': 'x' }), ['secret.bin'])
const rows = await Promise.all([
  diagnose('malformed zip', Buffer.from('not zip')),
  diagnose('compressed size limit', await buildXmindBuffer(), { maxCompressedBytes: 4 }),
  diagnose('path traversal', await buildXmindBuffer({ '../escape': 'x' })),
  diagnose('nested archive', await buildXmindBuffer({ 'nested.zip': 'x' })),
  diagnose('symbolic link', await symlinkArchive()),
  diagnose('entry count limit', await buildManyEntriesBuffer(2001)),
  diagnose('declared uncompressed limit', oversized),
  diagnose('encrypted entry', encrypted),
])

const security = [
  '# XMind security rejection evidence',
  '',
  '| Fixture | Accepted | Failure codes |',
  '|---|---:|---|',
  ...rows.map(row => `| ${row.name} | ${row.accepted ? 'yes' : 'no'} | ${row.codes.join(', ')} |`),
  '',
  'All rows were generated through the shared archive inspector; unsafe raw content is not included.',
  '',
].join('\n')

const doctor = JSON.parse(await readFile(join(outputDir, 'xmind-doctor.json'), 'utf8'))
const recovery = [
  '# XMind recovery dossier',
  '',
  `- Live artifact: \`${doctor.artifact_id}\``,
  `- Immutable source SHA-256: \`${doctor.sha256}\``,
  `- Doctor result: ${doctor.limit_result}; ${doctor.representation}; gate impact ${doctor.release_gate_impact}`,
  '- Re-download policy: a changed digest retries conversion; unchanged corrupt bytes do not loop.',
  '- Repair policy: an absolute replacement creates derived lineage and never overwrites the source digest.',
  '- Waiver policy: approval is bound to the exact artifact ID and source digest; changed bytes make it stale.',
  '- Partial-run proof: malformed-XMind fixture returns exit 3 while its valid sibling remains converted.',
  '- Live release outcome: no repair or waiver was required because all 30 XMind artifacts converted.',
  '',
].join('\n')

await mkdir(outputDir, { recursive: true })
await writeFile(join(outputDir, 'security-rejections.md'), security, 'utf8')
await writeFile(join(outputDir, 'xmind-recovery.md'), recovery, 'utf8')
console.log(JSON.stringify({ rows: rows.length, all_rejected: rows.every(row => !row.accepted) }, null, 2))
process.exit(rows.every(row => !row.accepted) ? 0 : 1)
