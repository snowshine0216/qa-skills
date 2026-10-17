import { createHash } from 'node:crypto'
import { parseDraftScenarioEntries } from '../promptDrafting/draftScenarioEntries.mjs'
import { normalizeContent } from '../qaPlanGrammar/qaPlanSectionGrammar.mjs'

export function projectedExecutableWordingView(content, strictSpineProof) {
  const text = String(content ?? '')
  if (!strictSpineProof?.projection || strictSpineProof.projection.mode === 'legacy') return { content: text, failures: [] }
  if (!completeCurrentProof(text, strictSpineProof)) return { content: text, failures: ['Projected wording classification requires complete strict proof for these exact plan bytes'] }
  const entries = parseDraftScenarioEntries(text)
  const checks = [...strictSpineProof.projection.plannedChecksByRowId.values()].flat()
  const titles = [...new Set(strictSpineProof.occupancy.occupancyAudit.map(audit => audit.scenario_title))]
  const masks = titles.map(title => {
    const matches = entries.filter(entry => entry.title === title)
    const steps = strictSpineProof.occupancy.occupancyAudit.filter(audit => audit.scenario_title === title)
      .map(audit => checks.find(check => check.check_id === audit.check_id)?.supporting_step)
    if (matches.length !== 1 || steps.some(step => !step)) return { failures: ['Classified supporting wording has no unique current scenario/declaration'] }
    return maskExactPairs(matches[0].block, steps)
  })
  const failures = masks.flatMap(mask => mask.failures)
  if (failures.length) return { content: text, failures }
  return { content: masks.reduce((view, mask) => view.replace(mask.original, mask.masked), normalizeContent(text)), failures: [] }
}

function completeCurrentProof(content, proof) {
  const hash = createHash('sha256').update(content).digest('hex')
  return proof.status === 'pass' && proof.plan_sha256 === hash && Array.isArray(proof.failures) && !proof.failures.length
    && proof.projection.ok && proof.occupancy?.ok && proof.technicalProof?.ok
    && proof.projection.plannedChecksByRowId instanceof Map && Array.isArray(proof.occupancy.occupancyAudit)
    && proof.rowProofs instanceof Map && proof.rowProofs.size === proof.projection.rows?.length
    && [...proof.rowProofs.values()].every(row => row.ok)
}

function maskExactPairs(block, steps) {
  const lines = block.split('\n')
  const payload = line => line.match(/^\s*[-*]\s+(.*)$/)?.[1].trim()
  const indent = line => line.match(/^\s*/)[0].length
  const matches = steps.map(step => lines.flatMap((line, index) => {
    if (payload(line) !== step.action.trim()) return []
    const next = lines.findIndex((value, ordinal) => ordinal > index && value.trim())
    return next >= 0 && indent(lines[next]) > indent(line) && payload(lines[next]) === step.expected.trim() ? [[index, next]] : []
  }))
  if (matches.some(values => values.length !== 1)) return { failures: ['Classified supporting wording pair is missing or ambiguous in current raw scenario'] }
  return { original: block, masked: lines.filter((_, index) => !matches.flat(2).includes(index)).join('\n'), failures: [] }
}
