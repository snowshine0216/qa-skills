# Spec: `judgment` (automation-review, V1)

Status: **approved 2026-11-18**. Module of [CAPABILITY-MAP.md](CAPABILITY-MAP.md).
Depends on `review-contract`, `rule-engine`.

## Objective

L3 and L5. Send the cases the rules could not decide to an LLM judge, one call per failure cluster,
and get back a validated, structured call plus the prose for each case. Then one synthesis call
writes the pattern notes. Each call's exact inputs are frozen on disk, so the deferred eval
pipeline can replay them later.

## Behavior

### Clusters (pure)

- Pending cases are grouped by a **judge-group key** (changed during T11, 2026-11-18), separate from
  `case.cluster`, which keeps serving the known registry and carry-forward:
  `<job>#<build>:<sorted signal ids>:<sha8 of the message shape>`, where the shape is the first failure
  message normalized hard (screenshot names → SHOT, URLs → URL, selector bodies → SEL, quoted strings →
  "…", numbers → #, whitespace collapsed). Per-TC signatures were too fine: 119 pending cases had
  become 108 judge calls; with the group key they are 64 (live reporteditor, 2026-11-18).
- A group is split when it exceeds 12 cases or 12 images. Split groups get ids `…:p1`, `…:p2`.
- Cases are ordered by TC id, so group ids and their contents are deterministic.
- Remaining granularity comes from cases with two or three Spectre shots each (6–9 images); cost per
  run is measured from the first run before any cap is changed.

### Frozen judge input (`judgment/in/<clusterSlug>.json`)

```js
{ apiVersion: 'qa-review/v1', kind: 'JudgeInput', runId, cluster,
  versions: { pack, judge, model },
  cases: [ /* toPublic(case): no passwords */ ],
  context: [{ title, body }],          // adapter judgeContext, ≤ 60 KB of text in total
  history: { [caseKey]: [{ runId, class, hand, clearance }] },
  priors: { [caseId]: { prior, rulesFired } },
  images: [{ caseId, role: 'baseline'|'test'|'diff', path }],
  imagesMissing?: [{ caseId, count, reason }],   // F1i, only when some Spectre images could not be fetched
  allowedClasses: ['POSSIBLE PROD', 'SCRIPT', 'IMAGE', 'ENV', 'NOT ASSESSED'] }
```

**No secret ever enters a prompt.** In prose, the judge refers to the login as the literal token
`{{login}}`. The renderer replaces it with `user / password` from the case. A `{{…}}` left
unreplaced fails the render self-check.

### Dispatch

- The manifest is built with `buildDispatchRequest` (`lib/dispatchEnvelope.mjs`): one request per
  cluster, `agentName: 'automation-review-judge'`, `args: { label, task, output_file }`.
- `task` is short: the agent's rules live in its agent file. The task names the input file and
  the output file, and tells the agent to Read every listed image before deciding.
- The script prints `SPAWN_MANIFEST: <path>` and the resume command, then exits 0. The
  orchestrator dispatches the requests in parallel and runs `run.sh resume --run <dir>`.
- `TEST_SPAWN_OUTPUT_MODE=materialize` writes stub outputs in-process for pipeline tests (the only
  non-AI seam, CLAUDE.md).

### Judge output (`judgment/out/<clusterSlug>.json`)

```js
{ cluster, results: [{
    caseId, class, alternative /* a second class or null */, confidence: 'high'|'medium'|'low',
    rationale /* ≤ 600 chars, cites console lines / spec lines / images */,
    productCorrect /* IMAGE only: true|false */, scriptReason /* see rule-engine G3 */,
    suggestKnown: { ref, reason } | null,
    visual: { baseline, test, difference } | null,   // what each image shows, in words
    prose: { title, notes, steps: ['Open … as {{login}}', '1. …', 'Expect …'], expect, actual } }] }
```

**Validation on resume (pure):** every case in the cluster has exactly one result; the class is in
`allowedClasses`; field lengths are within bounds; a POSSIBLE PROD result has the Jira STR shape
(the contract's `Prose` rules); there are no angle-bracket placeholders; and every step that names
a GUID uses one present in the case. A cluster that fails validation gets **one repair round**:
resume writes a second manifest naming the cluster, its output and the validation errors, prints
`SPAWN_MANIFEST:` again, and stops. A second failure means guardrail G4 (`NOT ASSESSED`, judge output
invalid). A missing output file counts as a failure.

After validation, `guard` (rule-engine L4) turns each result into the final `Decision`, with
`versions` filled in.

**Clarified at Checkpoint C (code review, 2026-11-19):**
- Before the repair round, any error sends the whole request to repair (the repair task re-classifies
  every case). After the repair round, G4 applies **only to cases whose own check failed**, quoting that
  case's error. Cases that validated keep their judged class. A judged POSSIBLE PROD that ends G4 keeps
  `couldBeProduct: true`.
- A judge KNOWN passes validation so G5 handles it (alternative or POSSIBLE PROD + registry note).
- In `awaiting-repair`, plain `resume` waits (OUTPUTS_MISSING) until every repair output exists. Only
  `--finalize` turns missing repair outputs into G4. The repair manifest and state are written before
  invalid outputs are moved aside, so a crash keeps the real errors.
- A step may quote a GUID found in the frozen input or in the redacted console evidence it references.
- Judge policy (owner, 2026-11-19): "added UI = IMAGE" yields to stated test intent. An added element
  that contradicts what the spec, an assertion or the screenshot name says must (not) appear is
  POSSIBLE PROD (`reference/review-policy.md`).
- Judge policy (owner, 2026-11-19, signed answer key): a panel or toolbar redesigned as a whole with one
  baseline icon gone is a stale baseline (IMAGE); extra list entries that look like leftover test data,
  with the feature working, are IMAGE; a load that times out on every attempt with no selector,
  assertion or server error is ENV. Applies to judges dispatched from the next run on.

### Synthesis (L5)

- Input `judgment/in/_synth.json`: every decision (public form), signatures, rules fired, and the
  previous run's pattern notes.
- One request, `agentName: 'automation-review-synth'`. Output
  `{ patternNotes: [{ letter, text, caseIds }], headline }`.
- Validation: letters A, B, C… in order, every caseId exists, text ≤ 400 characters per note. On
  failure the report renders "Pattern notes unavailable (synthesis output invalid)". The run never
  blocks on synthesis.
- **Synth repair round (added 2026-11-19, Phase 3, after run `afternoon:2026-11-18-17` lost 8 valid
  notes to a 205-character headline):** a missing or invalid first synth output gets one repair round,
  mirroring the judge repair: `judgment/repair/synth-manifest.json` (every error, capped at 40), then
  `run.synthesis.repair` saved, then the invalid output moved to `judgment/repair/_synth.previous.json`;
  the state stays `awaiting-synthesis` and `status` points at the repair manifest. Inside the round a
  missing output waits (OUTPUTS_MISSING, nothing changed) unless `--finalize`; a still-invalid output
  renders the fallback. `--finalize` before the round closes at once.

### Agent definitions

| Agent | Model (frontmatter) | Codex effort | Tools | Role |
|---|---|---|---|---|
| `automation-review-judge` | `sonnet` | medium | Read, Write | classify a cluster and write its prose; vision on images |
| `automation-review-synth` | `sonnet` | medium | Read, Write | pattern notes |

- Files: `.github/agents/<name>.agent.md`, mirrored to `.claude/agents/` and migrated to
  `.codex/agents/<name>.toml` (repo convention).
- The judge's instructions carry the classification policy from the Grok skill text, kept in one
  place: the screenshot rules (never auto-IMAGE; IMAGE only when product behavior is correct; if
  unsure, POSSIBLE PROD), "missing elements aren't automatically script bugs", and the Jira STR
  shape.
- `versions.judge` / `versions.synth` = sha8 of the agent file at dispatch time. `versions.model`
  = the frontmatter model. The model that actually ran comes from usage receipts (Stage 2).

## Project structure

```
skills/automation-review/scripts/lib/judgment/
  cluster.mjs  judgeInput.mjs  manifest.mjs  validate.mjs  repair.mjs  synth.mjs   (pure)
  io.mjs       write inputs and manifests, read outputs                            (I/O edge)
.github/agents/automation-review-{judge,synth}.agent.md   (+ .claude/agents, .codex/agents)
skills/automation-review/scripts/test/judgment/*.test.mjs
```

## Testing strategy

- Pure tests: clustering and splits; deterministic ids; that the frozen input has no secret
  (`toPublic` property); manifest shape; each validation rule's pass and fail cases; the repair
  manifest names the errors; a second failure yields G4.
- Pipeline test with `TEST_SPAWN_OUTPUT_MODE=materialize`: run → manifest → stub outputs → resume →
  decisions with `versions`.
- Agent-file contract test: frontmatter fields and mirror parity across `.github`, `.claude` and
  `.codex`.

## Boundaries

- Always: frozen inputs; public-only prompts; `allowedClasses` without KNOWN; schema validation.
- Ask first: changing the judge model or agent policy text (that is what the deferred eval pipeline
  will gate).
- Never: a script calling a model; a password in a prompt or manifest; a silent default class.

## Success criteria

1. A materialized pipeline run decides every pending case through judge + guard, and every
   decision carries `versions.pack/judge/model`.
2. `judgment/in/*.json` contains no field marked secret (test) and is enough on its own to rebuild
   the judge task.
3. An invalid output gets exactly one repair round, then `NOT ASSESSED` with the reason.
4. Five TCs sharing one signature in one build cost one judge request.
