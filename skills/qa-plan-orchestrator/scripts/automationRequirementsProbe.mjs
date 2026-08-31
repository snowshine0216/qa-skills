#!/usr/bin/env node
import { readFile } from 'node:fs/promises'
import { isMainModule } from '../../../lib/isMainModule.mjs'
import { writeJsonAtomic } from '../../../lib/json-io.mjs'
import { prepareAutomationRequirements } from './lib/automationRequirements/emission.mjs'
import { planSha256 } from './lib/automationRequirements/schema.mjs'
import { validateAutomationRequirements } from './lib/automationRequirements/validate.mjs'

const USAGE = `Usage: node automationRequirementsProbe.mjs project --feature <id> --plan <path> [--out <path>]
       node automationRequirementsProbe.mjs verify --feature <id> --plan <path> --sidecar <path>`

const FLAGS = Object.freeze({
  '--feature': 'featureId',
  '--plan': 'planPath',
  '--out': 'outPath',
  '--sidecar': 'sidecarPath',
})

export function parseProbeArgs(argv = []) {
  const [command, ...rest] = argv
  if (command !== 'project' && command !== 'verify') throw new Error(USAGE)
  const options = { command, featureId: '', planPath: '', outPath: '', sidecarPath: '' }
  for (let i = 0; i < rest.length; i += 1) {
    const key = FLAGS[rest[i]]
    if (!key) throw new Error(`unknown argument "${rest[i]}"\n${USAGE}`)
    options[key] = rest[i + 1] ?? ''
    i += 1
  }
  if (!options.featureId || !options.planPath) throw new Error(USAGE)
  if (command === 'verify' && !options.sidecarPath) throw new Error(USAGE)
  if (command === 'project' && options.sidecarPath) throw new Error(USAGE)
  if (command === 'verify' && options.outPath) throw new Error(USAGE)
  return options
}

function verifySidecar({ featureId, planText, sidecar }) {
  if (sidecar?.plan_sha256 !== planSha256(planText)) {
    return { ok: false, line: 'FAIL plan_sha256 does not match sha256(plan bytes)' }
  }
  if (sidecar?.feature_id !== featureId) {
    return { ok: false, line: `FAIL feature_id "${sidecar?.feature_id}" does not match "${featureId}"` }
  }
  const { ok, failures } = validateAutomationRequirements(sidecar, { planText, featureId })
  if (!ok) return { ok: false, line: `FAIL ${failures.join('; ')}` }
  return { ok: true, line: 'PASS' }
}

async function projectCommand({ featureId, planPath, outPath }, io) {
  const planText = await readFile(planPath, 'utf8')
  const sidecar = prepareAutomationRequirements({ featureId, planText })
  if (outPath) {
    await writeJsonAtomic(outPath, sidecar)
    return 0
  }
  io.log(`${JSON.stringify(sidecar, null, 2)}`)
  return 0
}

async function verifyCommand({ featureId, planPath, sidecarPath }, io) {
  const planText = await readFile(planPath, 'utf8')
  const sidecar = JSON.parse(await readFile(sidecarPath, 'utf8'))
  const verdict = verifySidecar({ featureId, planText, sidecar })
  io.log(verdict.line)
  return verdict.ok ? 0 : 1
}

export async function runAutomationRequirementsProbe(argv, io = console) {
  const options = parseProbeArgs(argv)
  return options.command === 'project' ? projectCommand(options, io) : verifyCommand(options, io)
}

async function main(argv) {
  try {
    return await runAutomationRequirementsProbe(argv)
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    console.error(message)
    return /Usage:/.test(message) ? 2 : 1
  }
}

if (isMainModule(import.meta.url)) {
  main(process.argv.slice(2)).then((code) => { process.exitCode = code })
}
