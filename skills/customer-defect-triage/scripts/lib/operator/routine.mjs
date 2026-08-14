import { deriveMaterialDeltas } from '../notification/delta.mjs'

export const buildRoutineChannelPayload = ({ channel, previous, next }) => Object.freeze({
  channel,
  kind: 'routine',
  title: 'Customer Defect Triage',
  items: Object.freeze(deriveMaterialDeltas({ previous, next }).map((delta) => Object.freeze({
    kind: delta.kind,
    issueKey: delta.issueKey,
    actionId: delta.actionId,
  }))),
})

export const countRoutineChannelNames = (payload, directory) => {
  const blob = JSON.stringify(payload)
  return (directory.operators ?? [])
    .filter((row) => row.displayName && blob.includes(row.displayName))
    .length
}
