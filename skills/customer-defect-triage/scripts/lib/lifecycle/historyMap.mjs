const KIND_MAP = Object.freeze({
  'retained-qualifying-event': 'status_transition',
  'status-transition': 'status_transition',
  'no-progress-threshold': 'scheduler_fetch',
  'scheduler-fetch': 'scheduler_fetch',
  'cosmetic-update': 'cosmetic',
  'unchanged-model-rerun': 'unchanged_model_rerun',
  'notification-delivery': 'teams_delivery',
  'warning-acknowledgement': 'warning_acknowledgement',
  'cosmetic-text': 'cosmetic',
})

const mappedKind = (event) => KIND_MAP[event?.kind] ?? event?.kind ?? null

export const mapHistoryEvent = (event) => {
  if (event?.kind === 'lifecycle-enter') {
    return { at: event.at, enteredAt: event.at, inTriage: true, field: event.field, eventId: event.eventId }
  }
  if (event?.kind === 'lifecycle-exit') {
    return { at: event.at, inTriage: false, eventId: event.eventId }
  }
  const kind = mappedKind(event)
  return {
    at: event.at, kind, field: event.field ?? (kind === 'status_transition' ? 'status' : event.field),
    eventId: event.eventId,
  }
}

export const mapSourceHistory = (item) => {
  const history = item?.sourceHistory ?? []
  const identity = { issueKey: item.issueKey, createdAt: item.createdAt, fetchAt: item.fetchAt }
  if (item?.reconstructableEntry === false) {
    return [{ ...identity, inTriage: true }, ...history.map(mapHistoryEvent)]
  }
  return history.map((event) => {
    const mapped = mapHistoryEvent(event)
    return event.kind === 'lifecycle-enter' ? { ...identity, ...mapped } : mapped
  })
}

export const mapCommand = (command) => {
  const complete = command?.kind === 'assignment-complete'
  const observed = command?.observedWrite
  return {
    commandId: command.eventId,
    actionKind: 'assign',
    state: complete ? 'completed' : 'partial',
    unresolved: !complete,
    remoteWrites: {
      assignee: complete || observed === 'assignee',
      serviceComment: complete || observed === 'comment',
    },
    observedAssignee: observed === 'assignee',
    observedComment: observed === 'comment',
    completedAt: complete ? command.at : null,
    at: command.at,
  }
}

export const mapReceipt = (receipt) => ({
  channel: receipt.channel,
  status: receipt.status === 'included' ? 'success' : receipt.status,
  kind: 'inclusion',
  commandId: receipt.commandId ?? null,
  journalEventId: receipt.journalEventId,
})
