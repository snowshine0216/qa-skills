import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { declaredStageIo } from './stageDeclaredIo.mjs'

function contractVersionAt(runDir) {
  const path = join(runDir, 'coverage_execution_manifest.json')
  if (!existsSync(path)) return null
  const manifest = JSON.parse(readFileSync(path, 'utf8'))
  return manifest?.coverage_contract_version ?? null
}

export function declaredStageIoForRun(stage, runDir) {
  return declaredStageIo(stage, runDir, { contractVersion: contractVersionAt(runDir) })
}
