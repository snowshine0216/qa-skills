# Coverage guide

Use these questions on every feature. Evidence establishes applicability; add only supported checks and put unknown scope or expected behavior in Open questions. Explain meaningful exclusions without padding the case list. Collapsing values to one representative needs a stated reason.

## Coverage sources

- Sibling plans: every feature since 25.04 is catalogued, with its QA summary, QA plan and tickets, on the Confluence CQT `0_Feature` page (page id `4895441192`). Mine sibling plans there for recurring coverage dimensions.
- Parity features (a legacy Developer or BI Web capability re-implemented in Library) have no ticket or plan trail. Their coverage source is the legacy capability as documented in KB articles at `community.strategy.com/article/KB<id>-…` or the static `www2.strategy.com/producthelp/…` pages. Confluence search does not surface KB articles. Community article pages are a client-rendered SPA, so a plain HTTP fetch returns only page chrome; the producthelp pages fetch as plain HTML.

## Interrogation axes

Use sourced capability dimensions and relevant sibling plans first, then this product backstop. Select values relevant to the feature; the bank alone does not establish support or an expected result. Platform coordinates and legal modes are in the surfaces and objects guide.

| Axis | Values to consider |
|---|---|
| Data types | Integer, Long, Float, Double, Big Decimal, Date, DateTime, Time, Text, HTML |
| Object types | Derived metric, metric (OP), derived attribute, custom group, multi-form attribute, consolidation |
| Structure permutations | Flat grid, cross-tab, hierarchical/nested, subtotaled, with-page-by |
| Render modes | Incremental fetch, outline compact, outline standard, threshold formatting |
| Settings & persistence | Default setting, changed setting persisted across reopen, checkbox default/persistence |
| Platform legs | Library Report / Dashboard ModernGridViz / Dashboard ClassicGridViz / Document; BI Web Report / Document; Workstation new/old editor; Developer; iOS; Android |

## Completeness lenses

- Set membership: does a relationship cover all, none, partial, empty, single, and relevant maximum membership?
- Negative visibility: where must a new action be hidden across modes, surfaces, roles, types, and ineligible states?
- Internal-model parity: when the design specifies internal state, does it agree with the visible outcome and subsequent operation?
- Composition matrix: which combinations of independent controls or values change behavior?
- Path parity: does each operation work through supported entry paths, undo/redo, and save/reload?
- Unit versus container: does behavior work for a single item and its collection?
- Cross-boundary reference clearing: do copy, move, and delete leave stale references across containers?
- Negative of positive: what must remain unchanged or unavailable when the positive condition is absent?
- Cross-reference family enumeration: are all related reference types handled, including less visible siblings?

## Conditional mode-state bank

Check each trigger even when no defect names the state. Exercise a transition only when evidence establishes its trigger; ask about an unclear contract rather than assuming the expected outcome.

| State | Applies when | Transitions and outcome to establish |
|---|---|---|
| Outline | A grid/report surface supports outline render modes | Enter/exit outline; toggle a hierarchical option while in outline; assert actual behavior (such as sort executing), beyond checkbox state. |
| Subtotal visibility | The feature reads, changes, or renders subtotal settings or subtotaled structures | Subtotal None versus visible; hidden subtotal with option visibility in menus/dropdowns. |
| Empty container | The feature enumerates or renders folders, panels, lists, or other containers | Empty → populate → re-render; switch modes while empty (for example Tree → Flat). |
| Active search | Search/filter operates over navigable content | Search → navigate away (such as folder switch) → return; check stale results and restored context. |
| View-mode toggle | At least two presentation modes show the same data | Toggle with selection, sort, or filter applied; check carry-over or a sourced reset. |
| Enter child and return | Navigation follows a hierarchy, nested container, or drill path | Enter child → return to parent; check restored sort, selection, and scroll. |
| Dirty executed working instance | The feature manipulates an open report, dashboard, or document instance that the user can also edit structurally in the same session | Unsaved template edit → execute → feature action; check the result renders and the operation succeeds, beyond the dialog closing. See Prior session state. |

## Prior session state

A prepared fixture puts the feature action first in a pristine instance; users rarely work that way. When the feature acts on a live working instance, vary what happened earlier in that same instance before the feature action, and keep the feature step identical across the variants:

- clean saved open: the target object is already in the saved definition (the usual fixture baseline);
- unsaved template edit, not executed: add or remove an attribute or metric, then the feature action before data returns;
- unsaved template edit, then executed: the same edit, execute or resume retrieval, then the feature action;
- target object added in this session: the feature acts on an object the user just placed, not one already saved;
- after undo/redo, a prompt re-answer, a page-by change, or pause/resume of data retrieval.

The cheap set is the clean saved open plus the edit-then-execute variant on the same object. Add the rest where the source shows the server handles those states differently. In BCFR-6858, the BCIN-152 plan began every case from a saved copy whose template already held the target attribute. Creating a derived element after an unsaved, executed template change failed with an Analytical Engine error. Edit without executing passed, as did the saved attribute. Retrieve the [[xf_operation_after_unsaved_executed_template_change]] pattern for the scenario template.

## Value boundaries

Consider temporal, null-or-absent, zero/falsy, unknown-enum fallback, delimiter/special-character, and locale-format boundaries. Select only feature-relevant values; keep an unspecified fallback, threshold, or exact rendering result as a question. For a new visible transition, establish trigger → affected property → expected transition → observable oracle; presence alone may miss the behavior. Cover localized dialog strings when dialogs apply.

## Subscription features

- Subscriptions are a consumption-mode activity on every content type: spread `Applies to:` over Report, Document and Dashboard at `consumption`, even though the subscription is created in an editor dialog.
- Round-trip a snapshot subscription across surfaces in both directions: create in Library → verify and trigger in BI Web (report, document and dashboard); create in BI Web → verify, edit and trigger in Library. Read parity on the far surface is not enough; the risk is a surface dropping a setting (such as notification suppression) or forking the record.
- Check the Workstation Subscriptions list for any subscription-type change, even when no design names it; expected results follow consistency with Library.
- Performance is out of scope unless a latency target is stated. Connection interruption and recovery belong under Error handling.

## Journey sizing

For a user-facing feature, consider one happy path, one interruption, and one error-recovery journey per design surface. Keep at most three E2E cases per surface. At least one E2E journey builds its state in the session, the way a user would (open, change the template, execute, then the feature action), instead of starting from a prepared fixture that already holds the end state. Put acceptance-criterion variations in Functional cases; name the user-visible outcome and its source. Give an inapplicable journey a concrete reason.

## Cross-functional patterns

Search `knowledge/cross_functional/` for related interactions (such as sort, filters, page-by, drill, custom sort, export, prompts, security filters, and authoring/consumption). For each candidate, honor its `applies_when` and `skip_if`; `skip_if` wins. Use its `target_category` and preserve the article's source. Limit each pattern to five scenarios. Linked defects with relevant behavior become explicit regression coverage.
