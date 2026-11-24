# DEMO-152 briefing for the QA owner

Companion to [test-plan.md](test-plan.md). Sources: synthetic fixture. Mark anything not stated in a source with *Inference:*.

## The feature in 2 minutes

- **Today:** derived elements are created in the report editor.
- **This feature:** synthetic.
- **Where the data lives:** the report definition.
- **Lifecycle:** saved with the report.
- **Out of scope:** dashboards.

## ★ Must-know

1. **Earlier unsaved edits matter.** A derived element is created on top of whatever the session already changed. TC-02.

## Align with developers

| # | Ask / compare | Why it matters | Plan link |
|---|---|---|---|
| 1 | Does the derived element survive Save after an unsaved executed template change? | Decides TC-02's expected result | Q1, TC-02 |

## ⚠ Risks to watch

- **Lost derived element.** Save after an unsaved executed template change and reopen. TC-02.

## Objects to provide

Pending environment. One saved report the cases may edit. TC-01, TC-02.

## State combinations (behavior model)

Copied unchanged from [model/coverage.md](model/coverage.md).

<details><summary>3 arrows: 2 covered by cases, 1 not tested</summary>

| From | Step | To | Covered by |
|---|---|---|---|
| Editor live, matches saved | you open the DE editor | DE editor open over matches saved | TC-01 |
| Editor live, unsaved change executed | you open the DE editor | DE editor open over unsaved change executed | TC-02 |
| Asked: save your report?, unsaved DE | you choose Save | Report closed | Not tested: the base save probes cover closing with Save |

</details>
