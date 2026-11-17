// I/O edge: read the image tags an env slot is running (k3s over SSH, or the
// EKS MstrEnvironment CR), through an injected runner.
import { k3sReadCommand, eksResolveNsCommand, eksReadCommand } from '../commands.mjs'
import { imagesFromK3sJson, imagesFromMstrEnvironment } from '../images.mjs'
import { firstLine } from './runner.mjs'

function runOrThrow(run, command, label) {
  const result = run(command)
  if (result.status !== 0) {
    throw new Error(`${label} failed (exit ${result.status}): ${firstLine(result.stderr || result.error)}`)
  }
  return result.stdout
}

// sshpass on macOS occasionally loses the race to become ssh's controlling
// terminal; ssh then submits empty passwords and exits 255 "Permission denied"
// (a wrong password exits 5 from sshpass instead). One retry covers it.
const isPtyRace = (result) => result.status === 255 && /Permission denied/.test(result.stderr ?? '')

function retryingRun(run) {
  return (command) => {
    const first = run(command)
    return isPtyRace(first) ? run(command) : first
  }
}

function readK3s(slot, { run, env }) {
  const stdout = runOrThrow(retryingRun(run), k3sReadCommand(slot, env), 'k3s image read')
  return {
    images: imagesFromK3sJson(JSON.parse(stdout)),
    walkStart: null,
    source: `k3s ssh ${slot.sshUser}@${slot.host} namespace ${slot.namespace}`,
  }
}

function readEks(slot, { run, eksDir, resolveScript }) {
  const ns = runOrThrow(run, eksResolveNsCommand(slot.eksAlias, resolveScript), 'eks alias resolve').trim()
  const stdout = runOrThrow(run, eksReadCommand(ns, eksDir), 'eks MstrEnvironment read')
  const { images, buildNumber } = imagesFromMstrEnvironment(JSON.parse(stdout))
  return { images, walkStart: buildNumber, source: `eks MstrEnvironment ${ns}` }
}

export function readSlotImages(slot, deps) {
  return slot.kind === 'eks' ? readEks(slot, deps) : readK3s(slot, deps)
}
