// XMind -> Markdown/XMindMark conversion in a terminable worker (spec §6,
// plan Task 10). Reads bytes, runs the archive safety inspection
// (xmindArchive.mjs), then spawns xmindConvertWorker.mjs under a hard
// deadline. Never throws into the caller — every failure mode returns a
// typed { code, message } and publishes no output file.
import { createHash } from 'node:crypto'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { dirname } from 'node:path'
import { Worker } from 'node:worker_threads'
import { inspectXMindArchive, DEFAULT_XMIND_LIMITS } from './xmindArchive.mjs'

const DEFAULT_WORKER_PATH = new URL('./xmindConvertWorker.mjs', import.meta.url)

// C1 (adversarial review): xmindArchive.mjs's safety inspection only checks
// DECLARED zip metadata (central-directory uncompressed-size field), which is
// attacker-controlled and can understate the real decompressed size by a
// classic zip-bomb ratio. The 15s deadline in runWorkerWithDeadline does NOT
// protect against this — a crafted bomb can exhaust heap in well under a
// second, before the timer ever fires. resourceLimits caps the WORKER's own
// V8 heap so a real decompression bomb OOMs only that isolate (surfacing as
// the already-handled 'error' event -> {status:'failed'}), never the parent
// process. 256MB old-gen comfortably covers the legitimate 100MB
// maxUncompressedBytes budget plus parser overhead while still bounding worst
// case; 64MB young-gen is Node's own typical default order of magnitude.
const WORKER_RESOURCE_LIMITS = { maxOldGenerationSizeMb: 256, maxYoungGenerationSizeMb: 64 }

function toArrayBuffer(buffer) {
  return buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength)
}

// Races the worker's single reply message against a timeout, always
// resolving (never rejecting) so the caller stays in typed-result land.
// `worker.terminate()` is invoked exactly once, on whichever branch wins.
function runWorkerWithDeadline({ workerPath, arrayBuffer, timeoutMs }) {
  return new Promise((resolve) => {
    const worker = new Worker(workerPath, {
      workerData: { arrayBuffer },
      transferList: [arrayBuffer],
      resourceLimits: WORKER_RESOURCE_LIMITS,
    })
    let settled = false
    let timer

    const finish = (result) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      worker.terminate().catch(() => {})
      resolve(result)
    }

    timer = setTimeout(() => finish({ status: 'timeout' }), timeoutMs)

    worker.once('message', (msg) => {
      finish(msg.ok ? { status: 'ok', text: msg.text } : { status: 'error', message: msg.message })
    })
    worker.once('error', (err) => {
      finish({ status: 'error', message: err && err.message ? err.message : String(err) })
    })
  })
}

function inspectionFailure(inspection) {
  const [first] = inspection.errors
  return { status: 'failed', error: first || { code: 'malformed', message: 'archive failed safety inspection' } }
}

function convertedTooLargeFailure(textBytes, maxConvertedBytes) {
  return {
    status: 'failed',
    error: {
      code: 'converted-too-large',
      message: `converted output ${textBytes} exceeds limit ${maxConvertedBytes}`,
    },
  }
}

export async function convertXMindToMarkdown({ inputPath, outputPath, limits, timeoutMs = 15000, workerPathOverride }) {
  const effectiveLimits = { ...DEFAULT_XMIND_LIMITS, ...limits }
  try {
    const bytes = await readFile(inputPath)
    const inspection = await inspectXMindArchive({ bytes, limits: effectiveLimits })
    if (!inspection.ok) return inspectionFailure(inspection)

    const conversion = await runWorkerWithDeadline({
      workerPath: workerPathOverride || DEFAULT_WORKER_PATH,
      arrayBuffer: toArrayBuffer(bytes),
      timeoutMs,
    })

    if (conversion.status === 'timeout') {
      return { status: 'failed', error: { code: 'timeout', message: `conversion exceeded ${timeoutMs}ms deadline` } }
    }
    if (conversion.status === 'error') {
      return { status: 'failed', error: { code: 'conversion-error', message: conversion.message } }
    }

    const textBytes = Buffer.byteLength(conversion.text, 'utf8')
    if (textBytes > effectiveLimits.maxConvertedBytes) {
      return convertedTooLargeFailure(textBytes, effectiveLimits.maxConvertedBytes)
    }

    await mkdir(dirname(outputPath), { recursive: true })
    await writeFile(outputPath, conversion.text, 'utf8')
    const sha256 = createHash('sha256').update(conversion.text).digest('hex')
    return { status: 'usable', outputPath, bytes: textBytes, sha256 }
  } catch (err) {
    return { status: 'failed', error: { code: 'unexpected', message: err && err.message ? err.message : String(err) } }
  }
}
