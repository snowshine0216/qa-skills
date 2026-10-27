import { resolve } from 'node:path'
import { optionalText, auditDossiers, portable } from './evidence.mjs'
const runName = value => typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(value) ? value : null
function originalName(text) {
  const value = /^\*\*Original Run:\*\*\s*`?([^`\s]+)`?/m.exec(text ?? '')?.[1]
  if (value && !runName(value)) throw new Error('invalid reclassification Original Run reference')
  return value ?? null
}
const parentName = value => typeof value === 'string' && value.startsWith('../') ? runName(value.slice(3)) : runName(value)
export async function readLineage(root, runDir, feature, name) {
  const [reclassification, contextText] = await Promise.all([
    optionalText(runDir, resolve(runDir, 'RECLASSIFICATION.md')),
    optionalText(runDir, resolve(runDir, 'run-context.json')),
  ])
  const context = contextText ? JSON.parse(contextText) : {}
  const original = originalName(reclassification)
  const explicit = context.lineage?.relation === 'reclassification' ? runName(context.lineage.originalRun) : null
  if (original && explicit && original !== explicit) throw new Error('conflicting explicit reclassification references')
  const origin = original ?? explicit
  const parent = parentName(context.parentCampaignRun)
  return { executionId: `${feature}/${origin ?? name}`, relation: origin ? 'reclassification' : parent ? 'selected-execution' : 'execution',
    parentExecutionId: parent ? `${feature}/${parent}` : null,
    sourceRef: reclassification ? portable(root, resolve(runDir, 'RECLASSIFICATION.md')) :
      contextText ? portable(root, resolve(runDir, 'run-context.json')) : null,
    selectedCases: Array.isArray(context.selectedCases) ? [...context.selectedCases] : null,
    retestDossiers: await auditDossiers(root, runDir) }
}
