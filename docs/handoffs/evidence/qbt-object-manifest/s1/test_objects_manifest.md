# Test object manifest — BCIN-9446

- generated_at: 2026-09-16T00:00:00.000Z
- summary: rows: 26 · reuse_inventory: 26 · create_new: 0 · unresolved: 0 · mutating: 6
- objects_sha256: 57d5bbdf2492487eded07b9b9e487e709b198d7961d8abe56ed8239735deac0d
- inventory_reuse_sha256: 130bc381596478af39d5c3c44d0520a1a90fa67f8be87de28ac79bd9c57282ef
- scenarios_sha256: 4d6eb3a890076a06ab37fc5f468f1ee941cd4c268b5d08837e89b1196940b496

## Warnings

- `SHARED_MUTABLE_FIXTURE` RPT_NormalObjectPrompt: 22 distinct scenarios mutate this shared fixture
- `SHARED_MUTABLE_FIXTURE` RPT_TemplatePrompt: 4 distinct scenarios mutate this shared fixture

## Test objects

| Alias | Kind | Type | Access | Isolation | Scenarios | Current | Candidates | Decision | Note |
|---|---|---|---|---|---|---|---|---|---|
| DSH_DossierShortcut | strategy_object | dashboard | read | shared | 3 scenarios (0 mutating): scenario-56, scenario-63, scenario-82 | created · 855CDC15634ABCA9D68801AAE39F0F6E · Shared Reports/BCIN-9446 | 1: 855CDC15634ABCA9D68801AAE39F0F6E (eligible) | `reuse_inventory` |  |
| RPT_AdvancedSort | strategy_object | report | read | shared | 1 scenarios (0 mutating): scenario-19 | created · 1AAD754F45451CB53588C49497024E57 · Shared Reports/BCIN-9446 | 1: 1AAD754F45451CB53588C49497024E57 (eligible) | `reuse_inventory` |  |
| RPT_AttrQualPrompt | strategy_object | report | read | shared | 1 scenarios (0 mutating): scenario-28 | created · 503AAEE5494AC5DB83178F81CE2E3B2B · Shared Reports/BCIN-9446 | 1: 503AAEE5494AC5DB83178F81CE2E3B2B (eligible) | `reuse_inventory` |  |
| RPT_DisplayForms | strategy_object | report | read | shared | 1 scenarios (0 mutating): scenario-18 | created · 615F290E9549F4F73EEF0990736E4069 · Shared Reports/BCIN-9446 | 1: 615F290E9549F4F73EEF0990736E4069 (eligible) | `reuse_inventory` |  |
| RPT_Drillable | strategy_object | report | read | shared | 2 scenarios (0 mutating): scenario-54, scenario-77 | created · BEA2D0166A4C7817760CB7807D03A5B9 · Shared Reports/BCIN-9446 | 1: BEA2D0166A4C7817760CB7807D03A5B9 (eligible) | `reuse_inventory` |  |
| RPT_FlatGrid | strategy_object | report | mutate | shared | 8 scenarios (2 mutating): scenario-04, scenario-05, scenario-08, scenario-63, scenario-70, scenario-71, scenario-73, scenario-83 | created · 8737134C9949032C8EEDDB9BB4D7DAC3 · Shared Reports/BCIN-9446 | 1: 8737134C9949032C8EEDDB9BB4D7DAC3 (eligible) | `reuse_inventory` |  |
| RPT_HierarchyAttrPrompt | strategy_object | report | read | shared | 1 scenarios (0 mutating): scenario-30 | created · 33C395813644C11CE74FF4A5BA1DFD22 · Shared Reports/BCIN-9446 | 1: 33C395813644C11CE74FF4A5BA1DFD22 (eligible) | `reuse_inventory` |  |
| RPT_LevelPrompt | strategy_object | report | read | shared | 1 scenarios (0 mutating): scenario-32 | created · 66FF5696ED406B7DAC1B2EA6114489E5 · Shared Reports/BCIN-9446 | 1: 66FF5696ED406B7DAC1B2EA6114489E5 (eligible) | `reuse_inventory` |  |
| RPT_Linked | strategy_object | report | read | shared | 1 scenarios (0 mutating): scenario-55 | created · 42FD9688464550C1306482AE0CA715DE · Shared Reports/BCIN-9446 | 1: 42FD9688464550C1306482AE0CA715DE (eligible) | `reuse_inventory` |  |
| RPT_Mdx | strategy_object | report | read | shared | 1 scenarios (0 mutating): scenario-58 | created · F6B9B548454B49C1303B419F38328844 · Shared Reports/BCIN-9446 | 1: F6B9B548454B49C1303B419F38328844 (eligible) | `reuse_inventory` |  |
| RPT_MetricQualPrompt | strategy_object | report | read | shared | 1 scenarios (0 mutating): scenario-29 | created · 37982670B54F3C551EC4099B3065675A · Shared Reports/BCIN-9446 | 1: 37982670B54F3C551EC4099B3065675A (eligible) | `reuse_inventory` |  |
| RPT_NestedPrompt | strategy_object | report | read | shared | 1 scenarios (0 mutating): scenario-33 | created · 991074AEDB4BF5BF56278A8D73CFBC9F · Shared Reports/BCIN-9446 | 1: 991074AEDB4BF5BF56278A8D73CFBC9F (eligible) | `reuse_inventory` |  |
| RPT_NormalElementPrompt | strategy_object | report | read | shared | 1 scenarios (0 mutating): scenario-25 | created · 61AAD41909469AD01590CBAC71ACD863 · Shared Reports/BCIN-9446 | 1: 61AAD41909469AD01590CBAC71ACD863 (eligible) | `reuse_inventory` |  |
| RPT_NormalObjectPrompt | strategy_object | report | mutate | shared | 42 scenarios (22 mutating): scenario-36, scenario-37, scenario-38, scenario-40, scenario-01, scenario-02, scenario-03, scenario-06, … | created · 0C8EF0EE9F4988A505BC08B2A2E1D2DD · Shared Reports/BCIN-9446 | 1: 0C8EF0EE9F4988A505BC08B2A2E1D2DD (eligible) | `reuse_inventory` |  |
| RPT_NotInUserLibrary | strategy_object | report | mutate | shared | 1 scenarios (1 mutating): scenario-39 | created · F9D238CF954AFB28C9909C9E0DA02B92 · Shared Reports/BCIN-9446 | 1: F9D238CF954AFB28C9909C9E0DA02B92 (eligible) | `reuse_inventory` |  |
| RPT_OptionalPrompt | strategy_object | report | read | shared | 1 scenarios (0 mutating): scenario-44 | created · 489A5FD74B405EDBA4410F9337523A82 · Shared Reports/BCIN-9446 | 1: 489A5FD74B405EDBA4410F9337523A82 (eligible) | `reuse_inventory` |  |
| RPT_OutlineCompact | strategy_object | report | read | shared | 1 scenarios (0 mutating): scenario-16 | created · FCBD96B30844E405562E828F2CE05B9E · Shared Reports/BCIN-9446 | 1: FCBD96B30844E405562E828F2CE05B9E (eligible) | `reuse_inventory` |  |
| RPT_OverwriteTarget | strategy_object | report | read | shared | 0 scenarios (0 mutating) | created · 6B1CA811104D225DADE4F0B1D8C40C7E · Shared Reports/BCIN-9446 | 1: 6B1CA811104D225DADE4F0B1D8C40C7E (eligible) | `reuse_inventory` |  |
| RPT_SqlView | strategy_object | report | mutate | shared | 3 scenarios (3 mutating): scenario-50, scenario-51, scenario-52 | created · 8740B5910B45629C437930AD42414324 · Shared Reports/BCIN-9446 | 1: 8740B5910B45629C437930AD42414324 (eligible) | `reuse_inventory` |  |
| RPT_SqlViewOverwriteTarget | strategy_object | report | read | shared | 0 scenarios (0 mutating) | created · DA5977F57E43003D0E33FC8260D5E934 · Shared Reports/BCIN-9446 | 1: DA5977F57E43003D0E33FC8260D5E934 (eligible) | `reuse_inventory` |  |
| RPT_Static | strategy_object | report | mutate | shared | 2 scenarios (1 mutating): scenario-27, scenario-35 | created · A1EB82778E4A99FAD05BFA9484ED4C8C · Shared Reports/BCIN-9446 | 1: A1EB82778E4A99FAD05BFA9484ED4C8C (eligible) | `reuse_inventory` |  |
| RPT_Subset | strategy_object | report | read | shared | 1 scenarios (0 mutating): scenario-57 | created · 1CB565EC3B4B672C86D37D9C155FF978 · Shared Reports/BCIN-9446 | 1: 1CB565EC3B4B672C86D37D9C155FF978 (eligible) | `reuse_inventory` |  |
| RPT_Subtotaled | strategy_object | report | read | shared | 1 scenarios (0 mutating): scenario-14 | created · 12D8AE64174181B0FD11D58EE9BE5ED1 · Shared Reports/BCIN-9446 | 1: 12D8AE64174181B0FD11D58EE9BE5ED1 (eligible) | `reuse_inventory` |  |
| RPT_TemplatePrompt | strategy_object | report | mutate | shared | 5 scenarios (4 mutating): scenario-26, scenario-34, scenario-64, scenario-67, scenario-80 | created · 21FCCB813F4CB7B39544BFA73751219D · Shared Reports/BCIN-9446 | 1: 21FCCB813F4CB7B39544BFA73751219D (eligible) | `reuse_inventory` |  |
| RPT_ValuePrompt | strategy_object | report | read | shared | 1 scenarios (0 mutating): scenario-31 | created · 746E89B1AA4387768E724AAF0BD7067D · Shared Reports/BCIN-9446 | 1: 746E89B1AA4387768E724AAF0BD7067D (eligible) | `reuse_inventory` |  |
| RPT_WithPageBy | strategy_object | report | read | shared | 1 scenarios (0 mutating): scenario-15 | created · 3E372AC6B14B4DAB163480B0540ED877 · Shared Reports/BCIN-9446 | 1: 3E372AC6B14B4DAB163480B0540ED877 (eligible) | `reuse_inventory` |  |

## How to decide

- Edit the Decision column to one of: `reuse_inventory`, `create_new`, `operator_provided`, `unresolved`.
- `unresolved` blocks Stage 4.5 approval until it is changed; `--skip-confirm` does not bypass it.
- Note syntax: `oid=<32hex> folder=<path>` — required for `operator_provided`, optional override for `reuse_inventory`.
- Regenerating the manifest changes its digest and invalidates decisions made against the previous one.
