// Direct empirical confirmation of deferred nits #3, #4, #5 against the real modules.
import { writeFileSync, rmSync } from 'node:fs'
import { redactEvidence } from '../../../skills/qa-browser-test/scripts/lib/defectFingerprint.mjs'
import { dedupeSignals } from '../../../skills/qa-browser-test/scripts/lib/errorChannel.mjs'
import { readDefects } from '../../../skills/qa-browser-test/scripts/lib/productDefectStore.mjs'

// nit #3 — redactEvidence is string-only: passing an object silently skips redaction.
const evidenceObj = { message: 'Authorization: Bearer SECRET_TOKEN_LEAK', url: 'https://host.labs.microstrategy.com/x' }
const out3 = redactEvidence(evidenceObj)
console.log('nit#3 redactEvidence(object) returns same ref unredacted:', out3 === evidenceObj)
console.log('nit#3 secret still present:', JSON.stringify(out3).includes('SECRET_TOKEN_LEAK'))

// nit #5 — dedupeSignals channels is a Set; JSON.stringify drops it.
const deduped = dedupeSignals([
  { channel: 'console', level: 'error', url: 'https://x/api', status: 500, message: 'a', ts: 1 },
  { channel: 'network', level: 'error', url: 'https://x/api', status: 500, message: 'b', ts: 2 },
])
console.log('nit#5 channels is Set:', deduped[0].channels instanceof Set, '-> size', deduped[0].channels.size)
console.log('nit#5 JSON.stringify drops it:', JSON.stringify(deduped[0]).includes('"channels"') ? 'kept' : 'LOST',
  '->', JSON.parse(JSON.stringify(deduped[0])).channels)

// nit #4 — readDefects aborts the whole read on one corrupt JSONL line.
const f = new URL('./fixtures/corrupt-probe.jsonl', import.meta.url).pathname
writeFileSync(f, [
  JSON.stringify({ detected_at: 't', scenario_id: 's', severity: 'low', title: 'ok', fingerprint: 'fp', source: 'x', observed: 'o', expected: 'e', evidence: 'ev', triage_state: 'new' }),
  '{ this is not valid json',
  JSON.stringify({ detected_at: 't2', scenario_id: 's2', severity: 'low', title: 'ok2', fingerprint: 'fp2', source: 'x', observed: 'o', expected: 'e', evidence: 'ev', triage_state: 'new' }),
].join('\n') + '\n')
try {
  const all = await readDefects(f)
  console.log('nit#4 readDefects survived corrupt line, count:', all.length)
} catch (e) {
  console.log('nit#4 readDefects THREW on corrupt line:', e.constructor.name, '-', e.message.slice(0, 60), '(no line/file context)')
}
rmSync(f, { force: true })
