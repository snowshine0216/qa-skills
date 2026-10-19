import { extractUnitBlocks } from '../progressFragment.mjs'
import { digest, reject } from './diagnostics.mjs'

function lineRecords(text) {
  return [...text.matchAll(/[^\r\n]*(?:\r\n|\r|\n|$)/g)].filter((m) => m[0]).map((m) => ({
    raw: m[0], text: m[0].replace(/[\r\n]+$/, ''), offset: m.index,
  }))
}

function scan(records) {
  let fence = null
  return records.map((line, index) => {
    const marker = /^\s*(`{3,}|~{3,})/.exec(line.text)
    const opaque = !!fence || !!marker
    if (marker && (!fence || marker[1][0] === fence[0] && marker[1].length >= fence.length)) fence = fence ? null : marker[1]
    return { ...line, index, opaque }
  })
}

function checkStructure(lines, expectedIds) {
  const headings = lines.filter((line) => !line.opaque && /^###\s/.test(line.text))
  const actual = headings.map((line) => /^###\s+(\S+)/.exec(line.text)?.[1])
  if (JSON.stringify(actual) !== JSON.stringify(expectedIds)) reject('SYNC_UNIT_MEMBERSHIP')
  const first = headings[0]?.index ?? lines.length
  if (lines.slice(0, first).some((line) => line.text.trim() && !/^<!-- unit: \S+ -->$/.test(line.text))) reject('SYNC_PREAMBLE')
  if (lines.some((line) => !line.opaque && /^(?:#{1,2}\s|\s*(?:---+|\*\*\*+)\s*$)/.test(line.text))) reject('SYNC_AMBIGUOUS_STRUCTURE')
  const anchors = lines.filter((line) => !line.opaque && /^<!--\s*unit:/.test(line.text))
  if (anchors.some((line) => !headings.some((h) => h.index === line.index + 1
    && line.text === `<!-- unit: ${/^###\s+(\S+)/.exec(h.text)[1]} -->`))) reject('SYNC_CONFLICTING_ANCHOR')
  return headings
}

// Pure byte-preserving repair: never render, trim or normalize authored Markdown.
export function restoreAnchors(bytes, expectedIds, manifest) {
  const text = bytes.toString('utf8')
  if (!Buffer.from(text).equals(bytes)) reject('SYNC_INVALID_UTF8')
  const known = manifest.execution_units.filter((unit) => unit.kind === 'browser').map((unit) => unit.id)
  if (new Set(expectedIds).size !== expectedIds.length || expectedIds.some((id) => known.filter((value) => value === id).length !== 1)) reject('SYNC_UNIT_MEMBERSHIP')
  const lines = scan(lineRecords(text))
  const headings = checkStructure(lines, expectedIds)
  const missing = headings.filter((line) => lines[line.index - 1]?.text !== `<!-- unit: ${/^###\s+(\S+)/.exec(line.text)[1]} -->`)
  const candidate = missing.reduceRight((result, line) => {
    const id = /^###\s+(\S+)/.exec(line.text)[1]
    const eol = /\r\n$/.test(line.raw) ? '\r\n' : /\r$/.test(line.raw) ? '\r' : '\n'
    return result.slice(0, line.offset) + `<!-- unit: ${id} -->${eol}` + result.slice(line.offset)
  }, text)
  extractUnitBlocks(candidate)
  return { bytes: Buffer.from(candidate), anchors: missing.length, sha256: digest(candidate) }
}
