// Spectre I/O boundary (SPEC-wdio-jenkins-adapter L0.5). Spectre is not Jenkins, so the
// jenkins.mjs-only rule does not apply. Each request runs `curl` through execFile with an
// argument array (no shell) and the profile proxy passed as `-x`: the proxy is explicit per
// call, nothing in process.env changes, and binary bodies come back as a bounded Buffer.
// Read-only GETs on the profile's Spectre host only; redirects are never followed (no -L, so
// a redirect cannot carry a request to another host), and a 3xx answer, reported through the
// curl write-out on stderr, is rejected. Downloads are capped at 15 MB, must
// carry a PNG/JPEG signature, are written only inside the run folder, never executed.
// derive(path) makes the page's JPEG copies of a downloaded file (lib/media/downscale.mjs,
// sips through the same execFile boundary), again only inside the run folder.
import { execFile } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { mkdir, rename, writeFile } from 'node:fs/promises'
import { dirname, resolve, sep } from 'node:path'
import { promisify } from 'node:util'
import { makeDerivatives } from '../media/downscale.mjs'
import { imageType } from '../media/imageType.mjs'

export const DOWNLOAD_CAP_BYTES = 15 * 1024 * 1024
export const PAGE_CAP_BYTES = 20 * 1024 * 1024
const TIMEOUT_SECONDS = 60

const defaultRun = (file, args, options) => promisify(execFile)(file, args, options)

const hostOf = (url) => {
  if (typeof url !== 'string' || !/^https?:\/\//i.test(url)) return null
  try {
    return new URL(url).host
  } catch {
    return null
  }
}

const STATUS_MARK = 'spectre-status='
const curlArgs = (proxy, url, cap) => [
  '-g', '-sS', '--fail', '--proto', '=http,https', '-w', `%{stderr}${STATUS_MARK}%{http_code} %{redirect_url}\n`,
  '-m', String(TIMEOUT_SECONDS), '-x', proxy, '--max-filesize', String(cap), url,
]

const STATUS_LINE = new RegExp(`${STATUS_MARK}(\\d{3}) ?(\\S*)`)

/** The redirect curl reported on stderr (status 3xx), or null. */
export const redirectOf = (stderr) => {
  const m = STATUS_LINE.exec(String(stderr ?? ''))
  if (!m || !m[1].startsWith('3')) return null
  return { status: Number(m[1]), host: hostOf(m[2]) ?? 'an unknown location' }
}

const mb = (bytes) => Math.round(bytes / (1024 * 1024))

/** The HTTP status curl reported on stderr (any code), or null. */
export const statusOf = (stderr) => {
  const m = STATUS_LINE.exec(String(stderr ?? ''))
  return m && m[1] !== '000' ? Number(m[1]) : null
}

// A failed GET keeps its HTTP status (`error.status`) when curl reported one: a run page that
// Spectre no longer keeps answers 404 (spectreGather.mjs words that reason).
const failure = (label, cap, error) => {
  if (error.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER' || error.code === 63) return new Error(`${label}: over the ${mb(cap)} MB cap`)
  const exit = error.killed || error.signal ? 'timeout' : `exit ${error.code ?? '?'}`
  const detail = String(error.stderr ?? '').trim().split('\n')[0].slice(0, 200)
  const status = statusOf(error.stderr)
  const out = new Error(`spectre fetch failed (${exit})${detail ? `: ${detail}` : ''}`)
  return status === null ? out : Object.assign(out, { status })
}

const isInside = (root, path) => resolve(path).startsWith(`${resolve(root)}${sep}`)

const writeAtomic = async (path, buf) => {
  await mkdir(dirname(path), { recursive: true })
  const tmp = `${dirname(path)}/.${randomUUID()}.tmp`
  await writeFile(tmp, buf, { mode: 0o600 })
  await rename(tmp, path)
}

/** @param {{ proxy: string, baseUrl: string, root: string, run?: Function }} options root = the run folder */
export const createSpectreIo = ({ proxy, baseUrl, root, run = defaultRun }) => {
  const allowed = hostOf(baseUrl)
  const assertUrl = (url) => {
    if (!allowed || hostOf(url) !== allowed) throw new Error(`spectre: ${String(url).slice(0, 120)} is not on the Spectre host`)
  }
  const get = async (url, cap, label) => {
    assertUrl(url)
    try {
      const { stdout, stderr } = await run('curl', curlArgs(proxy, url, cap), { encoding: 'buffer', maxBuffer: cap + 1, timeout: (TIMEOUT_SECONDS + 10) * 1000 })
      return { body: Buffer.from(stdout), redirect: redirectOf(stderr) }
    } catch (error) {
      throw failure(label, cap, error)
    }
  }
  const getChecked = async (url, cap, label) => {
    const { body, redirect } = await get(url, cap, label)
    if (redirect) throw new Error(`${label}: redirect (HTTP ${redirect.status}) to ${redirect.host} is not followed`)
    return body
  }
  const download = async (url, dest) => {
    if (!isInside(root, dest)) throw new Error('spectre: download target is outside the run folder')
    const body = await getChecked(url, DOWNLOAD_CAP_BYTES, 'spectre download')
    if (body.length > DOWNLOAD_CAP_BYTES) throw new Error('spectre download: over the 15 MB cap')
    const ext = imageType(body)
    if (!ext) throw new Error('spectre download: not a PNG or JPEG')
    const path = `${resolve(dest)}.${ext}`
    await writeAtomic(path, body)
    return { path, ext, bytes: body.length, sha256: createHash('sha256').update(body).digest('hex') }
  }
  const derive = async (path) => (isInside(root, path) ? makeDerivatives(resolve(path), { run }) : { thumb: null, view: null })
  return Object.freeze({
    fetchPage: async (url) => (await getChecked(url, PAGE_CAP_BYTES, 'spectre page')).toString('utf8'),
    download,
    derive,
  })
}
