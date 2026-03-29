import { mkdir, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { callBridge } from '../../../../lib/spawn-bridge.mjs'

// I/O: run one agent and write output to outputFile
async function runOneAgent(agentId, prompt, outputFile, opts = {}) {
  try {
    const output = await callBridge(prompt, { timeout: opts.timeout ?? 300_000 })
    await mkdir(dirname(outputFile), { recursive: true })
    await writeFile(outputFile, output, 'utf8')
    return { agentId, outputFile, status: 'completed', output }
  } catch (err) {
    return { agentId, outputFile, status: 'failed', error: err.message }
  }
}

// I/O: Phase 1 — run multiple source-family agents concurrently
// Note: with SPAWN_BRIDGE=claude or codex, callBridge() uses spawnSync (blocking),
// so Promise.all serializes them. True parallelism requires SPAWN_BRIDGE=api or copilot.
export async function runSourceFamilyAgents(agents, opts = {}) {
  return Promise.all(agents.map((a) => runOneAgent(a.agentId, a.prompt, a.outputFile, opts)))
}

// I/O: Phases 3–6 — run a single agent
export async function runSingleAgent(agentId, prompt, outputFile, opts = {}) {
  return runOneAgent(agentId, prompt, outputFile, opts)
}
