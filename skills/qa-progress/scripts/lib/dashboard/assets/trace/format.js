'use strict'
{
// M3: shared trace formatting. Every instant is shown in Asia/Shanghai, the dashboard's calendar zone.
const instant = value => typeof value === 'string' ? Date.parse(value.replace(/([+-]\d\d)(\d\d)$/, '$1:$2')) : NaN
const shanghaiIso = value => { const ms = instant(value); return Number.isFinite(ms) ? new Date(ms + 8 * 3600000).toISOString() : null }
// "11-04 09:50:54", or the raw value when it cannot be parsed.
const shanghai = value => { const iso = shanghaiIso(value); return iso ? `${iso.slice(5, 10)} ${iso.slice(11, 19)}` : String(value ?? 'not recorded') }
const clock = value => shanghaiIso(value)?.slice(11, 19) ?? 'not recorded'
const sameDay = (left, right) => shanghaiIso(left)?.slice(0, 10) === shanghaiIso(right)?.slice(0, 10)
function duration(ms) {
  if (!Number.isFinite(ms)) return 'duration not recorded'
  const seconds = Math.round(ms / 1000)
  if (seconds < 60) return `${seconds} s`
  return `${Math.floor(seconds / 60)} min ${seconds % 60} s`
}
const millis = value => Number.isFinite(value) ? `${value.toLocaleString('en-US')} ms` : 'not timed'
const plural = (count, word, many = `${word}s`) => `${count} ${count === 1 ? word : many}`
globalThis.qaTraceFormat = { shanghai, clock, sameDay, duration, millis, plural }
}
