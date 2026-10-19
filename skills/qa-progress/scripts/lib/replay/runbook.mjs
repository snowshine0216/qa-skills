// Scheduler-independent operator runbook (AC67).
export const RUNBOOK = {
  operations: ['collect', 'status', 'backfill', 'record', 'labels', 'draft-rca', 'review-batch',
    'carry-lessons', 'prepare-digest', 'select-goals', 'replay'],
  steps: [
    'Install/discover via qa-skills registry; run qa-progress --self-test',
    'collect --source-package <retained.json> --fixture-root <temp> for offline replay',
    'status --input <JSON> --fixture-root <temp> with "views": ["track-a"|"fix-attempts"|"rtt"|"repair-tasks"|"attribution"]',
    'record / labels / draft-rca / review-batch / carry-lessons / prepare-digest / select-goals as needed',
    'On STORE_BUSY or STALE_REVISION: wait for lock, re-read expectedRevision, retry once',
    'On uncertain label/delivery: reconcile before retry; never duplicate external effects',
    'Unset JIRA_*/GH_TOKEN/label/delivery config surfaces actionable gaps; disable prevents effects',
    'backfill restores retained records safely; replay is deterministic in a temp root',
  ],
  disable: 'Omit credentials and use --label-writer fake / --delivery-writer fake; real writers stay disabled.',
}
