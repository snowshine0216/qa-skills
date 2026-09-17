# Test object manifest — BCIN-9446

- generated_at: 2026-09-16T00:00:00.000Z
- summary: rows: 59 · reuse_inventory: 26 · create_new: 0 · unresolved: 0 · mutating: 33
- objects_sha256: c990b53c566fe3205b24e42213ee6559053f546fd2bdc041ba0a023892ed3bde
- inventory_reuse_sha256: 130bc381596478af39d5c3c44d0520a1a90fa67f8be87de28ac79bd9c57282ef
- scenarios_sha256: 6c3d014b87fa94f25b83132fcbb98b1cb438c1c19df9d2a20557b227249e74a7

## Warnings

(none)

## Fixture diversity

33 clones minted · 33 mutating scenarios

| Base | Mutating scenarios | Clones minted | Shared readers | Forced shared |
|---|---|---|---|---|
| RPT_FlatGrid | 2 | 2 | 6 | 0 |
| RPT_NormalObjectPrompt | 22 | 22 | 20 | 0 |
| RPT_NotInUserLibrary | 1 | 1 | 0 | 0 |
| RPT_SqlView | 3 | 3 | 0 | 0 |
| RPT_Static | 1 | 1 | 1 | 0 |
| RPT_TemplatePrompt | 4 | 4 | 1 | 0 |

## Test objects

| Alias | Kind | Type | Access | Isolation | Scenarios | Current | Candidates | Decision | Note |
|---|---|---|---|---|---|---|---|---|---|
| DSH_DossierShortcut | strategy_object | dashboard | read | shared | 3 scenarios (0 mutating): scenario-56, scenario-63, scenario-82 | created · 855CDC15634ABCA9D68801AAE39F0F6E · Shared Reports/BCIN-9446 | 1: 855CDC15634ABCA9D68801AAE39F0F6E (eligible) | `reuse_inventory` |  |
| RPT_AdvancedSort | strategy_object | report | read | shared | 1 scenarios (0 mutating): scenario-19 | created · 1AAD754F45451CB53588C49497024E57 · Shared Reports/BCIN-9446 | 1: 1AAD754F45451CB53588C49497024E57 (eligible) | `reuse_inventory` |  |
| RPT_AttrQualPrompt | strategy_object | report | read | shared | 1 scenarios (0 mutating): scenario-28 | created · 503AAEE5494AC5DB83178F81CE2E3B2B · Shared Reports/BCIN-9446 | 1: 503AAEE5494AC5DB83178F81CE2E3B2B (eligible) | `reuse_inventory` |  |
| RPT_DisplayForms | strategy_object | report | read | shared | 1 scenarios (0 mutating): scenario-18 | created · 615F290E9549F4F73EEF0990736E4069 · Shared Reports/BCIN-9446 | 1: 615F290E9549F4F73EEF0990736E4069 (eligible) | `reuse_inventory` |  |
| RPT_Drillable | strategy_object | report | read | shared | 2 scenarios (0 mutating): scenario-54, scenario-77 | created · BEA2D0166A4C7817760CB7807D03A5B9 · Shared Reports/BCIN-9446 | 1: BEA2D0166A4C7817760CB7807D03A5B9 (eligible) | `reuse_inventory` |  |
| RPT_FlatGrid | strategy_object | report | read | shared | 6 scenarios (0 mutating): scenario-04, scenario-05, scenario-63, scenario-71, scenario-73, scenario-83 | created · 8737134C9949032C8EEDDB9BB4D7DAC3 · Shared Reports/BCIN-9446 | 1: 8737134C9949032C8EEDDB9BB4D7DAC3 (eligible) | `reuse_inventory` |  |
| RPT_FlatGrid__x08 | clone | report | mutate | exclusive | 1 scenario (1 mutating): scenario-08 | pending · no oid · Shared Reports/BCIN-9446 | none | `clone_from_inventory` |  |
| RPT_FlatGrid__x70 | clone | report | mutate | exclusive | 1 scenario (1 mutating): scenario-70 | pending · no oid · Shared Reports/BCIN-9446 | none | `clone_from_inventory` |  |
| RPT_HierarchyAttrPrompt | strategy_object | report | read | shared | 1 scenarios (0 mutating): scenario-30 | created · 33C395813644C11CE74FF4A5BA1DFD22 · Shared Reports/BCIN-9446 | 1: 33C395813644C11CE74FF4A5BA1DFD22 (eligible) | `reuse_inventory` |  |
| RPT_LevelPrompt | strategy_object | report | read | shared | 1 scenarios (0 mutating): scenario-32 | created · 66FF5696ED406B7DAC1B2EA6114489E5 · Shared Reports/BCIN-9446 | 1: 66FF5696ED406B7DAC1B2EA6114489E5 (eligible) | `reuse_inventory` |  |
| RPT_Linked | strategy_object | report | read | shared | 1 scenarios (0 mutating): scenario-55 | created · 42FD9688464550C1306482AE0CA715DE · Shared Reports/BCIN-9446 | 1: 42FD9688464550C1306482AE0CA715DE (eligible) | `reuse_inventory` |  |
| RPT_Mdx | strategy_object | report | read | shared | 1 scenarios (0 mutating): scenario-58 | created · F6B9B548454B49C1303B419F38328844 · Shared Reports/BCIN-9446 | 1: F6B9B548454B49C1303B419F38328844 (eligible) | `reuse_inventory` |  |
| RPT_MetricQualPrompt | strategy_object | report | read | shared | 1 scenarios (0 mutating): scenario-29 | created · 37982670B54F3C551EC4099B3065675A · Shared Reports/BCIN-9446 | 1: 37982670B54F3C551EC4099B3065675A (eligible) | `reuse_inventory` |  |
| RPT_NestedPrompt | strategy_object | report | read | shared | 1 scenarios (0 mutating): scenario-33 | created · 991074AEDB4BF5BF56278A8D73CFBC9F · Shared Reports/BCIN-9446 | 1: 991074AEDB4BF5BF56278A8D73CFBC9F (eligible) | `reuse_inventory` |  |
| RPT_NormalElementPrompt | strategy_object | report | read | shared | 1 scenarios (0 mutating): scenario-25 | created · 61AAD41909469AD01590CBAC71ACD863 · Shared Reports/BCIN-9446 | 1: 61AAD41909469AD01590CBAC71ACD863 (eligible) | `reuse_inventory` |  |
| RPT_NormalObjectPrompt | strategy_object | report | read | shared | 20 scenarios (0 mutating): scenario-02, scenario-03, scenario-09, scenario-10, scenario-11, scenario-12, scenario-13, scenario-17, … | created · 0C8EF0EE9F4988A505BC08B2A2E1D2DD · Shared Reports/BCIN-9446 | 1: 0C8EF0EE9F4988A505BC08B2A2E1D2DD (eligible) | `reuse_inventory` |  |
| RPT_NormalObjectPrompt__x01 | clone | report | mutate | exclusive | 1 scenario (1 mutating): scenario-01 | pending · no oid · Shared Reports/BCIN-9446 | none | `clone_from_inventory` |  |
| RPT_NormalObjectPrompt__x06 | clone | report | mutate | exclusive | 1 scenario (1 mutating): scenario-06 | pending · no oid · Shared Reports/BCIN-9446 | none | `clone_from_inventory` |  |
| RPT_NormalObjectPrompt__x07 | clone | report | mutate | exclusive | 1 scenario (1 mutating): scenario-07 | pending · no oid · Shared Reports/BCIN-9446 | none | `clone_from_inventory` |  |
| RPT_NormalObjectPrompt__x36 | clone | report | mutate | exclusive | 1 scenario (1 mutating): scenario-36 | pending · no oid · Shared Reports/BCIN-9446 | none | `clone_from_inventory` |  |
| RPT_NormalObjectPrompt__x37 | clone | report | mutate | exclusive | 1 scenario (1 mutating): scenario-37 | pending · no oid · Shared Reports/BCIN-9446 | none | `clone_from_inventory` |  |
| RPT_NormalObjectPrompt__x38 | clone | report | mutate | exclusive | 1 scenario (1 mutating): scenario-38 | pending · no oid · Shared Reports/BCIN-9446 | none | `clone_from_inventory` |  |
| RPT_NormalObjectPrompt__x40 | clone | report | mutate | exclusive | 1 scenario (1 mutating): scenario-40 | pending · no oid · Shared Reports/BCIN-9446 | none | `clone_from_inventory` |  |
| RPT_NormalObjectPrompt__x41 | clone | report | mutate | exclusive | 1 scenario (1 mutating): scenario-41 | pending · no oid · Shared Reports/BCIN-9446 | none | `clone_from_inventory` |  |
| RPT_NormalObjectPrompt__x42 | clone | report | mutate | exclusive | 1 scenario (1 mutating): scenario-42 | pending · no oid · Shared Reports/BCIN-9446 | none | `clone_from_inventory` |  |
| RPT_NormalObjectPrompt__x43 | clone | report | mutate | exclusive | 1 scenario (1 mutating): scenario-43 | pending · no oid · Shared Reports/BCIN-9446 | none | `clone_from_inventory` |  |
| RPT_NormalObjectPrompt__x45 | clone | report | mutate | exclusive | 1 scenario (1 mutating): scenario-45 | pending · no oid · Shared Reports/BCIN-9446 | none | `clone_from_inventory` |  |
| RPT_NormalObjectPrompt__x46 | clone | report | mutate | exclusive | 1 scenario (1 mutating): scenario-46 | pending · no oid · Shared Reports/BCIN-9446 | none | `clone_from_inventory` |  |
| RPT_NormalObjectPrompt__x47 | clone | report | mutate | exclusive | 1 scenario (1 mutating): scenario-47 | pending · no oid · Shared Reports/BCIN-9446 | none | `clone_from_inventory` |  |
| RPT_NormalObjectPrompt__x48 | clone | report | mutate | exclusive | 1 scenario (1 mutating): scenario-48 | pending · no oid · Shared Reports/BCIN-9446 | none | `clone_from_inventory` |  |
| RPT_NormalObjectPrompt__x49 | clone | report | mutate | exclusive | 1 scenario (1 mutating): scenario-49 | pending · no oid · Shared Reports/BCIN-9446 | none | `clone_from_inventory` |  |
| RPT_NormalObjectPrompt__x60 | clone | report | mutate | exclusive | 1 scenario (1 mutating): scenario-60 | pending · no oid · Shared Reports/BCIN-9446 | none | `clone_from_inventory` |  |
| RPT_NormalObjectPrompt__x61 | clone | report | mutate | exclusive | 1 scenario (1 mutating): scenario-61 | pending · no oid · Shared Reports/BCIN-9446 | none | `clone_from_inventory` |  |
| RPT_NormalObjectPrompt__x62 | clone | report | mutate | exclusive | 1 scenario (1 mutating): scenario-62 | pending · no oid · Shared Reports/BCIN-9446 | none | `clone_from_inventory` |  |
| RPT_NormalObjectPrompt__x68 | clone | report | mutate | exclusive | 1 scenario (1 mutating): scenario-68 | pending · no oid · Shared Reports/BCIN-9446 | none | `clone_from_inventory` |  |
| RPT_NormalObjectPrompt__x72 | clone | report | mutate | exclusive | 1 scenario (1 mutating): scenario-72 | pending · no oid · Shared Reports/BCIN-9446 | none | `clone_from_inventory` |  |
| RPT_NormalObjectPrompt__x76 | clone | report | mutate | exclusive | 1 scenario (1 mutating): scenario-76 | pending · no oid · Shared Reports/BCIN-9446 | none | `clone_from_inventory` |  |
| RPT_NormalObjectPrompt__x81 | clone | report | mutate | exclusive | 1 scenario (1 mutating): scenario-81 | pending · no oid · Shared Reports/BCIN-9446 | none | `clone_from_inventory` |  |
| RPT_NotInUserLibrary | strategy_object | report | read | shared | 0 scenarios (0 mutating) | created · F9D238CF954AFB28C9909C9E0DA02B92 · Shared Reports/BCIN-9446 | 1: F9D238CF954AFB28C9909C9E0DA02B92 (eligible) | `reuse_inventory` |  |
| RPT_NotInUserLibrary__x39 | clone | report | mutate | exclusive | 1 scenario (1 mutating): scenario-39 | pending · no oid · Shared Reports/BCIN-9446 | none | `clone_from_inventory` |  |
| RPT_OptionalPrompt | strategy_object | report | read | shared | 1 scenarios (0 mutating): scenario-44 | created · 489A5FD74B405EDBA4410F9337523A82 · Shared Reports/BCIN-9446 | 1: 489A5FD74B405EDBA4410F9337523A82 (eligible) | `reuse_inventory` |  |
| RPT_OutlineCompact | strategy_object | report | read | shared | 1 scenarios (0 mutating): scenario-16 | created · FCBD96B30844E405562E828F2CE05B9E · Shared Reports/BCIN-9446 | 1: FCBD96B30844E405562E828F2CE05B9E (eligible) | `reuse_inventory` |  |
| RPT_OverwriteTarget | strategy_object | report | read | shared | 0 scenarios (0 mutating) | created · 6B1CA811104D225DADE4F0B1D8C40C7E · Shared Reports/BCIN-9446 | 1: 6B1CA811104D225DADE4F0B1D8C40C7E (eligible) | `reuse_inventory` |  |
| RPT_SqlView | strategy_object | report | read | shared | 0 scenarios (0 mutating) | created · 8740B5910B45629C437930AD42414324 · Shared Reports/BCIN-9446 | 1: 8740B5910B45629C437930AD42414324 (eligible) | `reuse_inventory` |  |
| RPT_SqlViewOverwriteTarget | strategy_object | report | read | shared | 0 scenarios (0 mutating) | created · DA5977F57E43003D0E33FC8260D5E934 · Shared Reports/BCIN-9446 | 1: DA5977F57E43003D0E33FC8260D5E934 (eligible) | `reuse_inventory` |  |
| RPT_SqlView__x50 | clone | report | mutate | exclusive | 1 scenario (1 mutating): scenario-50 | pending · no oid · Shared Reports/BCIN-9446 | none | `clone_from_inventory` |  |
| RPT_SqlView__x51 | clone | report | mutate | exclusive | 1 scenario (1 mutating): scenario-51 | pending · no oid · Shared Reports/BCIN-9446 | none | `clone_from_inventory` |  |
| RPT_SqlView__x52 | clone | report | mutate | exclusive | 1 scenario (1 mutating): scenario-52 | pending · no oid · Shared Reports/BCIN-9446 | none | `clone_from_inventory` |  |
| RPT_Static | strategy_object | report | read | shared | 1 scenarios (0 mutating): scenario-27 | created · A1EB82778E4A99FAD05BFA9484ED4C8C · Shared Reports/BCIN-9446 | 1: A1EB82778E4A99FAD05BFA9484ED4C8C (eligible) | `reuse_inventory` |  |
| RPT_Static__x35 | clone | report | mutate | exclusive | 1 scenario (1 mutating): scenario-35 | pending · no oid · Shared Reports/BCIN-9446 | none | `clone_from_inventory` |  |
| RPT_Subset | strategy_object | report | read | shared | 1 scenarios (0 mutating): scenario-57 | created · 1CB565EC3B4B672C86D37D9C155FF978 · Shared Reports/BCIN-9446 | 1: 1CB565EC3B4B672C86D37D9C155FF978 (eligible) | `reuse_inventory` |  |
| RPT_Subtotaled | strategy_object | report | read | shared | 1 scenarios (0 mutating): scenario-14 | created · 12D8AE64174181B0FD11D58EE9BE5ED1 · Shared Reports/BCIN-9446 | 1: 12D8AE64174181B0FD11D58EE9BE5ED1 (eligible) | `reuse_inventory` |  |
| RPT_TemplatePrompt | strategy_object | report | read | shared | 1 scenarios (0 mutating): scenario-26 | created · 21FCCB813F4CB7B39544BFA73751219D · Shared Reports/BCIN-9446 | 1: 21FCCB813F4CB7B39544BFA73751219D (eligible) | `reuse_inventory` |  |
| RPT_TemplatePrompt__x34 | clone | report | mutate | exclusive | 1 scenario (1 mutating): scenario-34 | pending · no oid · Shared Reports/BCIN-9446 | none | `clone_from_inventory` |  |
| RPT_TemplatePrompt__x64 | clone | report | mutate | exclusive | 1 scenario (1 mutating): scenario-64 | pending · no oid · Shared Reports/BCIN-9446 | none | `clone_from_inventory` |  |
| RPT_TemplatePrompt__x67 | clone | report | mutate | exclusive | 1 scenario (1 mutating): scenario-67 | pending · no oid · Shared Reports/BCIN-9446 | none | `clone_from_inventory` |  |
| RPT_TemplatePrompt__x80 | clone | report | mutate | exclusive | 1 scenario (1 mutating): scenario-80 | pending · no oid · Shared Reports/BCIN-9446 | none | `clone_from_inventory` |  |
| RPT_ValuePrompt | strategy_object | report | read | shared | 1 scenarios (0 mutating): scenario-31 | created · 746E89B1AA4387768E724AAF0BD7067D · Shared Reports/BCIN-9446 | 1: 746E89B1AA4387768E724AAF0BD7067D (eligible) | `reuse_inventory` |  |
| RPT_WithPageBy | strategy_object | report | read | shared | 1 scenarios (0 mutating): scenario-15 | created · 3E372AC6B14B4DAB163480B0540ED877 · Shared Reports/BCIN-9446 | 1: 3E372AC6B14B4DAB163480B0540ED877 (eligible) | `reuse_inventory` |  |

## How to decide

- Edit the Decision column to one of: `reuse_inventory`, `create_new`, `operator_provided`, `unresolved`, `clone_from_inventory`.
- `unresolved` blocks Stage 4.5 approval until it is changed; `--skip-confirm` does not bypass it.
- Note syntax: `oid=<32hex> folder=<path>` — required for `operator_provided`, optional override for `reuse_inventory`.
- Regenerating the manifest changes its digest and invalidates decisions made against the previous one.
