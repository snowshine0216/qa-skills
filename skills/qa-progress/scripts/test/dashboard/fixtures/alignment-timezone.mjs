import { fixture, report } from './alignment-http.mjs'

const details = [
  ['NO-TZ', '2026-10-25T20:30:00'], ['DATE-ONLY', '2026-10-26'],
  ['INVALID-DATE', '2026-02-30T20:30:00Z'], ['ROLLED-HOUR', '2026-10-25T24:00:00Z'],
  ['OFFSET', '2026-10-26T04:30:00+08:00'], ['COMPACT-OFFSET', '2026-10-26T04:30:00+0800'],
  ['UTC', '2026-10-25T20:30:00Z'], ['OUTSIDE', '2026-10-26T20:30:00Z']
].map(([item, time]) => ({ item, time, outcome: 'failed' }))
const h = await fixture([['daily', report(details)]])
try {
  await h.change('date', '2026-10-26')
  process.stdout.write(JSON.stringify({
    intake: h.intake,
    keys: [...h.doc.querySelectorAll('#detail-rtt .key')].map(row => row.textContent),
    detail: h.doc.querySelector('#detail-rtt').textContent,
    failed: h.doc.querySelector('.row .fail').textContent
  }))
} finally { await h.close() }
