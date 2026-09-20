import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { canonicalJsonBytes, sha256 } from '../spineEvidence/spineCoverageReceipt.mjs'
import { dispatchManifest, readJsonBytes, writeJson } from './io.mjs'

export async function writeSpineDispatch(root, spec) {
  const path = join(root, `.review-replay-${spec.label}.manifest.json`)
  await writeJson(path, dispatchManifest(spec))
  return { status: 'dispatch_ready', manifestPath: path, step: spec.label }
}

export function candidateSpec(root, family, featureId) {
  const outputFile = join(root, 'context', `spine_source_candidates_${family}.json`)
  const task = [
    `Inspect only copied ${family} evidence declared by ${join(root, 'effective-source-snapshot.json')} for ${featureId}.`,
    'Enumerate sources and typed source obligations with exact hash-bound source refs. Do not use live connectors.',
    `Write only qpo source-candidate JSON to ${outputFile}.`,
  ].join('\n')
  const names = { github: 'qa-evidence-github', confluence: 'qa-evidence-confluence', jira: 'qa-evidence-jira', figma: 'qa-evidence-figma' }
  return { agentName: names[family] ?? 'qa-coverage-mapper', label: `source-${family}`, task, outputFile }
}

export function sourceReviewSpec(root, featureId) {
  const outputFile = join(root, 'context', 'spine_source_review.json')
  return { agentName: 'qa-reviewer', label: 'source-review', outputFile, task: [
    `Independently review every copied source and candidate obligation for ${featureId}.`,
    `Read ${join(root, 'context', 'spine_source_manifest.json')} and ${join(root, 'context', 'spine_source_obligations.json')}.`,
    'Return accepted or changes_required with exact manifest/obligation hashes, source dispositions, missing families and concrete source-span findings.',
    `Write only review JSON to ${outputFile}.`,
  ].join('\n') }
}

export function resolverSpec(root, featureId) {
  const outputFile = join(root, 'coverage_spine_candidate.json')
  return { agentName: 'qa-spine-resolver', label: 'spine-resolver', outputFile, task: [
    `Resolve a repaired coverage spine for ${featureId} from the accepted source obligations and copied decisions.`,
    `Write the spine to ${outputFile} and bindings to ${join(root, 'context', 'spine_obligation_bindings.json')}.`,
    'Represent, prove equivalent, exclude with current authority, or leave unresolved every obligation. Preserve required client metadata.',
  ].join('\n') }
}

export async function spineReviewSpec(root, featureId) {
  const paths = { obligations: join(root, 'context', 'spine_source_obligations.json'), bindings: join(root, 'context', 'spine_obligation_bindings.json'),
    spine: join(root, 'coverage_spine_candidate.json'), source_review: join(root, 'context', 'spine_source_review.json'),
    decision_snapshot: join(root, 'context', 'spine_decision_snapshot.json') }
  const digests = {}
  for (const [role, path] of Object.entries(paths)) digests[`${role === 'decision_snapshot' ? 'decisions' : role}_sha256`] = sha256(await readFile(path, 'utf8'))
  const outputFile = join(root, 'context', 'spine_obligation_review.json')
  return { agentName: 'qa-reviewer', label: 'spine-review', outputFile, task: [
    `Independently review source-to-spine bindings for ${featureId}.`,
    `Read ${Object.values(paths).join(', ')}. Bind these exact digests: ${JSON.stringify(digests)}.`,
    `Write accepted or changes_required review JSON to ${outputFile}.`,
  ].join('\n'), digests }
}

export async function ensureDecisionSnapshot(root) {
  const decisions = (await readJsonBytes(join(root, 'clarification', 'decisions.json'), 'copied decisions')).value
  const value = { presence: 'present', decisions }
  await writeJson(join(root, 'context', 'spine_decision_snapshot.json'), value)
  return { value, bytes: canonicalJsonBytes(value) }
}
