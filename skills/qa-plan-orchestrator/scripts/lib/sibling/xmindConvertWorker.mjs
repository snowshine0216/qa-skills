// Worker entry for XMind -> XMindMark conversion (spec §6, plan Task 10).
// Runs in an isolated worker thread so the parent (xmindConvert.mjs) can
// enforce a hard deadline via worker.terminate() without corrupting the
// main event loop or leaving a half-written output file.
import { parentPort, workerData } from 'node:worker_threads'
import { parseXMindToXMindMarkFile } from '@markxmind/markxmind-core'

async function run() {
  try {
    const text = await parseXMindToXMindMarkFile(workerData.arrayBuffer)
    parentPort.postMessage({ ok: true, text })
  } catch (err) {
    parentPort.postMessage({ ok: false, message: err && err.message ? err.message : String(err) })
  }
}

run()
