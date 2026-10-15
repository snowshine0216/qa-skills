function localParts(now) {
  const formatter = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
    weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
  return Object.fromEntries(formatter.formatToParts(new Date(now)).filter(part => part.type !== 'literal').map(part => [part.type, part.value]))
}
export function projectContact(now, triggers, calendar = { status: 'unknown' }) {
  const local = localParts(now), date = [local.year, local.month, local.day].join('-')
  const weekday = !['Sat', 'Sun'].includes(local.weekday), hour = Number(local.hour), minute = Number(local.minute)
  const verified = calendar.status === 'verified' && date >= calendar.from && date <= calendar.through
  const exclusion = verified && calendar.holidays?.includes(date) ? 'holiday' : verified && calendar.leaveDates?.includes(date) ? 'leave' : null
  const window = weekday && hour >= 9 && hour < 18 && !exclusion
  const eligibleReasons = triggers.filter(reason => reason === 'event' || reason === 'daily' && hour >= 10 ||
    reason === 'weekly' && local.weekday === 'Fri' && hour >= 16)
  const permitted = window && eligibleReasons.length > 0
  return { state: permitted ? 'permitted' : 'queued', timezone: 'Asia/Shanghai', date, localTime: local.hour + ':' + local.minute,
    weekday: local.weekday, window, eligibleReasons, exclusion,
    calendarGaps: verified ? [] : ['Holiday/leave coverage not verified for this day'],
    calendarSource: verified ? calendar.source : null, scheduleConfigured: false }
}
