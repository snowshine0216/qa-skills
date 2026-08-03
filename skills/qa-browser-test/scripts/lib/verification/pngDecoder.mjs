import { inflateSync } from 'node:zlib'

const SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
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
    if (filter > 4) throw new Error('invalid PNG filter')
    for (let column = 0; column < stride; column += 1) {
      const left = column >= channels ? rows[target + column - channels] : 0; const up = row > 0 ? rows[target - stride + column] : 0
      const upperLeft = row > 0 && column >= channels ? rows[target - stride + column - channels] : 0
      const predictor = [0, left, up, Math.floor((left + up) / 2), paeth(left, up, upperLeft)][filter]
      rows[target + column] = (decoded[source + column] + predictor) & 0xff
    }
  }
  return rows
}

export function decodePng(bytes) {
  if (bytes.length > 32 * 1024 * 1024) throw new Error('PNG file exceeds the 32 MiB verification limit')
  if (bytes.length < 33 || !bytes.subarray(0, 8).equals(SIGNATURE)) throw new Error('invalid PNG signature')
  let offset = 8; let header = null; let ended = false; let sawIdat = false; let idatEnded = false; let sawPlte = false; let paletteEntries = 0; const compressed = []
  while (offset + 12 <= bytes.length) {
    const length = bytes.readUInt32BE(offset); const end = offset + 12 + length; if (end > bytes.length) throw new Error('truncated PNG chunk'); const type = bytes.toString('ascii', offset + 4, offset + 8); const data = bytes.subarray(offset + 8, offset + 8 + length); const storedCrc = bytes.readUInt32BE(offset + 8 + length); if (crc32(bytes.subarray(offset + 4, offset + 8 + length)) !== storedCrc) throw new Error(`PNG CRC mismatch in ${type}`)
    if (!header && type !== 'IHDR') throw new Error('PNG chunk order requires IHDR first'); if (type === 'IHDR') { if (header || length !== 13) throw new Error('invalid duplicate IHDR'); header = { width: data.readUInt32BE(0), height: data.readUInt32BE(4), bitDepth: data[8], colorType: data[9], interlace: data[12] } } else if (type === 'PLTE') { if (sawIdat || sawPlte || length === 0 || length % 3 !== 0 || length > 768) throw new Error('invalid PNG palette (PLTE)'); sawPlte = true; paletteEntries = length / 3 } else if (type === 'IDAT') { if (idatEnded) throw new Error('IDAT chunks must be consecutive'); sawIdat = true; compressed.push(data) } else { if (sawIdat) idatEnded = true; if (/^[A-Z]/.test(type) && type !== 'IEND') throw new Error(`unknown critical PNG chunk ${type}`) }
    offset = end; if (type === 'IEND') { if (length !== 0 || !sawIdat || offset !== bytes.length) throw new Error('IEND must be the final chunk'); ended = true; break }
  }
  if (!header || !ended || !compressed.length) throw new Error('PNG is missing IHDR, IDAT, or IEND')
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[header.colorType]; if (!channels || header.bitDepth !== 8 || header.interlace !== 0 || (header.colorType === 3 && !sawPlte) || ([0, 4].includes(header.colorType) && sawPlte)) throw new Error('unsupported PNG encoding')
  if (header.width === 0 || header.height === 0) throw new Error('PNG dimensions must be positive')
  const expectedBytes = BigInt(header.height) * (BigInt(header.width) * BigInt(channels) + 1n)
  if (expectedBytes > BigInt(128 * 1024 * 1024)) throw new Error('PNG pixel payload exceeds the 128 MiB verification limit')
  const expectedLength = Number(expectedBytes); const inflated = inflateSync(Buffer.concat(compressed), { maxOutputLength: expectedLength }); if (inflated.length !== expectedLength) throw new Error('PNG pixel payload has the wrong size')
  const pixels = unfilterRows(inflated, header.width, header.height, channels)
  if (header.colorType === 3 && pixels.some((index) => index >= paletteEntries)) throw new Error('PNG palette index exceeds PLTE entries')
  return { decoded: true, width: header.width, height: header.height }
}
