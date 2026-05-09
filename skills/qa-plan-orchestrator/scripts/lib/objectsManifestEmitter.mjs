import { spawn } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = join(__dirname, '..', '..', '..', '..')

/**
 * Emit objects_to_create.json next to qa_plan_final.md when the plan declares fixtures.
 *
 * Skips entirely when the plan uses Form B ("no additional fixtures required") or has no
 * Pre-Requisites section. Returns { written, reason? } so callers can log telemetry.
 *
 * @param {{ planPath: string, outputPath: string, featureId: string,
 *           classifyFn?: ({planPath, outputPath, featureId}) => Promise<{written: boolean, error?: string}>
 *         }} args
 */
export async function emitObjectsManifest({ planPath, outputPath, featureId, classifyFn }) {
  if (!existsSync(planPath)) return { written: false, reason: `plan not found at ${planPath}` }
  const md = await readFile(planPath, 'utf8')
  const sectionMatch = md.match(/(^|\n)##\s+Pre-Requisites\s*\n([\s\S]*?)(?=\n##\s|\n-\s+[A-Z]|$)/)
  if (!sectionMatch) return { written: false, reason: 'plan has no Pre-Requisites section' }
  if (/no additional fixtures required/i.test(sectionMatch[2])) {
    return { written: false, reason: 'plan declares no fixtures required' }
  }

  const fn = classifyFn ?? defaultClassifyViaCli
  try {
    const result = await fn({ planPath, outputPath, featureId })
    if (result?.written !== true) {
      return { written: false, reason: result?.error || 'classifier reported no output' }
    }
    return { written: true }
  } catch (err) {
    return { written: false, reason: err.message }
  }
}

function defaultClassifyViaCli({ planPath, outputPath, featureId }) {
  return new Promise((resolve, reject) => {
    const cliPath = join(REPO_ROOT, 'skills', 'qa-dep-classifier', 'scripts', 'run.sh')
    const proc = spawn('bash', [cliPath, '--plan', planPath, '--out', outputPath, '--feature-id', featureId], {
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let stderr = ''
    proc.stderr.on('data', d => { stderr += d })
    proc.on('error', err => reject(err))
    proc.on('close', code => {
      if (code === 0 && existsSync(outputPath)) resolve({ written: true })
      else resolve({ written: false, error: `qa-dep-classifier exited ${code}: ${stderr}` })
    })
  })
}
