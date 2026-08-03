import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { declaredStageIo } from './stageDeclaredIo.mjs'

function contractVersionAt(runDir) {
  const path = join(runDir, 'coverage_execution_manifest.json')
  if (!existsSync(path)) return null
  const manifest = JSON.parse(readFileSync(path, 'utf8'))
  return manifest?.coverage_contract_version ?? null
}

function approvalActivationsAt(runDir) {
  const path = join(runDir, 'task.json')
  if (!existsSync(path)) return {}
  const task = JSON.parse(readFileSync(path, 'utf8'))
  const approval = task?.stages?.user_plan_approval ?? {}
  if (approval.approval_outcome === 'rejected') return { feedbackRejected: true }
  if (approval.approval_outcome === 'approved') return {}
  if (approval.approval_outcome === 'skipped') return { skipConfirm: true }
  const skipped = approval.status === 'skipped'
  return { skipConfirm: skipped || task?.flags?.skip_confirm === true }
}

function seedActivationsAt(runDir, loadedTask = null) {
  if (loadedTask) return loadedTask?.inputs?.objects_to_create_seed ? {} : { seedOmitted: true }
  const path = join(runDir, 'task.json')
  if (!existsSync(path)) return {}
  const task = JSON.parse(readFileSync(path, 'utf8'))
  return task?.inputs?.objects_to_create_seed ? {} : { seedOmitted: true }
}

export function declaredStageIoForRun(stage, runDir, loadedTask = null) {
  return declaredStageIo(stage, runDir, {
    contractVersion: contractVersionAt(runDir),
    activations: { ...approvalActivationsAt(runDir), ...seedActivationsAt(runDir, loadedTask) },
  })
}
