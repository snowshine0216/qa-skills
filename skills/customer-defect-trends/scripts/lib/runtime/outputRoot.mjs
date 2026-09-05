import { isAbsolute, resolve } from 'node:path'
import { resolveAuthoritativeOutputPath } from '../../../../../lib/output.mjs'
import { resolveMainRepoRoot } from '../../../../../lib/run-trace/paths.mjs'

export const SKILL_OUTPUT_NAME = 'customer-defect-trends'

export function defaultOutputRoot(options = {}) {
  const mainRoot = options.mainRoot ?? resolveMainRepoRoot({
    env: options.env ?? process.env,
    cwd: options.cwd,
  })
  return resolveAuthoritativeOutputPath(mainRoot, SKILL_OUTPUT_NAME)
}

export function resolveTrendsOutputRoot({ outputDir, cwd = process.cwd(), ...options } = {}) {
  if (typeof outputDir === 'string' && outputDir.length > 0) {
    return isAbsolute(outputDir) ? outputDir : resolve(cwd, outputDir)
  }
  return defaultOutputRoot({ cwd, ...options })
}
