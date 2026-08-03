import { Worker } from 'node:worker_threads'
import { XMIND_WORKER_RESOURCE_LIMITS } from './limits.mjs'

const toArrayBuffer = buffer => buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength)

export function runXMindWorker({ bytes, representation, timeoutMs, workerPath }) {
  const arrayBuffer = toArrayBuffer(bytes)
  return new Promise(resolve => {
    const worker = new Worker(workerPath, {
      workerData: { arrayBuffer, representation },
      transferList: [arrayBuffer],
      resourceLimits: XMIND_WORKER_RESOURCE_LIMITS,
    })
    let settled = false
    let timer
    const finish = result => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      worker.terminate().catch(() => {})
      resolve(result)
    }
    timer = setTimeout(() => finish({ status: 'timeout' }), timeoutMs)
    worker.once('message', message => finish(message.ok
      ? { status: 'ok', text: message.text, parser: message.parser ?? 'markxmind' }
      : { status: 'error', message: message.message }))
    worker.once('error', error => finish({ status: 'error', message: error?.message ?? String(error) }))
  })
}
