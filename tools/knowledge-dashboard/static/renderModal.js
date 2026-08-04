import { escapeHtml } from './renderShared.js'

const rootPath = state => state.summary?.roots?.knowledge_display_root ?? state.summary?.roots?.knowledge_root ?? 'knowledge/'

const help = state => `<div class="modal-layer" data-modal-layer>
  <section class="dialog help-dialog" role="dialog" aria-modal="true" aria-labelledby="help-heading">
    <header class="dialog-header"><div><p class="eyebrow">Site introduction</p><h2 id="help-heading">How Knowledge Ops works</h2><p>Where the inventory, evaluation evidence, and retrieval results come from.</p></div><button id="modal-close" data-action="close-modal" aria-label="Close help">Close</button></header>
    <div class="dialog-body">
      <p class="help-intro">This local control room lets QA operators browse, synchronize, review, evaluate, and retrieve governed knowledge without treating raw source files as published knowledge.</p>
      <div class="help-flow">
        <article><strong>Inventory</strong><p>Reads operator-facing artifacts from <code>${escapeHtml(rootPath(state))}</code>. System manifests, snapshots, digests, indexes, and logs are excluded unless explicitly included.</p></article>
        <article><strong>Sync</strong><p>Scans every configured source tree across releases, reuses unchanged snapshots, and creates concise proposals for changed domain knowledge. It never approves or publishes automatically.</p></article>
        <article><strong>Reviews</strong><p>Approve queues a digest-bound proposal for application. Request changes requires an operator note and can be retracted. Reject preserves source evidence for audit but keeps the proposal out of retrieval.</p></article>
        <article><strong>Evaluations</strong><p>Loads pinned case definitions from <code>skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/cases/*.json</code>, then records the exact query, labels, snapshots, gates, and result for each case.</p></article>
        <article><strong>Retrieval lab</strong><p>Runs your free-form query against processed searchable knowledge in the inventory. Pending, rejected, source QA plans, and system files are not returned. Results include their artifact source and matching evidence.</p></article>
        <article><strong>Feedback</strong><p>Captures the query, selected result, and expected behavior as a digest-bound review task. Feedback never edits the corpus directly.</p></article>
      </div>
      <aside class="help-rule"><strong>Retrieval boundary</strong><p>All dashboard retrieval is local and corpus-backed. This interface does not search the internet or silently use unreviewed proposals.</p></aside>
    </div>
    <footer class="dialog-actions"><button class="primary" data-action="close-modal">Got it</button></footer>
  </section>
</div>`

export const renderModal = state => state.modalStack?.at(-1)?.id === 'help' ? help(state) : ''
