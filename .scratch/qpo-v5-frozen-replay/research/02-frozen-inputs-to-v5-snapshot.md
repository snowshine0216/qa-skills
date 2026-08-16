# How golden-backtest-v1 Frozen evidence projects into a Dynamic-template-v5 six-family snapshot

Ticket: `.scratch/qpo-v5-frozen-replay/issues/02-frozen-inputs-to-v5-snapshot.md`  
Branch: `research/frozen-inputs-to-v5-snapshot`

Terms follow `CONTEXT.md`: **Dynamic-template-v5**, **Frozen evidence**, **Current QPO pipeline**, **Plan-quality score**. This note does not call v5 a "dynamic workflow".

## Verdict

A valid Dynamic-template-v5 snapshot is a `sourceRunDir` that `buildSourceSnapshot` + `validateSnapshot` accept: every one of the six required families (`jira`, `confluence`, `github`, `figma`, `wiki`, `xf`) has at least one file whose *relative path* matches `FAMILY_MATCHERS`. Pointing `sourceRunDir` at the tracked corpus, at primary-checkout `frozen-inputs/`, or at trial `approved-inputs/` matches **zero** files, because Frozen evidence is stored under `qpo-phase1/` and `qpo-research-projections/`, not under `context/`, and XF is frozen as `xf_knowledge.json`, not `xf_audit.json`.

An adapter that does **not recapture** can still produce a valid snapshot for all three cases by:

1. Replaying the already-locked trial-manifest `source_path → target_path` map through the existing QPO materializer (`materializeFrozenEvidence`).
2. Remapping the empty frozen XF projection onto run-root `xf_audit.json`.
3. For BCFR-4963 only, writing a justified Figma N/A placeholder at `context/figma_metadata_BCFR-4963.md`.

`prepareExperiment` as written cannot consume that snapshot: it pins `FEATURE = 'BCIN-8194'` and the BCIN-8194 source SHA. The snapshot contract is `buildSourceSnapshot` / `validateSnapshot`, not the BCIN-8194-pinned prepare CLI.

The answer-key firewall does **not** forbid any Frozen-evidence file the adapter would copy.

## 1. Dynamic-template-v5 snapshot contract

v5 `prepare` freezes a QPO-shaped run directory, then copies the result into the experiment and the trial run.

- `prepareExperiment` calls `freezeSnapshot(sourceRunDir)` → `buildSourceSnapshot` + `validateSnapshot`.  
  Source: `skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/lib/preparation.mjs` (`freezeSnapshot`, `prepareExperiment`).
- `buildSourceSnapshot` walks **every** file under `sourceRunDir`, keeps only paths that `sourceFamilyOf` classifies, copies them to `outputDir/sources/<same-relative-path>`, and refuses an empty family.  
  Source: `skills/qa-plan-orchestrator/benchmarks/ablation-v4/lib/sourceSnapshot.mjs`.
- Required family ids: `['jira', 'confluence', 'github', 'figma', 'wiki', 'xf']`.  
  Source: `skills/qa-plan-orchestrator/benchmarks/ablation-v4/lib/contracts.mjs` `REQUIRED_SOURCE_FAMILIES`.
- Matchers (not exported; local `FAMILY_MATCHERS` in `sourceSnapshot.mjs`):

  | Family | Path regex (relative to `sourceRunDir`) |
  |---|---|
  | jira | `^context/jira_(issue\|related_issues)_` |
  | confluence | `^context/confluence_design_` |
  | github | `^context/github_(diff\|traceability\|raw_diff)_` |
  | figma | `^context/figma_(metadata\|frames_manifest\|frames/)` |
  | wiki | `^context/wiki_knowledge_` |
  | xf | `^xf_(audit\|audit_summary\|feature_keyword_bag)\.json$` |

- Missing any family throws `missing required source family: <id>`. The v5 prepare test omits figma and expects exactly that error.  
  Source: `skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/test/preparation.test.mjs`.
- There is **no** family-level N/A. Lenses may be `not_applicable`; families may not. The analyze prompt requires one `SourceFamily` per id with `disposition: 'used'`.  
  Source: `skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/lib/prompts.mjs`, `lib/analysisContract.mjs`.
- The figma matcher is `context/figma_frames/…` (underscore). Current QPO materializes PNGs at `context/figma/frames/…` (slash). Those PNGs **do not** satisfy the v5 figma matcher even after a faithful QPO projection.
- The xf matcher is run-root only. `context/xf_knowledge.json` and `context/xf_knowledge_<KEY>.json` do **not** match.
- The wiki matcher requires `context/wiki_knowledge_<KEY>…`. `context/wiki_knowledge.json` and `context/wiki_knowledge/research-bodies/…` do **not** match.

v5 prepare also pins the BCIN-8194 snapshot and template:

- `expectedSourceSha = 494820dc299a3c01c3e8eb83c2763b0c89fc02c98fb65b392d1132f45ebe00d0`
- `expectedTemplateSha = 7900a598e3ad481ff778be8ead61808513fa5a460f6db3741b28cf2ab1f8e3a2`
- `FEATURE = 'BCIN-8194'` in `lib/runContext.mjs` and `config.json`.

A golden-backtest replay snapshot will have a different digest and feature id. That is a harness pin, not a Frozen-evidence gap.

## 2. What golden-backtest-v1 actually freezes

Plan-quality Stage 2 freezes ten capture families plus the input lock, not v5's six:

`jira_catalog`, `github_eligible_capture`, `confluence_se`, `figma`, `wiki_knowledge`, `capability`, `knowledge_pack`, `deep_research`, `supplemental_research`, `xf_knowledge`, `input_lock`.

Sources: `skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/golden-backtest-v1/README.md`; `lib/campaign/prepareFlow.mjs` `PREPARATION_STEPS`; `lib/campaign/campaignCorpusContract.mjs` `families`.

Tracked corpus (immutable, lock `schema_version` 2, `corpus_tree_digest` `a23c93106fe4ba6a3da3e94bb6a36d0140586b49da25660775ecb8ca7cff1880`):

`skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/golden-backtest-v1/frozen-inputs/<CASE>/unified/source/`

Primary-checkout staging (mutable; operator notes say this is the production output root):

`/Users/xuyin/Documents/Repository/qa-skills/output/plan-quality/golden-backtest-v1/frozen-inputs/<CASE>/unified/`

Trial `approved-inputs` is a no-replace materialization of the **tracked** manifest into the attempt. It keeps `source_path` layout (`qpo-phase1/…`, `xf_knowledge.json`), not `context/`. Source: `lib/campaign/inputMaterialization.mjs`.

The trial manifest already encodes the QPO-native projection the adapter needs. File sets are identical across trial-1/2/3 for each case (BCVE 139 files, BCFR 25, BCED 45). Source: `frozen-inputs/<CASE>/unified/source/trial-*.manifest.json`.

Raw Jira catalogs and GitHub provider envelopes are `audit_only: true` / `generator_visible: false` with `audit/` targets. They are **not** in the trial manifest's generator-visible `files` list. Publishing them as generator-visible fails `assertProjectedCampaign`. Source: `campaigns/golden-backtest-v1/README.md`; `inputs.lock.json`; `lib/campaign/campaignCorpusContract.mjs`.

QPO already has the materializer the adapter should reuse: `skills/qa-plan-orchestrator/scripts/lib/frozenEvidence/materialize.mjs` `materializeFrozenEvidence` copies each frozen `source_path` to `runDir/<target_path>` after digest/byte checks.

## 3. Naive inputs vs the six matchers

| Input tree | Layout | Matcher hits if used as `sourceRunDir` |
|---|---|---|
| Tracked `frozen-inputs/<CASE>/unified/source/` | `qpo-phase1/jira_issue_*.md`, `xf_knowledge.json`, … | **0 / 6** |
| Primary `output/…/frozen-inputs/<CASE>/unified/` | same plus staging extras | **0 / 6** |
| Trial `approved-inputs/` | same source-path layout + receipts | **0 / 6** (`xf_audit.json` absent; no `context/`) |
| After `materializeFrozenEvidence` (manifest `target_path`s) | QPO `context/…` | 5 / 6 (xf missing); BCFR also missing figma |
| Trial `qpo/` (Current QPO pipeline output) | `context/` + generated `xf_audit.json` | BCVE/BCED 6 / 6; BCFR 5 / 6 (no figma) |

The trial `qpo/` tree is **not** Frozen evidence. Its `xf_audit.json` / `xf_audit_summary.json` / `xf_feature_keyword_bag.json` are Current QPO pipeline products (phase 4.5). Using them as v5 intake would mix generator output into the snapshot. The measured `qpo/context/` trees also contain review notes, ledgers, and `qa_plan_final.md`; matchers drop those, but the tree is still the wrong source of truth.

## 4. Per-case file map

Paths below are relative to the tracked source root  
`skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/golden-backtest-v1/frozen-inputs/<CASE>/unified/source/`.

SHA-256 values are the lock/manifest claims. Tracked bytes and trial-1 `approved-inputs` bytes match those claims for every matcher-relevant file checked. Trial manifests agree with `inputs.lock.json` for generator-visible rows.

### 4.1 BCVE-6124

**v5-satisfying Frozen evidence (after projecting to the listed `target_path`)**

| v5 family | Locked source | Manifest target | bytes | sha256 |
|---|---|---|---:|---|
| jira | `qpo-phase1/jira_issue_BCVE-6124.md` | `context/jira_issue_BCVE-6124.md` | 19737 | `cbfa27cd9278929730de0fa4e19c0e470a152f3884aa04222063545381980746` |
| jira | `qpo-phase1/jira_related_issues_BCVE-6124.md` | `context/jira_related_issues_BCVE-6124.md` | 2256 | `9c110867b17d4bf80ffdf96c3962a60dc7d774906c42415a78b474ee3f87d913` |
| confluence | `qpo-phase1/confluence_design_BCVE-6124.md` | `context/confluence_design_BCVE-6124.md` | 28433 | `402381d97370a190b9ab26e42bb188a64f4e16966d6ab71196713514a5810b8c` |
| github | `qpo-phase1/github_diff_BCVE-6124.md` | `context/github_diff_BCVE-6124.md` | 140983 | `cc6021521d9b36db9d510ab518034556b4173bef2ab75c3c125174c3c27c8b33` |
| github | `qpo-phase1/github_traceability_BCVE-6124.md` | `context/github_traceability_BCVE-6124.md` | 24807 | `2ca7319e52d17d512084387b94b95ebdd921d26baa0a2c293f838b303d088989` |
| github | `qpo-phase1/github_raw_diff_BCVE-6124/index.md` | `context/github_raw_diff_BCVE-6124/index.md` | 12771 | `cbefc2e065d3e071a6aca5730e91b07b2f1249a9d18accc2346aa65b8c05ed12` |
| github | 106 × `qpo-phase1/github_raw_diff_BCVE-6124/PR-*.patch` | same basename under `context/github_raw_diff_BCVE-6124/` | — | lock rows; 109 github files total including the 3 markdown files |
| figma | `qpo-phase1/figma_metadata_BCVE-6124.md` | `context/figma_metadata_BCVE-6124.md` | 1072 | `b83344776c89c7e0db4d8f2d19bcdbf7ab8681e2f26d45f0985c9944b3c664eb` |
| wiki | `qpo-research-projections/wiki_knowledge/7e2eff46bb440e58b28f351d35f9a725ebfa736ee76d04a23bf2fe253e8f1eee.md` | `context/wiki_knowledge_BCVE-6124.md` | 47845 | `b39e41e2dae9565659666d7702223b9525b2683bca65e8eb1bcf3bd0e30e32f6` |
| xf | **no locked file matches** | — | — | — |

Six Figma PNGs are frozen (`provider-artifacts/figma/{entry-point,google-map,googlemaps-styles,library-main-view,overview,popover}.png`) and target `context/figma/frames/<name>.png`. That path does **not** match `figma_(frames/)`. They are optional extras unless the adapter remaps them to `context/figma_frames/`.

**XF locked intake (does not match)**

| Locked source | Manifest target | bytes | sha256 | body |
|---|---|---:|---|---|
| `xf_knowledge.json` | `context/xf_knowledge.json` | 429 | `f5966a88ec35065097494083c2240841cb376ed6de94febe3b7976f478bffddf` | provider envelope, `articles: []`, `terminal_status: complete`, provider `qpo-xf-reservoir` |
| `qpo-research-projections/xf_knowledge/c4f65a097498f2c9f4158ddd6b0bb863106b6802d4b81bfbc7af407de70a47aa.json` | `context/xf_knowledge_BCVE-6124.json` | 21 | `c4f65a097498f2c9f4158ddd6b0bb863106b6802d4b81bfbc7af407de70a47aa` | `{"articles":[]}` |

**Primary-checkout drift (do not use as adapter source).** Staging wiki at  
`/Users/xuyin/Documents/Repository/qa-skills/output/plan-quality/golden-backtest-v1/frozen-inputs/BCVE-6124/unified/qpo-research-projections/wiki_knowledge/7e2eff46bb440e58b28f351d35f9a725ebfa736ee76d04a23bf2fe253e8f1eee.md`  
is 47843 bytes, sha `7e2eff46bb440e58b28f351d35f9a725ebfa736ee76d04a23bf2fe253e8f1eee`. First difference at offset 24620: staging still has `` `mstr1` / `123456` ``; tracked/approved-inputs replace that with `credentials supplied out-of-band`. The filename is the unsanitized digest. Adapter source of truth is the tracked corpus or `approved-inputs`, not primary `frozen-inputs/`.

**Dropped plan-quality families (frozen or N/A; v5 matchers ignore them)**

| Family | Status | Why dropped |
|---|---|---|
| jira_catalog | frozen, audit-only | `audit/jira_catalog.json`; not generator-visible |
| github_eligible_capture | frozen, audit-only | `audit/github_eligible_capture.json` |
| confluence extras | frozen | `context/confluence.json`, `context/confluence_se/exported-body.md`, `context/design_contracts_BCVE-6124.md` |
| figma extras | frozen | `context/figma.json` + 6 PNGs at `context/figma/frames/` |
| wiki extras | frozen | `context/wiki_knowledge.json` + 4 research-bodies |
| xf_knowledge | frozen | wrong name and path; see §5 |
| deep_research | frozen | `context/deep_research.json`, body, `context/deep_research_tavily_bcve-6124_BCVE-6124.md` |
| supplemental_research | frozen | envelope, 2 bodies, `context/deep_research_confluence_bcve-6124_BCVE-6124.md` |
| google_maps_research | frozen | `context/google_maps_research.json` |
| capability | N/A | `capability_applicability=not-applicable` |
| knowledge_pack | N/A | no `knowledge_pack_key` |
| reference_research | N/A | not in Stage 4 contract |
| knowledge-snapshot/ | locked tree | no matcher |

### 4.2 BCFR-4963

**v5-satisfying Frozen evidence (after projection)**

| v5 family | Locked source | Manifest target | bytes | sha256 |
|---|---|---|---:|---|
| jira | `qpo-phase1/jira_issue_BCFR-4963.md` | `context/jira_issue_BCFR-4963.md` | 16200 | `374b61cb5c1603af87ddc62412be3a1d2bfe2ea6736a781e90383750c46fc751` |
| jira | `qpo-phase1/jira_related_issues_BCFR-4963.md` | `context/jira_related_issues_BCFR-4963.md` | 380 | `2d4ed0cb7e5c58fc3d8a1f79fc37c803cb5ded1876c43a8dc7571062065b4afe` |
| confluence | `qpo-phase1/confluence_design_BCFR-4963.md` | `context/confluence_design_BCFR-4963.md` | 39296 | `057d7a4691ccd8c94fe75202f3acb6e64307a8dde1590d00b751fab465501a67` |
| github | `qpo-phase1/github_diff_BCFR-4963.md` | `context/github_diff_BCFR-4963.md` | 8449 | `968f58f4d409c9f1fb4c99ab7ba480c21837b55e327891e2abcda0a1589ee5d0` |
| github | `qpo-phase1/github_traceability_BCFR-4963.md` | `context/github_traceability_BCFR-4963.md` | 992 | `73da7d7e497ccb4ac7fa1f52b519201bb812d826c809c06d9810b131e7f27bc4` |
| github | `qpo-phase1/github_raw_diff_BCFR-4963/index.md` | `context/github_raw_diff_BCFR-4963/index.md` | 808 | `979a68c60971b570cfc30c714b67d8bc2be0e79248da48169ab6255fa51a9845` |
| github | 4 patches `PR-12946`, `PR-12990`, `PR-13003`, `PR-13095` | under `context/github_raw_diff_BCFR-4963/` | — | lock rows (7 github files total) |
| figma | **none locked** | family `status: not_applicable` | 0 | — |
| wiki | `qpo-research-projections/wiki_knowledge/4eda197484d1ac2b91b46572b8d3831a1608bbbe90af52ba8459b1ea47ffc3a7.md` | `context/wiki_knowledge_BCFR-4963.md` | 42767 | `4eda197484d1ac2b91b46572b8d3831a1608bbbe90af52ba8459b1ea47ffc3a7` |
| xf | **no locked file matches** | same empty projection as the other cases | 21 | `c4f65a097498f2c9f4158ddd6b0bb863106b6802d4b81bfbc7af407de70a47aa` |

**Figma N/A is locked, not missing-by-accident.**

- Capture request: `"figma": { "not_applicable": true, "reason": "No approved Figma design exists for BCFR-4963." }`  
  Source: `campaigns/golden-backtest-v1/references/BCFR-4963.capture-request.json`.
- Review inventory: `BCFR-4963 | N/A — no Figma source is authorized | 0 views | No bytes`.  
  Source: `campaigns/golden-backtest-v1/review/figma-inventory.md`.
- Trial manifest: `figma.status = not_applicable`, `reason = "No approved Figma design exists for BCFR-4963."`
- Tracked corpus has **no** `figma.json`, **no** `figma_metadata_BCFR-4963.md`, **no** frames.
- Trial `approved-inputs/` likewise has no `figma.json`.
- Trial `qpo/context/` has **zero** v5 figma hits. Pointing `sourceRunDir` at the measured run still fails `missing required source family: figma`.

Primary staging has two extras that are **not** Frozen evidence:

- `/Users/xuyin/Documents/Repository/qa-skills/output/plan-quality/golden-backtest-v1/frozen-inputs/BCFR-4963/unified/figma.json` (368 bytes)
- `…/qpo-phase1/figma_metadata_BCFR-4963.md` (200 bytes), a generated empty inventory (`URL: —`, empty frame table)

Do not copy those. The adapter must synthesize the N/A metadata from the locked reason.

**Dropped extras:** confluence envelope/body/`design_contracts`; wiki envelope + 5 research-bodies; supplemental_research (frozen, 3 files); xf_knowledge envelope; audit-only jira/github catalogs; capability / knowledge_pack / deep_research / google_maps_research / reference_research all N/A; knowledge-snapshot/.

### 4.3 BCED-5432

**v5-satisfying Frozen evidence (after projection)**

| v5 family | Locked source | Manifest target | bytes | sha256 |
|---|---|---|---:|---|
| jira | `qpo-phase1/jira_issue_BCED-5432.md` | `context/jira_issue_BCED-5432.md` | 24763 | `1dac3c38a937cc8ece78fe77a4826a88c78fe37a496e415f0f4a5e5f02221345` |
| jira | `qpo-phase1/jira_related_issues_BCED-5432.md` | `context/jira_related_issues_BCED-5432.md` | 488 | `fb70da712d560d5aaf77e1aa3eec3b685ae9dbf9b33d1716d28c794b89e6b82d` |
| confluence | `qpo-phase1/confluence_design_BCED-5432.md` | `context/confluence_design_BCED-5432.md` | 21252 | `691431ee178d67404d467932234c93c70775906fbedab03a06f4d396fa032b9b` |
| github | `qpo-phase1/github_diff_BCED-5432.md` | `context/github_diff_BCED-5432.md` | 39689 | `fff3c2c5456f509703e362252105f63ec6d6f4d3e71fe8ec6a7ba04f83b9abe8` |
| github | `qpo-phase1/github_traceability_BCED-5432.md` | `context/github_traceability_BCED-5432.md` | 2818 | `56db25daf1efbb03fc556d97db65e0e5982908da381542b7d1d9b460df21033c` |
| github | `qpo-phase1/github_raw_diff_BCED-5432/index.md` + 12 patches | under `context/github_raw_diff_BCED-5432/` | — | 15 github files in the manifest |
| figma | `qpo-phase1/figma_metadata_BCED-5432.md` | `context/figma_metadata_BCED-5432.md` | 1220 | `0b5230ce12becebe6a3ee1d3efb4df2b7a858fa4353e84cd91f45f5e1f0fea56` |
| wiki | `qpo-research-projections/wiki_knowledge/b61f17b8dd81a5070b87549d037f161cb78fc87c05eb828cab398906bc8e4451.md` | `context/wiki_knowledge_BCED-5432.md` | 49887 | `b61f17b8dd81a5070b87549d037f161cb78fc87c05eb828cab398906bc8e4451` |
| xf | **no locked file matches** | empty projection, same 21-byte digest as the other cases | 21 | `c4f65a097498f2c9…` |

Six Figma PNGs are frozen (`application-comments-toggle`, `application-enforcement-states`, `overview`, `required-comment-enforcement`, `save-comments-only-dialog`, `save-location-comments`) at `context/figma/frames/`. Same underscore-vs-slash miss as BCVE.

**Dropped extras, including the one extra frozen family this case uniquely has**

| Family | Status | Notes |
|---|---|---|
| capability | **frozen** (Workstation parity) | `capability.json`, research body, `context/capability_matrix_workstation_BCED-5432.md` (`43c6e164830def4a8bf818692da20df34168224b091c23c9fe21fba9c3530d3e`). v5 has no capability matcher. Map still lists this as unspecified for intake vs audit-only. |
| supplemental_research | frozen | 4 files, including rematerialized `supplemental-0e269013…` body |
| deep_research / knowledge_pack / google_maps_research / reference_research | N/A | — |
| confluence / wiki / figma extras | frozen | same shape as BCVE |
| audit catalogs | audit-only | `jira_catalog.json`, `github_eligible_capture.json` |

## 5. XF: Frozen evidence vs v5 matcher

v5 (and the BCIN-8194 pilot) treat XF as the Current QPO pipeline's **audit artifact**:

- Matcher: run-root `xf_audit.json`, `xf_audit_summary.json`, `xf_feature_keyword_bag.json`.
- Prepare fixture writes `xf_audit.json`.  
  Source: `dynamic-template-v5/test/preparation.test.mjs`.
- The BCIN-8194 final report says the frozen XF reservoir was empty and therefore "this experiment provides no evidence that the audit responsibility is obsolete."  
  Source: `docs/superpowers/plans/evidence/qpo-dynamic-template-v5/final-report.md`.

Plan-quality freezes XF **intake**, not the audit:

- Family name `xf_knowledge`.
- Envelope `xf_knowledge.json` (provider `qpo-xf-reservoir`, `articles: []`, `terminal_status: complete`).
- Projection `{"articles":[]}` (21 bytes, digest `c4f65a097498f2c9f4158ddd6b0bb863106b6802d4b81bfbc7af407de70a47aa`) at `context/xf_knowledge_<KEY>.json`.
- Knowledge/parity ledger marks XF Frozen for all three cases.  
  Source: `campaigns/golden-backtest-v1/review/knowledge-and-parity-ledger.md`.

Measured Current QPO pipeline runs then **generate** empty audits from that empty reservoir:

```json
{ "schema_version": 1, "feature_key": "<CASE>", "reservoir_size": 0, "verdicts": [], "reservoir_status": "empty" }
```

Observed at  
`/Users/xuyin/Documents/Repository/qa-skills/output/plan-quality/golden-backtest-v1/trials/<CASE>/unified/trial-1/attempt-1/qpo/xf_audit.json`  
(128 bytes on all three cases). `xf_audit_summary.json` and `xf_feature_keyword_bag.json` sit beside it. Those three files satisfy the v5 xf matcher, but they are not Frozen evidence.

**Adapter rule:** do not copy trial `qpo/xf_audit*.json`. Project the locked empty intake onto `xf_audit.json` without recapture. Filename-only copy of the 21-byte `{"articles":[]}` projection is enough for `requireFamilies`. A deterministic empty-audit JSON with the same meaning as the measured runs (`reservoir_status: "empty"`) is the schema-honest variant. Either is Frozen-evidence-derived; neither is recapture.

## 6. Adapter that produces a valid snapshot without recapture

Do **not** implement this here; this is the contract a later implementer can code.

1. **Source of truth.** Read the tracked trial manifest  
   `skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/golden-backtest-v1/frozen-inputs/<CASE>/unified/source/trial-1.manifest.json`  
   (trial-2/3 are the same file set). Equivalent bytes: that attempt's `approved-inputs/` (hashes match). Do **not** read primary `output/…/frozen-inputs/` (BCVE wiki credential drift; BCFR extra figma files).
2. **Project QPO-native paths.** Call existing `materializeFrozenEvidence({ manifestPath, runDir: syntheticSourceRunDir })`. That writes every generator-visible `target_path` under the synthetic run dir and binds `context/frozen_evidence_runtime.json`. Extra families land on disk and are later dropped by v5 matchers — that is the intended drop, not a recapture.
3. **XF remap (all three cases).** Write `syntheticSourceRunDir/xf_audit.json` from the locked empty XF projection (filename copy of the 21-byte file, or a deterministic empty-audit object derived from `articles: []`). Do not invent reservoir verdicts.
4. **Figma N/A (BCFR-4963 only).** Write `syntheticSourceRunDir/context/figma_metadata_BCFR-4963.md` whose body records the locked reason `No approved Figma design exists for BCFR-4963.` Do not copy staging `figma.json` / generated metadata. v5 still requires the family to be present and `used`; the placeholder is the Frozen-evidence justification, same shape as the prepare test's `context/figma_metadata_BCIN-8194.md`.
5. **Optional frame remap.** If PNG frames should enter the snapshot, copy `context/figma/frames/*` → `context/figma_frames/*`. Not required once metadata exists. Leaving them at the QPO path silently drops them.
6. **Build the snapshot.** `buildSourceSnapshot({ sourceRunDir: syntheticSourceRunDir, outputDir, featureId: caseId })` then `validateSnapshot`. Expected result:

   | Case | Families present | Notes |
   |---|---|---|
   | BCVE-6124 | 6 | jira 2, confluence 1, github 109, figma 1 (+6 if remapped), wiki 1, xf 1 |
   | BCFR-4963 | 6 | figma is the N/A placeholder only; github 7 |
   | BCED-5432 | 6 | figma 1 (+6 if remapped); github 15; capability still dropped |

7. **Do not call `prepareExperiment` as pinned.** Swap feature id and drop the BCIN-8194 `expectedSourceSha` pin (harness-change ticket). `analysisContract.validateCoverageBrief` also requires `feature_id === 'BCIN-8194'`; that is downstream of the snapshot.

Capability, knowledge-pack, deep-research, and supplemental-research stay **dropped** unless a later ticket expands `FAMILY_MATCHERS`. That is exactly the map's still-open intake question. This adapter does not smuggle them in under a six-family matcher.

## 7. Answer-key firewall

`createAnswerKeyFirewall` (`skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/answerKeyFirewall.mjs`) does two things:

1. `assertGeneratorSealed` — the generator workspace must not contain these trees:
   - `skills/qa-plan-orchestrator/benchmarks/plan-quality`
   - `skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/candidates`
   - `docs/superpowers/specs`
   - `docs/handoffs`
2. `assertAccessible` — evaluator / answer-set paths must exist, not be symlinks, and a durable receipt must prove the same attempt is QPO+phase7+knowledge-hook terminal.

Workspace construction additionally rejects knowledge sources whose path segments are `candidates`, `defects`, `evaluator`, `evaluators`, `answer`, `answers`, `answer-sets`. Source: `lib/campaign/workspace.mjs`.

Campaign README: the firewall "keeps golden candidates, defect reports, design sources, and operator handoffs out of that workspace while preserving the named, immutable evidence needed by evaluators."

**Does it forbid any file this adapter would copy?** No.

- Matcher-satisfying Frozen evidence lives *under* `benchmarks/plan-quality/campaigns/golden-backtest-v1/frozen-inputs/`, but the adapter copies **bytes** into a v5 `sourceRunDir` / `sources/` tree. It does not place the `benchmarks/plan-quality` tree inside a generator workspace.
- None of the copied basenames are answer-set / golden / defect / evaluator paths.
- Audit-only catalogs (`jira_catalog.json`, `github_eligible_capture.json`) are already excluded from the trial manifest; the adapter should not copy them (corpus contract treats that as a publication failure, independent of the firewall).
- Do not copy `campaigns/golden-backtest-v1/review/`, `evaluations/`, trial `qpo/qa_plan_final.md`, or `qpo/eval/`. Matchers would drop them; they are still answer-adjacent and out of scope.
- Knowledge-snapshot is Frozen evidence for the Current QPO pipeline workspace, not for v5 matchers. Copying the whole snapshot into a v5 run is unnecessary; it is not firewall-forbidden by name.

## 8. Sources consulted

- `CONTEXT.md` (Dynamic-template-v5, Frozen evidence)
- `skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/{README.md,config.json,lib/preparation.mjs,lib/runContext.mjs,lib/prompts.mjs,lib/analysisContract.mjs,test/preparation.test.mjs}`
- `skills/qa-plan-orchestrator/benchmarks/ablation-v4/lib/{sourceSnapshot.mjs,contracts.mjs,preparation.mjs}` and `test/sourceSnapshot.test.mjs`
- `skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/golden-backtest-v1/{README.md,inputs.lock.json,review/figma-inventory.md,review/knowledge-and-parity-ledger.md,review/qpo-consumption-dossier.md,references/*.capture-request.json,frozen-inputs/**}`
- `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/{answerKeyFirewall.mjs,inputMaterialization.mjs,campaignCorpusContract.mjs,workspace.mjs,prepareFlow.mjs}`
- `skills/qa-plan-orchestrator/scripts/lib/frozenEvidence/materialize.mjs`
- Primary checkout (read-only): `/Users/xuyin/Documents/Repository/qa-skills/output/plan-quality/golden-backtest-v1/{frozen-inputs,trials}`
- `docs/superpowers/plans/evidence/qpo-dynamic-template-v5/final-report.md`
