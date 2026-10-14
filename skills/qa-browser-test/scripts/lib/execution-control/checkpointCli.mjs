import { readFile } from 'node:fs/promises'
import { recordCheckpoint, recordControlAck } from './checkpoints.mjs'

const readPayload = async (path, flag) => {
  if (!path) throw new Error(`${flag} is required`)
  return JSON.parse(await readFile(path, 'utf8'))
}

export async function recordCheckpointCli(opts) {
  const result = await recordCheckpoint(opts.runDir, await readPayload(opts.checkpointFile, '--checkpoint-file'))
  console.log(JSON.stringify(result))
  return result
}

export async function ackControlCli(opts) {
  const result = await recordControlAck(opts.runDir, await readPayload(opts.ackFile, '--ack-file'))
  console.log(JSON.stringify(result))
  return result
}
