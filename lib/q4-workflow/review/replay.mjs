import { digestValue } from '../evidence/codec.mjs'

export function replayRecord(saved, request) {
  const replay = saved.history.find(record => record.sourceKey === request.sourceKey)
  if (!replay) return null
  const event = replay.snapshot.reviewOperation?.sourceKey === replay.sourceKey ? replay.snapshot.reviewOperation :
    replay.snapshot.correction?.sourceKey === replay.sourceKey ? replay.snapshot.correction : null
  if (event?.requestDigest !== digestValue(request)) throw new Error('SOURCE_CONFLICT')
  return replay
}
