// Legacy eval subprocess execution (Batch 4 extraction from run-eval-orchestrator.mjs).
//
// The canonical phase-matrix orchestrator falls back to the pre-existing legacy runner
// (benchmarks/qa-plan-v2/run-eval.mjs) for option combinations or case shapes it does not yet
// support. This is the actual subprocess boundary — argv translation plus the spawn itself.
import { spawn } from 'node:child_process'
import { resolve } from 'node:path'
import { SKILL_ROOT, LEGACY_EVAL_PATH, LEGACY_CASES_PATH } from './evalOrchestratorPaths.mjs'

export function buildLegacyArgv(argv = [], legacyCasesPath = LEGACY_CASES_PATH, invocationCwd = process.cwd()) {
  const legacyArgs = []
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    if (arg === '--case' || arg === '--cases' || arg === '--run-dir') {
      legacyArgs.push(arg)
      if (argv[index + 1]) {
        const value = argv[index + 1]
        const normalizedValue = (arg === '--case' || arg === '--cases' || arg === '--run-dir') && !value.startsWith('/')
          ? resolve(invocationCwd, value)
          : value
        legacyArgs.push(normalizedValue)
        index += 1
      }
      continue
    }
    if (arg === '--dry-run' || arg === '--allow-stale' || arg === '--validators-only') {
      legacyArgs.push(arg)
    }
  }
  if (!legacyArgs.includes('--cases')) {
    legacyArgs.push('--cases', legacyCasesPath)
  }
  return legacyArgs
}

export async function runLegacyEval(argv = [], {
  scriptPath = LEGACY_EVAL_PATH,
  legacyCasesPath = LEGACY_CASES_PATH,
  cwd = SKILL_ROOT,
  invocationCwd = process.cwd(),
  env = process.env,
  spawnFn = spawn,
} = {}) {
  const legacyArgv = buildLegacyArgv(argv, legacyCasesPath, invocationCwd)
  return await new Promise((resolveCode, reject) => {
    const child = spawnFn(process.execPath, [scriptPath, ...legacyArgv], {
      cwd,
      env: { ...process.env, ...env },
      stdio: 'inherit',
    })
    child.on('error', reject)
    child.on('exit', (code, signal) => {
      if (signal) {
        reject(new Error(`legacy eval killed by signal ${signal}`))
        return
      }
      resolveCode(code ?? 1)
    })
  })
}
