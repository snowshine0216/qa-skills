# Item 003 Quiz — `Iterates:` grammar chain (ADR-0018)

Non-blocking comprehension check. Source: `items/003-spec.md`, `items/003-review.md`,
`docs/adr/0018-declared-dimension-iteration-is-credited-coverage.md`.

---

## Q1 — What changed, and what exact defect did it close?

**EN:** Before item 003, content dimensions (unlike surface×mode) had NO declaration grammar
at all. Describe the exact recall-collapse mechanism this caused (drafting → mapping table →
judge), and the one new grammar line that closes the loop end-to-end.

**中文:** 在 003 之前，内容维度（不同于 surface×mode）完全没有声明语法。请描述这导致的
具体 recall 崩溃机制（起草 → mapping table → judge），以及闭合整条链路的那一行新语法。

---

## Q2 — Key decision vs. rejected alternatives

**EN:** The recall lane is deliberately **hybrid**. Name the two alternatives that were
rejected in favor of the `Iterates:` declaration grammar, and the concrete reason each was
rejected.

**中文:** recall 通道被有意设计成 **混合式**。请说出为支持 `Iterates:` 声明语法而被否决的
两个替代方案，以及每一个被否决的具体原因。

---

## Q3 — How would you break it?

**EN:** The validator tightens "mapped ⇒ covered" to "mapped-AND-proven." Name the actual
latent bug (caught in `/ship` review) in the per-value proof's title-lookup that could let an
unproven row silently pass — despite the tightening already being implemented.

**中文:** 校验器把"已映射 ⇒ 已覆盖"收紧为"已映射且已证明"。请说出在按标题查找证据的过程中
被 `/ship` review 抓到的实际潜在 bug——即便这项收紧已经实现，它仍可能让一个未被证明的行
静默通过。

---

## Q4 — How would you verify it?

**EN:** Name the parser's contract (lenient vs strict) and one concrete off-menu case the
validator must hard-fail on (dimension-id or value), plus the mechanism that keeps the
grammar string byte-identical across its rendering sites.

**中文:** 请说出解析器的契约（宽容 vs 严格），并举出校验器必须硬性失败的一个具体
"菜单外"（off-menu）情形（dimension-id 或 value），再说明保证语法字符串在各个渲染位置
字节级一致的机制。

---

## Q5 — Grammar byte-identity and the `;` lint

**EN:** The `Iterates:` grammar must be byte-identical to rubric v3 rule 3 (merged in item
002). Where does enforcement of `;`-in-value live, why there specifically, and what happens if
it's violated?

**中文:** `Iterates:` 语法必须与 rubric v3 rule 3（在 item 002 中合并）字节级一致。
值中包含 `;` 的检查落在哪里？为什么恰好落在那里？违反时会发生什么？

---

## Answer Key

1. **Collapse mechanism:** phase-4a drafted content dimensions as invisible representative
   samples (no grammar to declare them); the Scenario Mapping Table then resolved N
   dimension-value rows down to one scenario that never actually instructed per-value
   execution; the golden-oracle judge, blind to any declaration, could credit at most the one
   leaf it could quote — live consequence was recall 8/96. **Closing line:** a sibling
   declaration grammar `- Iterates: <dimension-id> = <value>; <value>; …` — one dimension per
   line, repeatable, values selected verbatim from the spine — wired through drafter (declares)
   → parser (`parseQaPlan.mjs` exposes `iterates: [{dimension, values[]}]`) → phase-6 validator
   (proves per-value) → rubric v3 rule 3 (already merged, credits).

2. **Rejected alternative 1 — full per-value enumeration** (one scenario per dimension value):
   rejected because a BCIN-8337-class feature has 30-50 dimension-value rows, so one scenario
   each blows the priority budget and the golden-oracle size criterion (≤ 60,667 B baseline);
   the whole dedup design exists to state a behavior once, not N times. **Rejected alternative
   2 — pure rubric-credit** (teach only the judge to credit sampled coverage, no drafter
   grammar): rejected because there was nothing for the judge to credit and nothing for the
   validator to enforce — content dimensions had zero declaration grammar, so phase-4a's
   invisible sampling was invisible to everyone, not just the judge.

3. The duplicate-scenario-title bug: the pre-fix `byTitle` map was built as `new
   Map(scens.map((s) => [s.title, s]))` — last-write-wins — so if two scenarios shared a title,
   only the LAST one survived in the lookup, and if the proving scenario happened to be the
   FIRST of two same-titled scenarios, its proof was silently discarded and the row could
   wrongly fail (or, depending on ordering, wrongly pass by luck). **Fix:** group by title into
   an array of candidates (`byTitle.get(title) → [scenario, scenario, …]`), and the per-value
   check becomes `candidates.some((s) => scenarioProvesValue(s, d.id, v))` — accept if ANY
   scenario sharing the mapped title proves the value. **Proof it's a real regression-catcher:**
   the reviewer ran the new FIRST-ordering test directly against the extracted pre-fix
   implementation and it genuinely failed (`ok: false`); the SECOND-ordering test happened to
   pass against pre-fix code too (last-write-wins coincidentally kept the proving scenario),
   confirming FIRST-ordering — not SECOND — is the discriminating test.

4. **Parser contract:** lenient (ADR 0012) — a malformed `Iterates:` leaf (no `=`, empty
   dimension, zero non-empty values) is never rejected; it just falls through as a plain step,
   never a parse error. **Strict enforcement:** lives entirely in the phase-6 validator
   (`validateVocabulary`) and the phase-2.5 lint — e.g. an on-menu dimension id paired with an
   off-menu value (not verbatim in that dimension's `values[]`) is a hard failure in the same
   `failures[]` list and at the same severity as an off-menu surface/mode tuple. **Byte-identity
   mechanism:** `phase4Contract.matrix.test.mjs`'s `canonicalGrammarLine()` helper extracts the
   canonical line at runtime from the merged rubric (`goldenOracle.md`, item 002's source of
   truth) and asserts `toContain` against `phase4a.mjs`, `phase4a-contract.md`, and `phase4b.mjs`
   — so it's a live cross-check against the merged rubric, not four independently retyped
   literals that could silently drift apart.

5. **Where:** `validateSpineShape` in `runPhase2_5.mjs` — the existing structural gate on the
   coverage-spine resolver's output. **Why there:** it already throws `PHASE_2_5_INVALID_SPINE`
   before phase 3/4 ever consume the spine, so a `;`-bearing value is caught visibly at the
   earliest possible point rather than corrupting drafting silently downstream; it's also
   already exported and reused by `refine.mjs`'s re-resolution leg, so one edit covers both the
   main pipeline and refine. **On violation:** `validateSpineShape` pushes an error naming the
   dimension id and the offending value into `errors[]`; a non-empty `errors[]` throws
   `PHASE_2_5_INVALID_SPINE`, failing the run before any drafting happens — because `;` is the
   value separator in the `Iterates:` grammar, a value containing it would be unrepresentable
   (ambiguous re-split) if it ever reached a drafted scenario.
