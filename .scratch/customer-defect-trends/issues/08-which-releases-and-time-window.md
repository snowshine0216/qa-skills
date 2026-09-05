# Which Defect Releases and time window does the spec cover?

Type: grilling
Status: resolved
Blocked by: 02

## Question

Per-Release charts need a window. Given the population counts from [How large is the full Customer Defect population, and which Defect Release values exist?](02-population-size-and-releases.md):

1. All history, or a trailing set of named trains (e.g. last 6, last 4 quarters)?
2. How **Unscheduled** and empty Defect Release appear — own buckets, excluded from per-Release charts, or folded into “no train”?
3. How **non-calendar named values** appear. The census is dominated by **Never** (242) and **Urgent Research** (99); also Patch, Roadmap, 27-H1, and dotted patch names (25.06.01). Same options: own buckets, excluded from per-Release charts, or folded aside from `YY.MM` trains.
4. Is “per Release” the ticket’s current Defect Release, the train it was **created** in, or the train it was **closed** in?
5. Does the spec need a default window the manager can still widen, or a fixed window?

Census facts (do not re-count): [How large is the full Customer Defect population, and which Defect Release values exist?](02-population-size-and-releases.md). Ticket is unblocked.

[[Fix lead time]] is already locked ([What clock is fix lead time?](06-what-clock-is-fix-lead-time.md)): median + p75, currently Done tickets only, every resolution. This ticket decides **which Defect Release buckets and window** those series (and volume) use, not the interval itself. Open tickets can still appear on volume; they never appear as lead-time points.

This is the spec’s default corpus, not an implementation pagination trick.

## Answer

The spec corpus is **all history** of the sealed five-project [[Customer Defect]] population (today 936, created 2025-07-21–2026-09-03). No created-date cut. No trailing-N membership cut. Chart window = corpus; no widen control. A later UI may paginate; that is not a spec cut.

**Bucket key.** The **current** [[Defect Release]] name (`customfield_10422`, as-of snapshot), aggregated by **name** (not per-project version id). Not created-in, not closed-in, not first-named-from-changelog. Not Fix Version. Empty is its own bucket (missing Jira data), not Unscheduled and not overlay Unknown. Volume and [[Fix lead time]] share this key. Open tickets count in volume under that key; they never become lead-time points.

**Every current name is a bucket.** Exact stored string. No fold, no Other, no “no train.” Names that stay distinct include Never, Urgent Research, Patch, Roadmap, 27-H1, Unscheduled, empty, `25.06.01` ≠ `25.06`, `25.12.01` ≠ `25.12`, `23.12 (11.3.12)`, `23.03 (11.3.9)`. Urgent Research is not Unscheduled.

**Two ranked series** (same metrics: volume; median + p75 Fix lead time on Done rows). They do not share one ranked bar chart.

1. **[[Calendar-shaped Defect Release]]** — current name matches `YY.MM`, optional `.PP`, optional ` (…)`. Pattern: `^\d{2}\.\d{2}(\.\d+)?( \([^)]+\))?$`. Examples: `26.07`, `25.06.01`, `23.12 (11.3.12)`.
2. **[[Standing Defect Release]]** — everything else, including Never, Urgent Research, Patch, Roadmap, Unscheduled, 27-H1, empty, and any future name that fails the pattern (`27-H1` is standing).

New Jira Version names become new exact-name buckets and join a series by that pattern. Not an overlay; no ADD-to-registry. Whether the manager page renders the two series as two sections or two charts is [What does the manager page show versus the durable record?](10-manager-page-versus-durable-record.md). Axis sort is that ticket too.

Durable record stores the current name (or empty). All 936 rows stay in the record.

Operator accepted Q1–Q7 recommended answers (all = 1) (2026-09-04).

## Comments

- Q1–Q2: operator accepted the recommended answers (2026-09-04). Bucket key is the **current** [[Defect Release]] name (`customfield_10422`, as-of snapshot), not created-in, closed-in, or first-named-from-changelog. Spec corpus is **all history** of the sealed five-project Customer Defect population (no created-date cut, no trailing-N membership cut). Volume and Fix lead time share that key; open tickets stay in volume only.
- Q3–Q6: operator accepted the recommended answers (2026-09-04). Unscheduled and empty are **own buckets** (not folded, not excluded). Never, Urgent Research, Patch, Roadmap, and 27-H1 are **own exact-name buckets**, not folded, not excluded, and **not on the same ranked series** as `YY.MM` (sections vs charts is ticket 10). Dotted patches and parenthetical aliases are **exact stored names** (no parent fold, no alias strip). Chart window = corpus; no trailing default, no widen control.
- Q7: operator accepted the recommended answer (2026-09-04). New Defect Release names join a series by pattern: `YY.MM` / optional `.PP` / optional ` (…)` → calendar-shaped; everything else → standing. Not an overlay; no ADD-to-registry.
