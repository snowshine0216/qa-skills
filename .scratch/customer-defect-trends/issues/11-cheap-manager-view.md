# What does a cheap manager view of the locked charts look like?

Type: prototype
Status: resolved
Blocked by: 10

## Question

After [What does the manager page show versus the durable record?](10-manager-page-versus-durable-record.md) closes, raise fidelity with a cheap, rough HTML (or static tables) a manager can react to.

Use a **small sanitized slice** (fake rows are allowed if live keys are not yet classified). Must include:

- [[Delivery surface]] ranking and [[Capability]] ranking, Escalated vs not; unlabeled remainder visible. Multi-label bars may sum past the slice size.
- Volume per Defect Release as **two ranked series** ([[Calendar-shaped Defect Release]] vs [[Standing Defect Release]]); exact names; Unscheduled ≠ empty; Never / Urgent Research on the standing series.
- [[Fix lead time]] per Defect Release on those same two series (median + p75; Done tickets only).
- Regression split as decided.
- [[RCA class]] mix and an Unknown remainder.

Link the prototype from this ticket. The prototype is not the product. The reaction (“wrong grain”, “missing split”, “this is the page”) amends the spec, not the implementation effort.

Prototype: [11-cheap-manager-view.html](../prototypes/11-cheap-manager-view.html)

Open from the repo root:

```bash
python3 -m http.server 8765 --bind 127.0.0.1
# then http://127.0.0.1:8765/.scratch/customer-defect-trends/prototypes/11-cheap-manager-view.html
```

Or open the HTML file directly. Volume uses the 2026-09-04 census; overlay ranks / lead time / per-bucket Regression counts are fake; keys are synthetic. No customer names or ServiceNow ids. Overlay-accept UI is not on this page.

## Answer

This is the page. The standing [[Manager page]] from [What does the manager page show versus the durable record?](10-manager-page-versus-durable-record.md) is the v1 layout: strip (population N, still-open, three unlabeled rates; not clickable) + Delivery surface ranking + Capability ranking + two Defect Release sections (calendar-shaped then standing; volume, [[Fix lead time]], dedicated Regression count + [[Regression rate]] each) + 7-row [[RCA class]] mix. Independent split control, default Escalated vs not; Regression vs not is the other family. Dedicated Regression stays Escalated-split only. Click-through is a right-hand drawer: [[Bucket list]] then [[Issue detail]]. Overlay-accept UI is not on this page. Prototype: [11-cheap-manager-view.html](../prototypes/11-cheap-manager-view.html).

**Fix lead time mark** (left open in ticket 10): range bar to p75 with a median tick; numbers on the right. Dual bars and numbers-only stay prototype-only alternatives, not the spec default.

**Volume / lead time / Regression** already use all 936 from Jira. They do not wait on overlays. Unlabeled rates apply only to Delivery surface ranking, Capability ranking, and the RCA mix.

**Expected overlay fill** (raises [Who assigns category when Jira is silent?](09-who-assigns-category-and-regression.md)): the operator overlay-accepts the [[Attention set]] first, then continues until a **majority of the 936** have each overlay independently — unlabeled rate under 50% for Delivery surface, Capability, and RCA class. Remainder stays unlabeled and visible. Not 100%. Overlays stay independent (a row may have Delivery surface and still Unknown RCA class). Persist still requires [[Overlay accept]]; model draft is not an accept; no silent persist.

**Manager-ready** is an implementation milestone, not a code ship gate: do not call the dashboard ready to read until each of those three unlabeled rates is under 50%. The binary may render before that (0 labeled → empty ranking/RCA + 100% unlabeled caption, as ticket 10). Requiring all 936 labeled before the binary ships stays out of scope.

The prototype default is that intended reading (strip ~25% / 30% / 35% unlabeled). Overlay rank heights are still invented.

Operator: page “overall good”; then accepted Q1=1 (majority of 936), Q2=2 (manager-ready milestone, not a binary ship gate), Q3=1 (redraw as majority-labeled) (2026-09-04).

## Comments

- Claimed 2026-09-04. Prototype linked above. Awaiting operator reaction (wrong grain / missing split / this is the page). Do not resolve until that lands. Do not write the spec in this session.
- Operator: overall good (this is the page). Then accepted majority-of-936 expected fill, manager-ready = unlabeled under 50% on all three overlays (not a binary ship gate), and redraw the prototype as that intended reading (2026-09-04). Lead-time mark default = range + median tick; click-through = right-hand drawer. Ticket 09 expected backlog raised: Attention set first, then continue until majority labeled; remainder visible. Resolved.
