import { rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { sha256 } from '../../../../lib/dashboard/source.mjs'
import { fixture, providerPackage, issue, comment } from './provider.mjs'
import { readRttSource } from '../../../../lib/dashboard/rtt/evidence.mjs'
import { captureRtt } from '../../../../lib/dashboard/rtt/capability.mjs'
import { admitApplicationRecords, readCalendarEvidence, readRetainedRecord } from '../../../../lib/dashboard/record-store.mjs'
import { projectCalendar } from '../../../../lib/dashboard/calendar/projection.mjs'
import { calendarRange } from '../../../../lib/dashboard/calendar/dates.mjs'

export function repeatedPackage({ closed = false, reverse = false, alias = false } = {}) {
  const comments = [comment('e1', '25', 'failed', 'fix-not-working — E1 original'),
    comment('e2', '26', 'failed', 'regression-found — E2 original')]
  if (closed) comments.push(comment('e3', '27', 'pass', 'not-reproducible — E3 original'))
  const key = alias ? 'NEW-2' : 'OLD-1'
  const pkg = providerPackage([issue(reverse ? comments.toReversed() : comments, closed ? 'pass' : 'failed', '42', key)])
  pkg.changelog[key] = { values: closed ? [{ id: 'closed', created: '2026-10-27T09:59:00+0800',
    items: [{ field: 'labels', fromString: 'ai-verify-failed', toString: 'ai-verify-pass' }] }] : [] }
  return pkg
}

export async function enumerationFixture(options) {
  const f = fixture(repeatedPackage(options)), range = calendarRange('2026-10-25', '2026-10-27')
  const acquired = await readRttSource({ root: f.root, rtt: f.rtt, captured: captureRtt(f.rtt), request: { window: range } })
  const admit = (sources = [acquired.source]) => admitApplicationRecords({ root: f.root, dbPath: f.appDbPath, sources })
  const query = (start = '25', end = start) => projectCalendar({ ...readCalendarEvidence({ dbPath: f.appDbPath }),
    range: calendarRange(`2026-10-${start}`, `2026-10-${end}`) })
  await admit()
  const acquire = async (pkg, observedAt = f.rtt.observedAt) => {
    const bytes = JSON.stringify(pkg), path = `provider-${sha256(bytes)}.json`
    writeFileSync(join(f.root, path), bytes)
    const rtt = { ...f.rtt, package: { path, sha256: sha256(bytes) }, observedAt }
    return readRttSource({ root: f.root, rtt, captured: captureRtt(rtt), request: { window: range } })
  }
  return { ...f, acquired, acquire, admit, query, record: recordId => readRetainedRecord({ dbPath: f.appDbPath, recordId }),
    close: () => rmSync(f.root, { recursive: true, force: true }) }
}
