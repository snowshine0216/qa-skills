import { largeProjection } from '../snapshot/fixtures.mjs'
import { biFixture } from './bi-fixture.mjs'
import { createTriageServer } from '../../lib/http/server.mjs'
import { applyAssignment, liveSnapshot, pendingSnapshot } from './fixtures.mjs'
import {
  noProgressCommentedSnapshot, noProgressCommentsSnapshot, noProgressIncompleteSnapshot,
  noProgressRefreshNeededSnapshot,
} from './no-progress-fixtures.mjs'

const createAssignHold = () => {
  let resolve = () => {}
  const promise = new Promise((done) => { resolve = done })
  return { promise, resolve }
}

export const startFixtureServer = async () => {
  const biSnapshot = await biFixture()
  const othersEmptySnapshot = await biFixture({ empty: true })
  const othersManagedSnapshot = await biFixture({ resolved: true })
  let snapshot = liveSnapshot()
  let assignMode = 'complete'
  let held = null
  const releaseAssign = () => {
    held?.resolve()
    held = null
  }
  const holdAssign = () => {
    if (!held) held = createAssignHold()
  }
  const server = createTriageServer({
    readProjection: async () => snapshot,
    assignmentAdapter: {
      assign: async ({ issueKey, body }) => {
        const pending = held
        if (pending) await pending.promise
        if (assignMode === 'stale') {
          return { status: 409, body: { error: 'stale_revision', issueKey } }
        }
        const mode = assignMode === 'pending' ? 'pending' : 'complete'
        snapshot = applyAssignment(snapshot, issueKey, body, mode)
        if (mode === 'pending') {
          return {
            status: 202,
            body: { issueKey, state: 'assignment_reconciliation_required', selectedAccountId: body.selectedAccountId },
          }
        }
        return { status: 200, body: { issueKey, state: 'completed', selectedAccountId: body.selectedAccountId } }
      },
      repairAssignmentComment: async ({ issueKey, body }) => ({
        status: 200,
        body: { issueKey, state: 'completed', commandId: body?.commandId ?? null },
      }),
    },
  })
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  const { port } = server.address()
  return {
    url: `http://127.0.0.1:${port}`,
    holdAssign,
    releaseAssign,
    reset() {
      releaseAssign()
      snapshot = liveSnapshot()
      assignMode = 'complete'
    },
    use(name) {
      if (name === 'confirmed-groups') snapshot = largeProjection()
      else if (name === 'bi') snapshot = biSnapshot
      else if (name === 'others-empty') snapshot = othersEmptySnapshot
      else if (name === 'others-managed') snapshot = othersManagedSnapshot
      else if (name === 'pending') snapshot = pendingSnapshot()
      else if (name === 'no-progress-comments') snapshot = noProgressCommentsSnapshot()
      else if (name === 'incomplete') snapshot = noProgressIncompleteSnapshot()
      else if (name === 'refresh-needed') snapshot = noProgressRefreshNeededSnapshot()
      else if (name === 'no-progress-commented') snapshot = noProgressCommentedSnapshot()
      else snapshot = liveSnapshot()
      assignMode = name === 'stale' ? 'stale' : name === 'pending-write' ? 'pending' : 'complete'
    },
    close: () => new Promise((resolve) => server.close(resolve)),
  }
}
