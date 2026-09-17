import { createPublishedReadOptions } from '../../../lib/http/publishedReaders.mjs'
import { createTrendsHttpOptions } from '../../../lib/http/serve.mjs'
import { createTrendsServer } from '../../../lib/http/server.mjs'
import { readCurrent } from '../../../lib/refresh/pointer.mjs'
import { readReleaseBundle } from '../../../lib/refresh/releaseBundle.mjs'
import { snapshotDir } from '../../../lib/refresh/store.mjs'

const listen = (server, { host, port }) => new Promise((resolveListen, reject) => {
  server.once('error', reject)
  server.listen(port, host, resolveListen)
})

const close = server => new Promise((resolveClose, reject) => {
  server.close(error => error ? reject(error) : resolveClose())
})

async function preparedFindings(outputRoot) {
  const current = await readCurrent(outputRoot)
  const bundle = await readReleaseBundle(snapshotDir(outputRoot, current.snapshotId), '25.12')
  return bundle.artifacts['prevention.json'] ?? { actions: [] }
}

function withPreparedActions(projection, prevention) {
  const existing = projection.analytics?.prevention?.recommendations ?? []
  const byId = new Map(existing.map(row => [row.actionId, row]))
  const actions = prevention.actions ?? []
  const ids = new Set(actions.map(row => row.actionId))
  const projected = actions.map(action => ({
    ...byId.get(action.actionId), ...structuredClone(action),
    decision: byId.get(action.actionId)?.decision ?? action.actionId,
    actionState: action.state, verificationStatus: action.verification?.status,
  }))
  return { ...projection, analytics: { ...projection.analytics, prevention: {
    ...projection.analytics?.prevention, actions: structuredClone(actions),
    recommendations: [...projected, ...existing.filter(row => !ids.has(row.actionId))],
    automaticReleaseClearance: false,
  } } }
}

function revisionReader(outputRoot, candidateRevision, prevention) {
  const readers = createPublishedReadOptions({ outputRoot })
  return async (...args) => {
    const projection = await readers.readProjection(...args)
    return projection?.error || projection == null
      ? projection : { ...withPreparedActions(projection, prevention), candidateRevision }
  }
}

export async function startPreparedServerRuntime({
  fixtureRoot, candidateRevision, host = '127.0.0.1', port = 0,
}) {
  const prevention = await preparedFindings(fixtureRoot)
  const readProjection = revisionReader(fixtureRoot, candidateRevision, prevention)
  const server = createTrendsServer(createTrendsHttpOptions({
    outputRoot: fixtureRoot,
    runtime: { readProjection },
  }))
  await listen(server, { host, port })
  return {
    url: `http://${host}:${server.address().port}`,
    close: () => close(server),
  }
}
