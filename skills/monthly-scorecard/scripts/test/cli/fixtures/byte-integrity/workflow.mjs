import { mkdirSync, writeFileSync, readFileSync, cpSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { NODE_TIMEOUT_MS } from '../../../../../../../test-support/childTimeouts.mjs'
import { setup, request as weeklyRequest } from '../../../../../../../lib/q4-workflow/tests/reporting/weekly/fixtures/accepted-preview.mjs'
import { request as monthlyRequest, supplied } from '../../../../../../../lib/q4-workflow/tests/reporting/monthly/fixtures/workflow.mjs'
import { authored } from '../../../../../../../lib/q4-workflow/tests/reporting/shared/fixtures/source-bundle.mjs'
import { reviewRequest } from '../../../../../../../lib/q4-workflow/tests/reporting/shared/fixtures/draft.mjs'
import { readWeeklyAlignment } from '../../../../../../../lib/q4-workflow/reporting/weekly/workflow.mjs'
import { readMonthlyScorecard } from '../../../../../../../lib/q4-workflow/reporting/monthly/workflow.mjs'
import { digestBytes } from '../../../../../../../lib/q4-workflow/evidence/codec.mjs'
import { tree, retainReceipt } from '../pending-publication/history.mjs'

export { tree, digestBytes }
const bin = fileURLToPath(new URL('../../../../../../../bin/qa-skills', import.meta.url))
export async function fixture(selector) {
  const f = await setup(), inputs = join(f.root, 'inputs'), input = join(inputs, 'request.json')
  mkdirSync(inputs)
  const skill = selector === 'weekly' ? 'weekly-alignment' : 'monthly-scorecard', id = selector + '-fixture'
  const invoke = (mode, request) => {
    if (request !== undefined) writeFileSync(input, JSON.stringify(request))
    const args = mode === 'read' ? ['read', '--id', id] : [mode, '--input', input]
    const argv = [bin, 'run', skill, ...args, '--fixture-root', f.root], before = authoritativeTree(f.root), startedAt = new Date().toISOString()
    const child = spawnSync('bash', argv, { cwd: inputs, encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
      env: { ...process.env, CI: '1', QA_SKILLS_TELEMETRY: 'off', QA_SKILLS_QUIET: '1' } })
    const result = JSON.parse(child.stdout.trim().split('\n').at(-1) || '{}')
    const receipt = { argv: ['bash', ...argv], cwd: inputs, startedAt, endedAt: new Date().toISOString(),
      exit: child.status, result, request, stdout: child.stdout, stderr: child.stderr, before, after: authoritativeTree(f.root) }
    retainReceipt(receipt)
    return receipt
  }
  const started = invoke('start', (selector === 'weekly' ? weeklyRequest : monthlyRequest)(f.inventoryRef))
  if (started.exit !== 0) throw new Error(JSON.stringify(started))
  const source = (selector === 'weekly' ? authored : supplied)(started.result)
  const markdown = source[selector].markdown + '\nControlled Unicode fixture marker: \uFFFD.\n'
  const originalBytes = Buffer.from(markdown), sourcePath = join(f.root, 'authoring', 'unicode-source.md')
  writeFileSync(sourcePath, originalBytes)
  const { markdown: omitted, ...document } = source[selector]
  const sourceAuthored = { ...source, [selector]: { ...document, path: 'unicode-source.md', sha256: digestBytes(originalBytes) } }
  const adoption = { apiVersion: 'q4-workflow/v1', permitted: true, id, expectedRevision: started.result.revisionId,
    sourceKey: 'fixture:byte-integrity:adopt', actor: 'fixture-author', adoptedAt: '2026-10-16T16:07:00+08:00', authored: sourceAuthored }
  const apiRead = () => (selector === 'weekly' ? readWeeklyAlignment : readMonthlyScorecard)({ id }, { store: f.store })
  return { ...f, selector, id, invoke, started, adoption, sourcePath, originalBytes, apiRead }
}
export const authoritativeTree = root => tree(root).filter(row => !row.path.startsWith('inputs/'))
export async function completed(selector) {
  const f = await fixture(selector), adopted = f.invoke('resume', f.adoption)
  if (adopted.exit !== 0) { f.cleanup(); throw new Error(JSON.stringify(adopted)) }
  const reviewed = f.invoke('review', reviewRequest(adopted.result))
  if (reviewed.exit !== 0) { f.cleanup(); throw new Error(JSON.stringify(reviewed)) }
  return { ...f, adopted, reviewed }
}
export function malformedReplacement(path) {
  const original = readFileSync(path), marker = Buffer.from('\uFFFD'), offset = original.indexOf(marker)
  if (offset < 0) throw new Error('UNICODE_FIXTURE_MARKER_MISSING')
  const changed = Buffer.concat([original.subarray(0, offset), Buffer.from([0xff]), original.subarray(offset + marker.length)])
  if (original.equals(changed) || original.toString('utf8') !== changed.toString('utf8')) throw new Error('BYTE_SUBSTITUTION_NOT_LOSSY_EQUIVALENT')
  writeFileSync(path, changed)
  return { originalSha256: digestBytes(original), currentSha256: digestBytes(changed), originalBytes: original.length,
    currentBytes: changed.length, replacementOffset: offset, originalHex: 'efbfbd', currentHex: 'ff', decodedStringsEqual: true,
    originalRaw: original, currentRaw: changed }
}
export function captureCase(label, f, evidence) {
  const root = process.env.T17_EVIDENCE_ROOT
  if (!root) return
  const path = join(root, label); mkdirSync(path, { recursive: true })
  cpSync(f.root, join(path, 'state'), { recursive: true })
  const { originalRaw, currentRaw, ...tamper } = evidence.tamper
  writeFileSync(join(path, 'original-literal.bin'), originalRaw)
  writeFileSync(join(path, 'current-literal.bin'), currentRaw)
  writeFileSync(join(path, 'case.json'), JSON.stringify({ selector: f.selector, id: f.id,
    originalSourceSha256: digestBytes(f.originalBytes), originalSourceHex: f.originalBytes.toString('hex'),
    syntheticFixtureOnly: true, ...evidence, tamper }, null, 2) + '\n')
}
