const INSTANT = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/
export function instant(value) {
  if (typeof value !== 'string' || !INSTANT.test(value) || !Number.isFinite(Date.parse(value))) return false
  const [year, month, day, hour] = [value.slice(0, 4), value.slice(5, 7), value.slice(8, 10), value.slice(11, 13)].map(Number)
  const calendar = new Date(Date.UTC(year, month - 1, day))
  return year >= 1000 && calendar.getUTCFullYear() === year && calendar.getUTCMonth() === month - 1 && calendar.getUTCDate() === day && hour < 24
}
export const inWindow = (value, window) => instant(value) && Date.parse(value) >= Date.parse(window.start) && Date.parse(value) < Date.parse(window.end)
export function dailyWindow(input) {
  if (!input || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,100}$/.test(input.runId ?? '') || !instant(input.now) ||
    ![input.actor, input.principal].every(value => typeof value === 'string' && value.trim()) || !Array.isArray(input.sources) ||
    (input.scheduledAt !== undefined && !instant(input.scheduledAt))) throw new Error('INVALID_REQUEST')
  return { start: new Date(Date.parse(input.now) - 86400000).toISOString(), end: new Date(input.now).toISOString(),
    bounds: '[start,end)', timeZone: 'Asia/Shanghai' }
}
