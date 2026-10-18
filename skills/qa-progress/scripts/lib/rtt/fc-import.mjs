// Read saved FC works from the existing FC store (AC21/AC22). Verdict and
// lifecycle come from the durable snapshot; Track A gates never replace them.
export async function readFcWork(fcStore, workId) {
  const record = await fcStore.read(workId)
  if (!record) return null
  const snapshot = record.snapshot
  return { workId: snapshot.workId, issueKey: snapshot.jiraKey, verdict: snapshot.verdict ?? null,
    lifecycle: snapshot.lifecycle, attemptCount: snapshot.attempts?.length ?? 1,
    attemptId: snapshot.attemptId, target: snapshot.target, scope: snapshot.scope,
    revisionId: record.revisionId, digest: record.digest,
    relatedIdentities: snapshot.relatedIdentities ?? [], review: snapshot.review ?? { state: 'pending' } }
}

export async function importFcWorks(fcStore, workIds) {
  let works = []
  for (const workId of workIds) {
    const work = await readFcWork(fcStore, workId)
    if (work) works = [...works, work]
  }
  return works
}
