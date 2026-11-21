import { describe, it, expect } from 'vitest'
import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DOWNLOAD_CAP_BYTES, createSpectreIo } from '../../lib/io/spectreIo.mjs'
import { imageType } from '../../lib/media/imageType.mjs'

const PROXY = 'http://proxy.test:8888'
const BASE = 'http://10.23.33.4:3000'
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex')
const JPEG = Buffer.from('ffd8ffe000104a464946', 'hex')

// The child-process boundary: records calls, answers with a canned stdout or error.
const fakeRun = (answer) => {
  const calls = []
  const run = async (file, args, options) => {
    calls.push({ file, args, options })
    const out = typeof answer === 'function' ? answer(args) : answer
    if (out instanceof Error) throw out
    return { stdout: out, stderr: Buffer.alloc(0) }
  }
  return { run, calls }
}

const tmpRoot = () => mkdtempSync(join(tmpdir(), 'spectre-io-'))

describe('imageType', () => {
  it('recognizes PNG and JPEG signatures only', () => {
    expect(imageType(PNG)).toBe('png')
    expect(imageType(JPEG)).toBe('jpg')
    expect(imageType(Buffer.from('<html>not an image</html>'))).toBe(null)
    expect(imageType(Buffer.alloc(0))).toBe(null)
  })
})

describe('createSpectreIo.fetchPage', () => {
  it('runs curl with an argument array through the profile proxy (no shell) and returns the text', async () => {
    const { run, calls } = fakeRun(Buffer.from('<html>run</html>'))
    const io = createSpectreIo({ proxy: PROXY, baseUrl: BASE, root: tmpRoot(), run })
    expect(await io.fetchPage(`${BASE}/projects/wdio_ci/suites/s/runs/7`)).toBe('<html>run</html>')
    expect(calls).toHaveLength(1)
    expect(calls[0].file).toBe('curl')
    expect(calls[0].args).toEqual(expect.arrayContaining(['-g', '-sS', '--fail', '-m', '60', '-x', PROXY]))
    expect(calls[0].args).not.toContain('-L')
    expect(calls[0].args).not.toContain('--location')
    expect(calls[0].args.at(-1)).toBe(`${BASE}/projects/wdio_ci/suites/s/runs/7`)
    expect(calls[0].options.shell).toBeUndefined()
  })

  it('refuses a URL off the Spectre host or not http(s), without spawning', async () => {
    const { run, calls } = fakeRun(Buffer.from('x'))
    const io = createSpectreIo({ proxy: PROXY, baseUrl: BASE, root: tmpRoot(), run })
    await expect(io.fetchPage('http://evil.test/runs/7')).rejects.toThrow(/not on the Spectre host/)
    await expect(io.fetchPage('file:///etc/passwd')).rejects.toThrow(/not on the Spectre host/)
    await expect(io.fetchPage('-o/tmp/x')).rejects.toThrow(/not on the Spectre host/)
    expect(calls).toHaveLength(0)
  })

  it('rejects a redirect (to another host or not): redirects are never followed', async () => {
    const run = async () => ({ stdout: Buffer.from('<html>moved</html>'), stderr: Buffer.from('spectre-status=302 http://evil.test/steal\n') })
    const io = createSpectreIo({ proxy: PROXY, baseUrl: BASE, root: tmpRoot(), run })
    await expect(io.fetchPage(`${BASE}/runs/7`)).rejects.toThrow(/redirect \(HTTP 302\) to evil\.test is not followed/)
  })

  it('reports a curl failure with its exit code and first stderr line', async () => {
    const error = Object.assign(new Error('Command failed'), { code: 7, stderr: Buffer.from('curl: (7) Failed to connect\nmore') })
    const io = createSpectreIo({ proxy: PROXY, baseUrl: BASE, root: tmpRoot(), run: fakeRun(error).run })
    await expect(io.fetchPage(`${BASE}/runs/7`)).rejects.toThrow('spectre fetch failed (exit 7): curl: (7) Failed to connect')
  })

  it('carries the HTTP status of a failed GET (a run Spectre no longer keeps answers 404)', async () => {
    const stderr = Buffer.from('curl: (22) The requested URL returned error: 404\nspectre-status=404 \n')
    const error = Object.assign(new Error('Command failed'), { code: 22, stderr })
    const io = createSpectreIo({ proxy: PROXY, baseUrl: BASE, root: tmpRoot(), run: fakeRun(error).run })
    const thrown = await io.fetchPage(`${BASE}/runs/7`).catch((e) => e)
    expect(thrown.message).toBe('spectre fetch failed (exit 22): curl: (22) The requested URL returned error: 404')
    expect(thrown.status).toBe(404)
  })

  it('a failure without a status line has no status', async () => {
    const error = Object.assign(new Error('Command failed'), { code: 7, stderr: Buffer.from('curl: (7) Failed to connect\n') })
    const io = createSpectreIo({ proxy: PROXY, baseUrl: BASE, root: tmpRoot(), run: fakeRun(error).run })
    expect((await io.fetchPage(`${BASE}/runs/7`).catch((e) => e)).status).toBeUndefined()
  })
})

describe('createSpectreIo.download', () => {
  it('writes a PNG inside the run folder with the extension from its signature and returns sha256', async () => {
    const root = tmpRoot()
    const io = createSpectreIo({ proxy: PROXY, baseUrl: BASE, root, run: fakeRun(PNG).run })
    const out = await io.download(`${BASE}/media/abc?sha=1`, join(root, 'evidence/c1/spectre/baseline'))
    expect(out).toEqual({ path: join(root, 'evidence/c1/spectre/baseline.png'), ext: 'png', bytes: PNG.length, sha256: createHash('sha256').update(PNG).digest('hex') })
    expect(readFileSync(out.path)).toEqual(PNG)
  })

  it('caps the download at 15 MB: curl gets --max-filesize, the buffer is bounded, an oversize body is rejected', async () => {
    const root = tmpRoot()
    const big = Buffer.concat([PNG, Buffer.alloc(DOWNLOAD_CAP_BYTES)])
    const { run, calls } = fakeRun(big)
    const io = createSpectreIo({ proxy: PROXY, baseUrl: BASE, root, run })
    await expect(io.download(`${BASE}/media/big`, join(root, 'evidence/c1/spectre/test'))).rejects.toThrow(/over the 15 MB cap/)
    expect(DOWNLOAD_CAP_BYTES).toBe(15 * 1024 * 1024)
    expect(calls[0].args).toEqual(expect.arrayContaining(['--max-filesize', String(DOWNLOAD_CAP_BYTES)]))
    expect(calls[0].options.maxBuffer).toBe(DOWNLOAD_CAP_BYTES + 1)
    expect(existsSync(join(root, 'evidence'))).toBe(false)
  })

  it('rejects a body without a PNG/JPEG signature and writes nothing', async () => {
    const root = tmpRoot()
    const io = createSpectreIo({ proxy: PROXY, baseUrl: BASE, root, run: fakeRun(Buffer.from('#!/bin/sh\nrm -rf /')).run })
    await expect(io.download(`${BASE}/media/x`, join(root, 'evidence/c1/spectre/diff'))).rejects.toThrow(/not a PNG or JPEG/)
    expect(readdirSync(root)).toEqual([])
  })

  it('never writes outside the run folder', async () => {
    const root = tmpRoot()
    const { run, calls } = fakeRun(PNG)
    const io = createSpectreIo({ proxy: PROXY, baseUrl: BASE, root, run })
    await expect(io.download(`${BASE}/media/x`, join(root, '../escape/baseline'))).rejects.toThrow(/outside the run folder/)
    await expect(io.download(`${BASE}/media/x`, '/tmp/baseline')).rejects.toThrow(/outside the run folder/)
    expect(calls).toHaveLength(0)
  })

  it('downloads a JPEG as .jpg', async () => {
    const root = tmpRoot()
    const io = createSpectreIo({ proxy: PROXY, baseUrl: BASE, root, run: fakeRun(JPEG).run })
    expect((await io.download(`${BASE}/media/j`, join(root, 'evidence/c1/spectre/test'))).path).toBe(join(root, 'evidence/c1/spectre/test.jpg'))
  })
})

describe('createSpectreIo.derive (JPEG copies for the page, lib/media/downscale.mjs)', () => {
  // sips through the same execFile boundary: answers the probe, writes JPEG bytes to --out.
  const sipsAnswer = (args) => {
    if (args[0] === '-g') return 'pixelWidth: 2000\n  pixelHeight: 900\n'
    writeFileSync(args.at(-1), JPEG)
    return ''
  }

  it('converts a downloaded file inside the run folder with /usr/bin/sips', async () => {
    const root = tmpRoot()
    const png = await createSpectreIo({ proxy: PROXY, baseUrl: BASE, root, run: fakeRun(PNG).run })
      .download(`${BASE}/media/abc`, join(root, 'evidence/c1/spectre/baseline'))
    const { run, calls } = fakeRun(sipsAnswer)
    const io = createSpectreIo({ proxy: PROXY, baseUrl: BASE, root, run })
    expect(await io.derive(png.path)).toEqual({
      thumb: { path: join(root, 'evidence/c1/spectre/baseline.thumb.jpg'), bytes: JPEG.length },
      view: { path: join(root, 'evidence/c1/spectre/baseline.view.jpg'), bytes: JPEG.length },
    })
    expect(calls.map((c) => c.file)).toEqual(['/usr/bin/sips', '/usr/bin/sips', '/usr/bin/sips'])
  })

  it('never converts a file outside the run folder', async () => {
    const { run, calls } = fakeRun(sipsAnswer)
    const io = createSpectreIo({ proxy: PROXY, baseUrl: BASE, root: tmpRoot(), run })
    expect(await io.derive('/tmp/baseline.png')).toEqual({ thumb: null, view: null })
    expect(calls).toHaveLength(0)
  })
})
