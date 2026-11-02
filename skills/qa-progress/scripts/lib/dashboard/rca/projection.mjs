import { calendarRange } from '../calendar/dates.mjs'
import { projectRcaMembership } from './membership.mjs'
import { projectRcaStages } from './stage-projection.mjs'
export function projectRcaRange({ records, sources, range, now }) {
  return { membership: projectRcaMembership({ records, sources, now }),
    stages: projectRcaStages({ sources, range }),
    days: range.days.map(date => ({ date, ...projectRcaStages({ sources, range: calendarRange(date, date) }) })) }
}
