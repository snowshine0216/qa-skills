import { describe, it, expect } from 'vitest'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { deflateSync } from 'node:zlib'
import { SIPS, SIPS_TIMEOUT_MS, convertArgs, makeDerivatives, parseMaxSide, probeArgs } from '../../lib/media/downscale.mjs'
import { imageType } from '../../lib/media/imageType.mjs'
import { SMALL_BINARY_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex')
const JPEG = Buffer.from('ffd8ffe000104a464946', 'hex')
const tmp = () => mkdtempSync(join(tmpdir(), 'downscale-'))

const source = () => {
  const dir = tmp()
  const src = join(dir, 'baseline.png')
  writeFileSync(src, PNG)
  return { dir, src }
}

// The execFile boundary standing in for sips: answers the size probe, writes `bytes`
// to the `--out` target of a conversion, or throws.
const fakeSips = ({ size = 'pixelWidth: 2400\n  pixelHeight: 1200\n', bytes = JPEG, fail = null } = {}) => {
  const calls = []
  const run = async (file, args, options) => {
    calls.push({ file, args, options })
    const isProbe = args[0] === '-g'
    if (fail && fail(args, isProbe)) throw Object.assign(new Error('sips failed'), { code: isProbe ? 'ENOENT' : 1 })
    if (isProbe) return { stdout: `${args.at(-1)}\n  ${size}`, stderr: '' }
    writeFileSync(args.at(-1), bytes)
    return { stdout: '', stderr: '' }
  }
  return { run, calls }
}

describe('sips arguments (pure)', () => {
  it('probe reads only the pixel size', () => {
    expect(probeArgs('/r/a.png')).toEqual(['-g', 'pixelWidth', '-g', 'pixelHeight', '/r/a.png'])
    expect(parseMaxSide('/r/a.png\n  pixelWidth: 1920\n  pixelHeight: 3000\n')).toBe(3000)
    expect(parseMaxSide('Warning: /r/a.png not a valid file - skipping\n')).toBe(null)
  })

  it('JPEG at the quality, -Z only when the image is larger than the max (sips -Z also enlarges)', () => {
    expect(convertArgs('/r/a.png', '/r/.t.tmp.jpg', { maxPx: 480, quality: 60 }, 2400))
      .toEqual(['-s', 'format', 'jpeg', '-s', 'formatOptions', '60', '-Z', '480', '/r/a.png', '--out', '/r/.t.tmp.jpg'])
    expect(convertArgs('/r/a.png', '/r/.t.tmp.jpg', { maxPx: 1000, quality: 60 }, 1000))
      .toEqual(['-s', 'format', 'jpeg', '-s', 'formatOptions', '60', '/r/a.png', '--out', '/r/.t.tmp.jpg'])
  })
})

describe('makeDerivatives (sips through execFile, argument arrays, no shell)', () => {
  it('probes once, then writes <name>.thumb.jpg and <name>.view.jpg next to the original', async () => {
    const { dir, src } = source()
    const { run, calls } = fakeSips()
    const out = await makeDerivatives(src, { run })
    expect(out).toEqual({
      thumb: { path: join(dir, 'baseline.thumb.jpg'), bytes: JPEG.length },
      view: { path: join(dir, 'baseline.view.jpg'), bytes: JPEG.length },
    })
    expect(calls.map((c) => c.file)).toEqual([SIPS, SIPS, SIPS])
    expect(SIPS).toBe('/usr/bin/sips')
    expect(calls[0].args).toEqual(probeArgs(src))
    const tmpOut = expect.stringMatching(new RegExp(`^${dir}/\\.[0-9a-f-]+\\.tmp\\.jpg$`))
    expect(calls[1].args).toEqual(['-s', 'format', 'jpeg', '-s', 'formatOptions', '60', '-Z', '480', src, '--out', tmpOut])
    expect(calls[2].args).toEqual(['-s', 'format', 'jpeg', '-s', 'formatOptions', '60', '-Z', '1000', src, '--out', tmpOut])
    expect(calls.every((c) => c.options.timeout === SIPS_TIMEOUT_MS && !c.options.shell)).toBe(true)
    expect(readFileSync(join(dir, 'baseline.thumb.jpg'))).toEqual(JPEG)
    expect(readdirSync(dir).toSorted()).toEqual(['baseline.png', 'baseline.thumb.jpg', 'baseline.view.jpg'])
  })

  it('an output without a JPEG signature is discarded → null, no file left', async () => {
    const { dir, src } = source()
    const out = await makeDerivatives(src, { run: fakeSips({ bytes: PNG }).run })
    expect(out).toEqual({ thumb: null, view: null })
    expect(readdirSync(dir)).toEqual(['baseline.png'])
  })

  it('sips exiting 0 without writing (its "not a valid file" case) → null', async () => {
    const { src } = source()
    const run = async (file, args) => (args[0] === '-g' ? { stdout: 'pixelWidth: 900\n pixelHeight: 400', stderr: '' } : { stdout: '', stderr: '' })
    expect(await makeDerivatives(src, { run })).toEqual({ thumb: null, view: null })
  })

  it('sips unavailable (probe fails) → both null, no conversion attempted', async () => {
    const { dir, src } = source()
    const { run, calls } = fakeSips({ fail: (args, isProbe) => isProbe })
    expect(await makeDerivatives(src, { run })).toEqual({ thumb: null, view: null })
    expect(calls).toHaveLength(1)
    expect(readdirSync(dir)).toEqual(['baseline.png'])
  })

  it('one failed conversion → that copy null, the other kept, the temp file removed', async () => {
    const { dir, src } = source()
    const { run } = fakeSips({ fail: (args, isProbe) => !isProbe && args.includes('480') })
    const out = await makeDerivatives(src, { run })
    expect(out.thumb).toBe(null)
    expect(out.view).toEqual({ path: join(dir, 'baseline.view.jpg'), bytes: JPEG.length })
    expect(readdirSync(dir).toSorted()).toEqual(['baseline.png', 'baseline.view.jpg'])
  })
})

// A real w×h RGB PNG (solid colour), built in-process.
const crc32 = (buf) => {
  let c = ~0
  for (const b of buf) {
    c ^= b
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1))
  }
  return ~c >>> 0
}
const chunk = (type, data) => {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length)
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type), data])))
  return Buffer.concat([len, Buffer.from(type), data, crc])
}
const solidPng = (w, h) => {
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(w, 0)
  ihdr.writeUInt32BE(h, 4)
  ihdr.set([8, 2, 0, 0, 0], 8)
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(w * 3, 0x80)])
  const raw = Buffer.concat(Array.from({ length: h }, () => row))
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))])
}

describe.skipIf(!existsSync('/usr/bin/sips'))('makeDerivatives with the real /usr/bin/sips', () => {
  it('converts a generated PNG into JPEG copies, downscaled to the max side, never enlarged', async () => {
    const dir = tmp()
    const big = join(dir, 'big.png')
    const small = join(dir, 'small.png')
    writeFileSync(big, solidPng(1600, 800))
    writeFileSync(small, solidPng(40, 20))
    const out = await makeDerivatives(big)
    expect(imageType(readFileSync(out.thumb.path))).toBe('jpg')
    expect(imageType(readFileSync(out.view.path))).toBe('jpg')
    expect(dirname(out.thumb.path)).toBe(dir)
    const sizeOf = (path) => parseMaxSide(execFileSync(SIPS, probeArgs(path), { encoding: 'utf8', timeout: SMALL_BINARY_TIMEOUT_MS }))
    expect(sizeOf(out.thumb.path)).toBe(480)
    expect(sizeOf(out.view.path)).toBe(1000)
    const tiny = await makeDerivatives(small)
    expect(sizeOf(tiny.thumb.path)).toBe(40)
  })
})
