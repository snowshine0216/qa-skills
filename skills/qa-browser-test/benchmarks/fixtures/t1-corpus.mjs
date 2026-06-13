// T1 trace-replay corpus — BCED-4819, state-sequenced (design §6.10 / §13).
//
// Ground truth: the 6 open High defects + negative controls, derived from
// output/defects-analysis/BCED-4819/BCED-4819_REPORT_FINAL.md.
//
// Provenance (design §6.10 "fixture provenance is an artifact"): every defect case cites
// its BCED key AND the cross-functional pattern_id / failure class it exercises — not the
// BCED key alone. Each case carries the captured/observed STATE for its positive sequence
// (post-copy / post-undo / post-reopen). This validates detection LOGIC given the captures;
// it does NOT prove a live run produces those captures (that is T2, blocked on a pinned
// defective MSTR build — see docs/2026-06-11-qa-browser-phase2-oracle/SKIPPED.md).
//
// kind:
//   'c3'           — error-channel capture (console/network) → replayC3
//   'c1'           — invariant oracle (operation_class bind + runtime gate + pre/post) → replayC1
//   'intermittency'— per-retry signal arrays → classifyIntermittency

const HOST = 'https://[REDACTED_HOST]/MicroStrategyLibrary'

// Conservative allowlist — only known telemetry noise; everything else is kept.
export const t1Allowlist = [{ id: 'telemetry', urlPattern: '/telemetry/', reason: 'known analytics beacon' }]

export const t1Corpus = {
  allowlist: t1Allowlist,
  cases: [
    // ── C3: hard errors (console / network) ────────────────────────────────
    {
      key: 'BCED-5979',
      severity: 'high',
      kind: 'c3',
      sequence: 'post-copy',
      operation: 'Copy Group',
      pattern_id: 'xf_copy_operation_no_uncaught_js_exception',
      label: 'Copy group with active filter → JS crash (AG.getFilterType is not a function)',
      capture: {
        consoleEvents: [
          { kind: 'console', type: 'log', text: 'duplicate group: building member set', url: HOST },
          { kind: 'pageerror', text: 'TypeError: AG.getFilterType is not a function' },
        ],
        networkEvents: [
          { kind: 'requestfinished', url: `${HOST}/api/documents/F94830/instances`, status: 200, statusText: 'OK' },
        ],
      },
      expect: { fired: true, channel: 'console', messageMatch: 'AG\\.getFilterType is not a function', count: 1 },
    },
    {
      key: 'BCED-5986',
      severity: 'high',
      kind: 'c3',
      sequence: 'post-copy-to',
      operation: 'Copy To',
      pattern_id: 'xf_copy_to_chapter_no_server_error',
      label: 'Copy group to existing chapter → server "invalid argument" 400 (console echo collapsed)',
      capture: {
        consoleEvents: [
          { kind: 'console', type: 'error', text: 'Failed to load resource: the server responded with a status of 400 (Bad Request)' },
        ],
        networkEvents: [
          { kind: 'requestfinished', url: `${HOST}/api/documents/F94830/chapters/copy`, status: 400, statusText: 'You have included an invalid argument' },
        ],
      },
      expect: { fired: true, channel: 'network', status: 400, messageMatch: 'invalid argument', count: 1 },
    },

    // ── C1: silent invariant violations (the oracle catches what the error channel can't) ──
    {
      key: 'BCED-5982',
      severity: 'high',
      kind: 'c1',
      sequence: 'pre/post-copy',
      operation: 'Copy Group',
      label: 'Attribute/Metric Selector push behavior silently changes after copy',
      invariants: [{
        pattern_id: 'xf_selector_push_behavior_parity_on_copy',
        invariant_index: 0,
        operation_class: ['copy'],
        property: 'selector_push_behavior',
        check: 'unchanged',
      }],
      states: {
        runtimeFacts: { co_copied: true, group_vs_lone: 'group' },
        pre: { selector_push_behavior: 'filter_to' },
        post: { selector_push_behavior: 'replace' },
      },
      expect: { fired: true, invMatch: 'xf_selector_push_behavior_parity_on_copy' },
    },
    {
      key: 'BCED-5983',
      severity: 'high',
      kind: 'c1',
      sequence: 'pre/post-copy',
      operation: 'Copy Group',
      label: 'Element Filter loses target visualization binding inside Panel Stack after copy',
      invariants: [{
        pattern_id: 'xf_element_filter_target_binding_parity_on_copy',
        invariant_index: 0,
        operation_class: ['copy'],
        property: 'target_binding',
        check: 'unchanged',
      }],
      states: {
        runtimeFacts: { co_copied: true, group_vs_lone: 'group' },
        pre: { target_binding: 'viz_2' },
        post: { target_binding: null },
      },
      expect: { fired: true, invMatch: 'xf_element_filter_target_binding_parity_on_copy' },
    },
    {
      key: 'BCED-5987',
      severity: 'high',
      kind: 'c1',
      sequence: 'post-undo',
      operation: 'Move To',
      label: 'Undo of "Move To" destroys the original group + visualizations (not restored)',
      invariants: [{
        pattern_id: 'xf_undo_move_restores_source_group',
        invariant_index: 0,
        operation_class: ['move'],
        property: 'original_group_restored',
        check: 'expect_true',
      }],
      states: {
        runtimeFacts: { co_copied: false, group_vs_lone: 'group' },
        pre: { original_group_restored: true },
        post: { original_group_restored: false },
      },
      expect: { fired: true, invMatch: 'xf_undo_move_restores_source_group' },
    },
    {
      key: 'BCED-5989',
      severity: 'high',
      kind: 'c1',
      sequence: 'post-reopen',
      operation: 'Move Group',
      label: 'Residual empty group frame persists on the source page after Move Group',
      invariants: [{
        pattern_id: 'xf_move_group_no_residual_source_frame',
        invariant_index: 0,
        operation_class: ['move'],
        property: 'residual_frame_present',
        check: 'expect_false',
      }],
      states: {
        runtimeFacts: { co_copied: false, group_vs_lone: 'group' },
        pre: { residual_frame_present: false },
        post: { residual_frame_present: true },
      },
      expect: { fired: true, invMatch: 'xf_move_group_no_residual_source_frame' },
    },

    // ── Negative controls — must fire NOTHING ──────────────────────────────
    {
      key: 'NEG-clean-copy',
      severity: 'n/a',
      kind: 'c3',
      sequence: 'post-copy',
      operation: 'Copy To',
      label: 'Clean copy: info logs + 200 + telemetry 503 (suppressed)',
      capture: {
        consoleEvents: [
          { kind: 'console', type: 'log', text: 'group copied', url: HOST },
          { kind: 'console', type: 'info', text: 'render complete', url: HOST },
        ],
        networkEvents: [
          { kind: 'requestfinished', url: `${HOST}/api/documents/F94830/instances`, status: 200, statusText: 'OK' },
          { kind: 'requestfinished', url: `${HOST}/telemetry/collect`, status: 503, statusText: 'Service Unavailable' },
        ],
      },
      expect: { fired: false, suppressedCount: 1 },
    },
    {
      key: 'NEG-lone-selector-clean',
      severity: 'n/a',
      kind: 'c1',
      sequence: 'pre/post-copy',
      operation: 'Copy Group',
      label: 'Lone selector born un-targeted: nothing to lose (binds, gate closed)',
      invariants: [{
        pattern_id: 'xf_element_filter_target_binding_parity_on_copy',
        invariant_index: 0,
        operation_class: ['copy'],
        property: 'target_binding',
        check: 'unchanged',
      }],
      states: {
        runtimeFacts: { co_copied: false, group_vs_lone: 'lone' },
        pre: { target_binding: null },
        post: { target_binding: null },
      },
      expect: { fired: false },
    },
    {
      key: 'NEG-lone-selector-noisy',
      severity: 'n/a',
      kind: 'c1',
      sequence: 'pre/post-copy',
      operation: 'Copy Group',
      label: 'Lone selector with an observed pre≠post diff — runtime gate still suppresses (THE firewall)',
      invariants: [{
        pattern_id: 'xf_element_filter_target_binding_parity_on_copy',
        invariant_index: 0,
        operation_class: ['copy'],
        property: 'target_binding',
        check: 'unchanged',
      }],
      states: {
        runtimeFacts: { co_copied: false, group_vs_lone: 'lone' },
        pre: { target_binding: 'viz_2' },
        post: { target_binding: null },
      },
      expect: { fired: false },
    },

    // ── C2: intermittency — a transient must be RETAINED, never dropped ─────
    {
      key: 'INT-BCED-5979',
      severity: 'high',
      kind: 'intermittency',
      sequence: 'per-retry',
      operation: 'Copy Group',
      label: '5979 crash seen in 2 of 3 retries → retained as non-stable candidate',
      perAttempt: [
        [{ channel: 'console', level: 'error', url: '', status: null, message: 'TypeError: AG.getFilterType is not a function', ts: 0 }],
        [],
        [{ channel: 'console', level: 'error', url: '', status: null, message: 'TypeError: AG.getFilterType is not a function', ts: 0 }],
      ],
      expect: { fired: true, stable: false, reproductions: 2, attempts: 3, confidence: 2 / 3 },
    },
  ],
}
