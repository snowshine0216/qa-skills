# BCIN-3878 briefing for the QA owner

Companion to [test-plan.md](test-plan.md). Sources: supplied planning notes for BCIN-3878. Mark anything not stated in a source with *Inference:*.

## The feature in 2 minutes

- **Today:** Modern Grid renders left-to-right for every data locale.
- **This feature:** Modern Grid direction follows the data locale, so Hebrew and Arabic users see right-to-left grids.
- **Where the data lives:** the user's data locale preference; no grid property is stored.
- **Lifecycle:** changing the data locale changes direction on the next render (*Inference:* the notes do not say whether a reload is needed).
- **Out of scope:** other surfaces are unconfirmed; see Q3.

## ★ Must-know

1. **The data locale, not the UI language, drives direction.** Testing with only the interface language switched proves nothing. TC-02, TC-03.

## Align with developers

| # | Ask / compare | Why it matters | Plan link |
|---|---|---|---|
| 1 | Which visible elements flip: column order, alignment, scrollbars, headers? | The exact oracle for TC-03 is open | Q4, TC-03 |
| 2 | Does a locale change apply without a reload? | Decides the TC-02 steps | TC-02 |

## ⚠ Risks to watch

- **Ambiguous acceptance.** With no design, a half-mirrored grid could pass. Get the element list from Q4 before running. TC-01, TC-03.

## Objects to provide

Pending environment. The cases need one dashboard with a Modern Grid visualization and a user whose data locale can be set to Hebrew or Arabic. TC-01, TC-02, TC-03.
