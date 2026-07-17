**Purpose:** Durable notes for advanced sort on library.
**Related:** [./README.md](./README.md)

## Dashboard Advanced Sort state PERSISTS SERVER-SIDE PER USER WITH NO SAVE — arrival row order is never a baseline, it is whatever the last session left.

Applying a sort, then doing a full reload, leaves the order intact byte-for-byte and the modal
re-displaying the rule. A rule DELETION persists identically. Nobody clicks Save. A quick-sort from the
header menu is not ephemeral either — it writes into Advanced Sort slot 1, so both surfaces share one
persisted sort model. **Consequence: concurrent sessions running as the same user silently rebaseline
each other's grids. "Do not save" is necessary but NOT sufficient.**

```text
// ALWAYS read the RULES, never infer state from row order:
[...document.querySelectorAll('.mstr-advanced-sort-item')].map(li => [
  (li.querySelector('.mstr-advanced-sort-metricSelect input')||{}).value,
  (li.querySelector('.mstr-advanced-sort-rowContextSelect input')||{}).value,
  (li.querySelector('.mstr-advanced-sort-sortSelect input')||{}).value
])
// [] slots all-empty => genuine default. Non-empty => residue from an earlier session, NOT a fixture property.

// Reset to the true default first, then diff against THAT. Both buttons need scoping —
// a bare class selector strict-mode-fails on 3 matches, and piping masks it as success:
playwright-cli click '.mstr-advanced-sort-item:nth-of-type(1) .mstr-advanced-sort-delete'
playwright-cli click '.mstr-advanced-sort-actions button.rc_base_button_Primary__5f917e06'   // OK
```

Method that survives this: rest every verdict on a **within-lane differential** — reset to default,
drive DESCENDING first (the default is usually already ascending, so an ascending-only test is a no-op
oracle that cannot distinguish a working sort from a dead pipeline), then flip to ascending and require
an exact reversal. Leave the fixture clean or you poison the next session.

Evidence: On 'Advanced Sort Test Dashboard' (C6905BA4FA4929EC00121BBC1BBB8632), page 'Grid structure |
attr and metric in col - top' (W8E44222BADC04C87B1C3283257A87284--K46): one session applied a Descending
sort, reloaded (title-gated), and the order survived byte-for-byte with the modal re-showing the rule; a
rule deletion also survived a reload. Corroborated across four independent sessions — one arrived to a
saved 'Avg Delay (min)'/'2011'/Ascending rule on this page; a later one found **all three slots empty and
the grid at the alphabetical default**, because a sibling had deleted the rule and the deletion persisted.
The saved sort is therefore **per-user mutable server-side state, not a shipped property of the page.**

## On a metric-on-top crosstab, the metric group-cell context menu offers Advanced Sort but NO quick-sort entries — the quick-sort items present on flat metric headers are absent here.

```text
// metric-on-top => the metric name lives on the GROUP cell; scope by vizKey, never by .ag-root index
const SEL = '[id*="KCDF097C91742525E3723EEA9D3D39803"] .ag-header-group-cell[col-id="2_0"]'; // 'Avg Delay (min)'
// playwright-cli click "$SEL" right     <-- verb is `click <t> right`, NOT `rightclick`
// then:
playwright-cli click '.mstrmojo-ui-Menu-item.mnu--xtab-sort-adv'
// NOTE: col-id '2_0' is NOT unique page-wide (2 hits) — the vizKey scope is load-bearing.
```

Evidence: Right-clicking the metric NAME cell when metrics are on top — a .ag-header-group-cell, NOT .ag-header-cell — on page 'attr and metric in col - top' yields a 9-node .mstrmojo-ui-Menu-item list whose only enabled sort affordance is 'Advanced Sort ...' (a.mnu--xtab-sort-adv). Full menu: Advanced Sort ... / Freeze Up to This Column / Hide Column / Show Totals (mnu--xtab-show-total) / Replace With. There are NO quick-sort entries at all here — no mnu--xtab-sort-asc, no mnu--xtab-sort-desc, and none of the 'Sort All Values (Default)' / 'Sort Within' / 'Sort Within an Attribute' items that the same dashboard's flat metric-header menu (page K53--K46) does show.
