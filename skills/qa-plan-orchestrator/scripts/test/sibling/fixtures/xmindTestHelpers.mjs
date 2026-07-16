// Shared in-memory ZIP fixture builders for xmindArchive/xmindConvert tests
// (spec §6, plan Tasks 9/10). Real jszip only — no precreated binary
// fixtures needed; every archive shape is built at test time.
import JSZip from 'jszip'

const CENTRAL_DIR_SIGNATURE = Buffer.from([0x50, 0x4b, 0x01, 0x02])

// Builds a valid, loadable .xmind-shaped zip: `content.json` plus any extra
// entries (name -> string content) the caller wants layered in.
export async function buildXmindBuffer(extraEntries = {}, { includeContentJson = true } = {}) {
  const zip = new JSZip()
  if (includeContentJson) zip.file('content.json', JSON.stringify({ sheets: [] }))
  for (const [name, content] of Object.entries(extraEntries)) {
    zip.file(name, content)
  }
  return zip.generateAsync({ type: 'nodebuffer' })
}

// Builds a zip with N tiny numbered entries plus content.json, for the
// entry-count-exceeded case.
export async function buildManyEntriesBuffer(count) {
  const zip = new JSZip()
  zip.file('content.json', JSON.stringify({ sheets: [] }))
  for (let i = 0; i < count; i += 1) {
    zip.file(`entry-${i}.txt`, 'x')
  }
  return zip.generateAsync({ type: 'nodebuffer' })
}

// Flips the general-purpose-bit-flag encryption bit (bit 0) in the central
// directory record of every named entry, without needing real password-zip
// support (jszip cannot author encrypted archives). JSZip.loadAsync throws
// "Encrypted zip are not supported" on any such entry (lib/zipEntry.js
// readCentralPart), which is the signal inspectXMindArchive classifies as
// `encrypted`.
export function markEntriesEncrypted(buffer, entryNames) {
  const patched = Buffer.from(buffer)
  const names = new Set(entryNames)
  let idx = -1
  for (;;) {
    idx = patched.indexOf(CENTRAL_DIR_SIGNATURE, idx + 1)
    if (idx === -1) break
    const nameLen = patched.readUInt16LE(idx + 28)
    const name = patched.subarray(idx + 46, idx + 46 + nameLen).toString('utf8')
    if (names.has(name)) {
      const bitFlagOffset = idx + 8
      const current = patched.readUInt16LE(bitFlagOffset)
      patched.writeUInt16LE(current | 0x0001, bitFlagOffset)
    }
  }
  return patched
}

// Rewrites the declared (central-directory) uncompressed size of each named
// entry to `sizeBytes`, without generating that many actual bytes — this is
// exactly the "declared uncompressed bytes... do NOT fully decompress"
// attack shape the safety limit defends against.
export function declareUncompressedSize(buffer, entryNames, sizeBytes) {
  const patched = Buffer.from(buffer)
  const names = new Set(entryNames)
  let idx = -1
  for (;;) {
    idx = patched.indexOf(CENTRAL_DIR_SIGNATURE, idx + 1)
    if (idx === -1) break
    const nameLen = patched.readUInt16LE(idx + 28)
    const name = patched.subarray(idx + 46, idx + 46 + nameLen).toString('utf8')
    if (names.has(name)) {
      patched.writeUInt32LE(sizeBytes, idx + 24)
    }
  }
  return patched
}
