# Golden backtest v1 — unified Stage 2 review

This index reviews the fresh 2026-08-11 unified capture authorized for
`BCVE-6124`, `BCFR-4963`, and `BCED-5432`. The portable schema-v2 corpus has
1,105 files and nine trial manifests. A 2026-08-13 pin-only rewrite moved
lock-owned `qpo_commit` to
`c7ba95e616c3045425c3b4adcbadafedf85288f7` and issued lock digest
`488f9638a34f3c75553ea7c91f173da3f82e40cde29256be2c4d401ecf2a6425` with
corpus-tree digest
`50d8f5ef2e412f1b47ae1609a1112525c8fdccb436cc43fca765123d111b299a`. A
2026-08-15 rematerialize gave the BCED supplemental family a distinct
research-body `source_path` and issued successor lock digest
`189f6d369bb32fc7ba7917af6acb82820c51f735a3eb61a988cfa95cb1ddaa12` with
corpus-tree digest
`a23c93106fe4ba6a3da3e94bb6a36d0140586b49da25660775ecb8ca7cff1880`.
`qpo_commit` stayed `c7ba95e616c3045425c3b4adcbadafedf85288f7`. The
superseded pin was `813ad29ccbd4034040e2710e371dcdc00ff02128` / lock
`03f2616394f24c0ea9d2f03a9cd7d76bda76e35570c89b1e658a505274b250fc` / tree
`f7b80a4a18affd9a629e6748521563e5dc2a78b2785c59111bac4833eea0ddaf`. Family
payloads were not recaptured. Every frozen source below has a tracked
publication receipt binding its runtime output digest to repository bytes. N/A
families have no source bytes and retain their exact reason in
`inputs.lock.json`.

## BCVE-6124 / unified

- Jira cutoff: `2026-06-26T03:46:01.689Z`
- Jira output: `95d74b62a63d5a5df476fe3962b7ee25e0a6431e22279d10c481fd52056f299d`
- GitHub output: `a0b687af7c97cbaaf30bce8939db946338c2682c7dcf9d8d45b01405367c9764`
- GitHub search ledger: 60 complete rows; sorted key-set digest
  `5854e4cc47c2ea150affa2c1380c7b315f936c1370ca17f21510a89f58d38eff`
- Design/Confluence: frozen,
  `b3b1ca48407c555192378dcb1bf39dc0d385923ea03d2de262bed03805871775`
- Figma: six declared views, frozen,
  `90e03a8ae50e0237994048cc67197001b198c9eb312499d36fbc564c5e15ec20`
- Wiki: frozen,
  `f31f09232f99a90d421117fe6cb34adf337de94439ae1dedb2d546771c331fe7`
- XF: frozen,
  `f5966a88ec35065097494083c2240841cb376ed6de94febe3b7976f478bffddf`
- Supplemental search: frozen,
  `14b07313e6564fb183bfb56fc48c06a1503d7d9891bd5ef6d394cdc200e20401`
- Deep research: frozen,
  `5253f6cb53ece055c05ec7b8fcec56698b323313dcff97b79a185eac3248e4c0`
- Capability and knowledge pack: explicit N/A by pinned feature/task decision.
- Lane lock: `361498bc030abade7416cdea02cb5d7981abbe765b505d3591de6bd691cfb625`

## BCFR-4963 / unified

- Jira cutoff: `2026-07-14T08:00:51.486Z`
- Jira output: `c8814e6fc026278227ae6afe0dbb8b30f1ff84df14eb0cea1de0a0804fd3ca10`
- GitHub output: `63a7653cb3ec91c956d7ef2cb2947790642f5409c9b6ab29f65a131500009e30`
- GitHub search ledger: 8 complete rows; sorted key-set digest
  `fff10c5aeded1df1357c7bee024ac24edc50394ffd2a41b50ed52350fd6d30ab`
- Design/Confluence: frozen,
  `901bd587634e55983741ec5228a146e1e2ae76e846e7234bc733ae67891c301a`
- Figma: explicit N/A — `No approved Figma design exists for BCFR-4963.`
- Wiki: frozen,
  `84167acbc456ff9652c1bc7dc5434a8208e03a84ac29cb6e2e710ae2c1b2ff89`
- XF: frozen,
  `693fa3669f740ecb98ad57173e94af566fee4b39f39ec16301bd9104a86dfdcd`
- Supplemental search: frozen,
  `34c911ccaf7624f9e7d7ec2200f422174f8b02940e5e80704b1564af68726a59`
- Capability, knowledge pack, and deep research: explicit N/A by pinned
  feature/task decision; no research hints were supplied or inferred.
- Lane lock: `5d9b0fce6b9f68e0debbd8b68cc45812dad1bd6e3f43c6d96473a4730e4c9c0f`

## BCED-5432 / unified

- Jira cutoff: `2026-07-10T02:23:11.442Z`
- Jira output: `c14170aa3233fb00794310204e1301c5b6121878979132cb6327bdbb90ca2a73`
- GitHub output: `2673926c11836ce6d012cc45f19cf5629f854872de690d582896a0349cc21379`
- GitHub search ledger: 11 complete rows; sorted key-set digest
  `c015a0ff69eac8e91d653708d61a7f14f75d7957953cf78ecae363447f27a80a`
- Design/Confluence: frozen,
  `e99fe343898e464bc0a8c04dfe29a5d5dfe9dc285206cfae1f70df7913c2bd7b`
- Figma: six declared views, frozen,
  `b6330f3f46df35bf8e96f69bbf501745a38c5d7ab10982775a6e7abda3327056`
- Wiki: frozen,
  `7941919906001bc2dae79d75278eca1a52c8fd675bd815b092d540d7b9fc86e5`
- XF: frozen,
  `a0d4366ea0ae4c354601afbc09048bc8f171084bf0063a867af539796ff8bd37`
- Supplemental search: frozen,
  `296ad56f18271941ff276229d659d57773b7a2af5abb6c835b785a4f66c744cc`
- Capability/parity: frozen,
  `242f8024a97782f7236021c2b56313e031e2cc2e35aeb9b7a3c9ccce3fbd8a87`
- Knowledge pack and deep research: explicit N/A by pinned task decision.
- Lane lock: `c4f56f0ca3600e05489641ff549d671b52f5f3ddb1372c78399ad2fca1250357`

## Focused dossiers

1. [Jira cutoff audit](jira-cutoff-audit.md)
2. [GitHub ledger](github-ledger.md)
3. [Figma inventory](figma-inventory.md)
4. [Knowledge and parity ledger](knowledge-and-parity-ledger.md)
5. [Output path dossier](output-path-dossier.md)
6. [QPO consumption dossier](qpo-consumption-dossier.md)
7. [Stage 4 per-ticket recall breakdown](breakdown/README.md)

Stage 2 produced no trial attempt, QA plan, answer set, or semantic evaluation.

## INPUT-LOCK-APPROVAL (2026-08-13)

`INPUT-LOCK-APPROVAL: golden-backtest-v1 qpo_commit=c7ba95e616c3045425c3b4adcbadafedf85288f7 commit=34cd0a4cb5a2fb68d6c7984550cd3983608ac0f5 lock=488f9638a34f3c75553ea7c91f173da3f82e40cde29256be2c4d401ecf2a6425 tree=50d8f5ef2e412f1b47ae1609a1112525c8fdccb436cc43fca765123d111b299a`

Recorded after #709 squash-merged into `codex/qpo-golden-v1-unified-s3` as `34cd0a4c`. Family payloads were not recaptured. This approval authorized replacement-canary Stage 2 only.

## BCED rematerialize lock (2026-08-15)

`LOCK-REISSUE: golden-backtest-v1 qpo_commit=c7ba95e616c3045425c3b4adcbadafedf85288f7 lock=189f6d369bb32fc7ba7917af6acb82820c51f735a3eb61a988cfa95cb1ddaa12 tree=a23c93106fe4ba6a3da3e94bb6a36d0140586b49da25660775ecb8ca7cff1880 superseded_lock=488f9638a34f3c75553ea7c91f173da3f82e40cde29256be2c4d401ecf2a6425`

Operator-accepted rematerialize of the BCED unified package so
`research-bodies/0e269013…482.txt` is no longer listed as the same
`source_path` under both `capability` and `supplemental_research`. Family
payloads were not recaptured. Generator pin is unchanged. BCED trial 1
attempt 1 remains bound to the superseded lock and is not exact-scored.

## CANARY-ACCEPTANCE (2026-08-14)

`CANARY-ACCEPTANCE: ACCEPT — BCVE-6124 / unified / trial 1 / attempt 3`

Recorded against the replacement canary after Stage 2 A1–A7. Attempt 1 remains
`REJECT — missing causal runtime receipt`. Attempt 2 was not created.

## STAGE-4-REPORT (2026-08-15)

Campaign report digest
`a7705790ff0b46a099aa9ddd97199b4027dbf6d350fe8fd76d3b2aafe7b914ea`.
Nine measured rows are scored; BCVE 1/3 stays `unscored_canary`. Per-ticket
covered/missed lists are in [breakdown/](breakdown/README.md). Those files
reprint issued reconciliation receipts. They are not a new measurement.
