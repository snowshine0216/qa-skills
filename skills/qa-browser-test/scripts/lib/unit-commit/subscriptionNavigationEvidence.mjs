// I/O admission gate for the current subscription-navigation result contract. A citation
// is evidence only when it resolves to a distinct, real image under this unit's canonical
// screenshots root. Both lexical and realpath confinement are checked to reject traversal
// and symlink escapes.

import { constants } from 'node:fs'
import { lstat, open, realpath } from 'node:fs/promises'
import { extname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { inflateSync } from 'node:zlib'

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
const SAFE_EXTENSIONS = new Set(['.png'])
const MAX_IMAGE_BYTES = 32 * 1024 * 1024
const MAX_PIXELS_BYTES = 128 * 1024 * 1024

function pathIsInside(root, candidate) {
  const rel = relative(root, candidate)
  return rel !== '' && rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel)
}

const crc32 = (bytes) => {
  let crc = 0xffffffff
  for (const byte of bytes) { crc ^= byte; for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1)) }
  return (crc ^ 0xffffffff) >>> 0
}

const paeth = (left, up, upperLeft) => {
  const estimate = left + up - upperLeft
  const leftDistance = Math.abs(estimate - left); const upDistance = Math.abs(estimate - up); const diagonalDistance = Math.abs(estimate - upperLeft)
  return leftDistance <= upDistance && leftDistance <= diagonalDistance ? left : upDistance <= diagonalDistance ? up : upperLeft
}

function unfilterRows(decoded, width, height, channels) {
  const stride = width * channels; const rows = Buffer.alloc(stride * height)
  for (let row = 0; row < height; row += 1) {
    const filter = decoded[row * (stride + 1)]; const source = row * (stride + 1) + 1; const target = row * stride
    if (filter > 4) return null
    for (let column = 0; column < stride; column += 1) {
      const left = column >= channels ? rows[target + column - channels] : 0
      const up = row > 0 ? rows[target - stride + column] : 0
      const upperLeft = row > 0 && column >= channels ? rows[target - stride + column - channels] : 0
      const predictor = [0, left, up, Math.floor((left + up) / 2), paeth(left, up, upperLeft)][filter]
      rows[target + column] = (decoded[source + column] + predictor) & 0xff
    }
  }
  return rows
}

function validPng(bytes) {
  if (bytes.length < 45 || !bytes.subarray(0, 8).equals(PNG_SIGNATURE)) return false
  let offset = 8; let header = null; let ended = false; let paletteEntries = 0; let sawPlte = false; let sawIdat = false; let idatEnded = false; const compressed = []
  while (offset + 12 <= bytes.length) {
    const length = bytes.readUInt32BE(offset); const end = offset + 12 + length
    if (end > bytes.length) return false
    const type = bytes.toString('ascii', offset + 4, offset + 8); const data = bytes.subarray(offset + 8, offset + 8 + length)
    if (crc32(bytes.subarray(offset + 4, offset + 8 + length)) !== bytes.readUInt32BE(offset + 8 + length)) return false
    if (!header && type !== 'IHDR') return false
    if (type === 'IHDR') {
      if (header || length !== 13) return false
      header = { width: data.readUInt32BE(0), height: data.readUInt32BE(4), depth: data[8], color: data[9], interlace: data[12] }
    } else if (type === 'PLTE') {
      if (sawPlte || sawIdat || length === 0 || length % 3 !== 0 || length > 768) return false
      sawPlte = true; paletteEntries = length / 3
    } else if (type === 'IDAT') {
      if (idatEnded) return false
      sawIdat = true
      compressed.push(data)
    } else {
      if (sawIdat) idatEnded = true
      if (/^[A-Z]/.test(type) && type !== 'IEND') return false
    }
    offset = end
    if (type === 'IEND') { ended = length === 0 && offset === bytes.length; break }
  }
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[header?.color]
  if (!ended || !compressed.length || !channels || header.depth !== 8 || header.interlace !== 0 || header.width < 1 || header.height < 1) return false
  if ((header.color === 3 && !sawPlte) || ([0, 4].includes(header.color) && sawPlte)) return false
  const expected = BigInt(header.height) * (BigInt(header.width) * BigInt(channels) + 1n)
  if (expected > BigInt(MAX_PIXELS_BYTES)) return false
  try {
    const decoded = inflateSync(Buffer.concat(compressed), { maxOutputLength: Number(expected) })
    if (decoded.length !== Number(expected)) return false
    const pixels = unfilterRows(decoded, header.width, header.height, channels)
    if (!pixels || (header.color === 3 && pixels.some((index) => index >= paletteEntries))) return false
    return true
  } catch { return false }
}

async function readImage(path, extension) {
  const handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW).catch(() => null)
  if (!handle) return null
  try {
    const info = await handle.stat()
    if (!info.isFile() || info.size < 12 || info.size > MAX_IMAGE_BYTES) return null
    const bytes = await handle.readFile()
    return extension === '.png' && validPng(bytes)
  } finally {
    await handle.close()
  }
}

async function verifiedImagePath({ citation, runDir, lexicalRoot, realRoot }) {
  if (typeof citation !== 'string' || citation.split(/[\\/]/).includes('..')) return null
  const extension = extname(citation).toLowerCase()
  if (!SAFE_EXTENSIONS.has(extension)) return null
  const candidate = isAbsolute(citation) ? resolve(citation) : resolve(runDir, citation)
  if (!pathIsInside(lexicalRoot, candidate)) return null
  const actual = await realpath(candidate).catch(() => null)
  if (!actual || !pathIsInside(realRoot, actual)) return null
  return await readImage(actual, extension) ? actual : null
}

export async function subscriptionNavigationEvidenceVerified({ runDir, containerDir, result }) {
  const observations = result?.subscription_navigation?.observations
  if (!Array.isArray(observations) || observations.length !== 3) return false
  const screenshotsRoot = join(containerDir, 'screenshots')
  const lexicalRoot = resolve(screenshotsRoot)
  const rootEntry = await lstat(screenshotsRoot).catch(() => null)
  if (!rootEntry?.isDirectory() || rootEntry.isSymbolicLink()) return false
  const realContainer = await realpath(containerDir).catch(() => null)
  const realRoot = await realpath(screenshotsRoot).catch(() => null)
  if (!realContainer || !realRoot || !pathIsInside(realContainer, realRoot)) return false
  const paths = await Promise.all(observations.map((observation) => (
    verifiedImagePath({ citation: observation?.screenshot, runDir, lexicalRoot, realRoot })
  )))
  return paths.every(Boolean) && new Set(paths).size === paths.length
}
