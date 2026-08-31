# Stage 4 evidence: author coverage receipt

Canonical fixture: `skills/qa-wdio-author/scripts/test/contract/fixtures/v2-six-case.json`.

The receipt JSON below is `completeSixCaseReceipt()` for that fixture, not reconstructed from memory.
`validateCoverageReceipt` against the paired post-author `fileTexts` returns `{ ok: true, errors: [] }`.

## Schema keys

| Object | Exact keys |
|---|---|
| receipt | `version`, `cases` |
| cases[] | `id`, `steps`, `cleanup` |
| steps[] | `index`, `action`, `expected` |
| action / expected | `path`, `anchor` |
| cleanup[] | `index`, `path`, `anchor` |

Version: `author-coverage-receipt/v1`.

Every selected-case procedure step maps to separate action and expected anchors.
Every cleanup obligation maps to a cleanup anchor. No row is a case-id-only placeholder.

Allowed files used below:

- spec: `tests/wdio/specs/regression/reportEditor/ReportExecution.spec.js`
- page object: `tests/wdio/pageObjects/report/ReportGrid.js`
- config (case-id registration, not a procedure anchor): `tests/wdio/specs/regression/config/reportEditor/ReportExecution.config.xml`

## Obligation → file anchor

| Obligation | path | anchor |
|---|---|---|
| `BCIN-9016_01` step 0 action | `tests/wdio/specs/regression/reportEditor/ReportExecution.spec.js` | `BCIN-9016_01 action 0: Sign in as the primary user and open NormalReport1 in consumption mode` |
| `BCIN-9016_01` step 0 expected | `tests/wdio/pageObjects/report/ReportGrid.js` | `BCIN-9016_01 expected 0: The grid header, first data row, and footer settle` |
| `BCIN-9016_01` step 1 action | `tests/wdio/specs/regression/reportEditor/ReportExecution.spec.js` | `BCIN-9016_01 action 1: Read the footer through the stable page-object getter and validate the shared footer oracle` |
| `BCIN-9016_01` step 1 expected | `tests/wdio/pageObjects/report/ReportGrid.js` | `BCIN-9016_01 expected 1: Footer shows rows, columns, and a valid localized Last Updated timestamp with no separate timestamp widget, Invalid Date, or Excel-epoch value` |
| `BCIN-9016_01` cleanup 0 | `tests/wdio/specs/regression/reportEditor/ReportExecution.spec.js` | `BCIN-9016_01 cleanup 0: Leave NormalReport1 in its known reset state` |
| `BCIN-9016_02` step 0 action | `tests/wdio/specs/regression/reportEditor/ReportExecution.spec.js` | `BCIN-9016_02 action 0: Return to Library without changing the report definition and reopen NormalReport1 on the warmed cache` |
| `BCIN-9016_02` step 0 expected | `tests/wdio/pageObjects/report/ReportGrid.js` | `BCIN-9016_02 expected 0: The grid and footer settle from the cached path` |
| `BCIN-9016_02` step 1 action | `tests/wdio/specs/regression/reportEditor/ReportExecution.spec.js` | `BCIN-9016_02 action 1: Read the footer and compare Last Updated with the captured first-open stamp` |
| `BCIN-9016_02` step 1 expected | `tests/wdio/pageObjects/report/ReportGrid.js` | `BCIN-9016_02 expected 1: Last Updated remains present and valid; the footer never falls back to rows and columns only because the cached path was used` |
| `BCIN-9016_02` cleanup 0 | `tests/wdio/specs/regression/reportEditor/ReportExecution.spec.js` | `BCIN-9016_02 cleanup 0: Do not alter the NormalReport1 definition during the cache revisit` |
| `BCIN-9016_03` step 0 action | `tests/wdio/specs/regression/reportEditor/ReportExecution.spec.js` | `BCIN-9016_03 action 0: Open NormalReport1 in consumption mode and apply an available report filter that changes the rendered result set` |
| `BCIN-9016_03` step 0 expected | `tests/wdio/pageObjects/report/ReportGrid.js` | `BCIN-9016_03 expected 0: The grid reflects the chosen filter after the result settles` |
| `BCIN-9016_03` step 1 action | `tests/wdio/specs/regression/reportEditor/ReportExecution.spec.js` | `BCIN-9016_03 action 1: Read the footer again and validate the shared footer oracle against the recorded initial text` |
| `BCIN-9016_03` step 1 expected | `tests/wdio/pageObjects/report/ReportGrid.js` | `BCIN-9016_03 expected 1: Last Updated remains present, parseable, and outside the Excel epoch; the clock need not advance` |
| `BCIN-9016_03` cleanup 0 | `tests/wdio/specs/regression/reportEditor/ReportExecution.spec.js` | `BCIN-9016_03 cleanup 0: Clear the consumption filter so NormalReport1 returns to its reset result set` |
| `BCIN-9016_04` step 0 action | `tests/wdio/specs/regression/reportEditor/ReportExecution.spec.js` | `BCIN-9016_04 action 0: Confirm the initial page-by selections, then change one page-by selection to a different known value` |
| `BCIN-9016_04` step 0 expected | `tests/wdio/pageObjects/report/ReportGrid.js` | `BCIN-9016_04 expected 0: Page-by selection and grid data both change and stabilize` |
| `BCIN-9016_04` step 1 action | `tests/wdio/specs/regression/reportEditor/ReportExecution.spec.js` | `BCIN-9016_04 action 1: Read and validate the footer after the partial-document update` |
| `BCIN-9016_04` step 1 expected | `tests/wdio/pageObjects/report/ReportGrid.js` | `BCIN-9016_04 expected 1: Last Updated remains a valid localized timestamp after the incremental page-by action` |
| `BCIN-9016_04` cleanup 0 | `tests/wdio/specs/regression/reportEditor/ReportExecution.spec.js` | `BCIN-9016_04 cleanup 0: Restore AttributePageBy7 page-by selections to the reset values` |
| `BCIN-9016_05` step 0 action | `tests/wdio/specs/regression/reportEditor/ReportExecution.spec.js` | `BCIN-9016_05 action 0: Open SubsetReportFromTimeProductRegionCube in consumption mode and answer any prompt with its documented default` |
| `BCIN-9016_05` step 0 expected | `tests/wdio/pageObjects/report/ReportGrid.js` | `BCIN-9016_05 expected 0: The subset grid and footer settle` |
| `BCIN-9016_05` step 1 action | `tests/wdio/specs/regression/reportEditor/ReportExecution.spec.js` | `BCIN-9016_05 action 1: Read Last Updated and compare it with the independently obtained cube-update clock` |
| `BCIN-9016_05` step 1 expected | `tests/wdio/pageObjects/report/ReportGrid.js` | `BCIN-9016_05 expected 1: Last Updated matches the cube-update clock within display precision and does not claim normal-report execution or JSON-cache generation time` |
| `BCIN-9016_05` cleanup 0 | `tests/wdio/specs/regression/reportEditor/ReportExecution.spec.js` | `BCIN-9016_05 cleanup 0: Leave SubsetReportFromTimeProductRegionCube in its reset prompt and grid state` |
| `BCIN-9016_06` step 0 action | `tests/wdio/specs/regression/reportEditor/ReportExecution.spec.js` | `BCIN-9016_06 action 0: Open NormalReport1 in Library authoring mode, execute it, and validate Last Updated in the authoring footer` |
| `BCIN-9016_06` step 0 expected | `tests/wdio/pageObjects/report/ReportGrid.js` | `BCIN-9016_06 expected 0: Authoring footer shows a valid Last Updated timestamp before the filter change` |
| `BCIN-9016_06` step 1 action | `tests/wdio/specs/regression/reportEditor/ReportExecution.spec.js` | `BCIN-9016_06 action 1: Alter a report filter using an existing report object, apply it, execute, and wait for the changed grid` |
| `BCIN-9016_06` step 1 expected | `tests/wdio/pageObjects/report/ReportGrid.js` | `BCIN-9016_06 expected 1: The grid changes and Last Updated remains a valid timestamp in authoring, not Invalid Date or the Excel epoch` |
| `BCIN-9016_06` step 2 action | `tests/wdio/specs/regression/reportEditor/ReportExecution.spec.js` | `BCIN-9016_06 action 2: Leave authoring without persisting unintended shared-state changes, then open the same report in consumption mode and validate the footer` |
| `BCIN-9016_06` step 2 expected | `tests/wdio/pageObjects/report/ReportGrid.js` | `BCIN-9016_06 expected 2: Consumption of the restored report still shows Last Updated; the case covers Library authoring, not Workstation or BI Web` |
| `BCIN-9016_06` cleanup 0 | `tests/wdio/specs/regression/reportEditor/ReportExecution.spec.js` | `BCIN-9016_06 cleanup 0: Restore the original report definition even when an assertion fails` |

## Complete receipt

```json
{
  "version": "author-coverage-receipt/v1",
  "cases": [
    {
      "id": "BCIN-9016_01",
      "steps": [
        {
          "index": 0,
          "action": {
            "path": "tests/wdio/specs/regression/reportEditor/ReportExecution.spec.js",
            "anchor": "BCIN-9016_01 action 0: Sign in as the primary user and open NormalReport1 in consumption mode"
          },
          "expected": {
            "path": "tests/wdio/pageObjects/report/ReportGrid.js",
            "anchor": "BCIN-9016_01 expected 0: The grid header, first data row, and footer settle"
          }
        },
        {
          "index": 1,
          "action": {
            "path": "tests/wdio/specs/regression/reportEditor/ReportExecution.spec.js",
            "anchor": "BCIN-9016_01 action 1: Read the footer through the stable page-object getter and validate the shared footer oracle"
          },
          "expected": {
            "path": "tests/wdio/pageObjects/report/ReportGrid.js",
            "anchor": "BCIN-9016_01 expected 1: Footer shows rows, columns, and a valid localized Last Updated timestamp with no separate timestamp widget, Invalid Date, or Excel-epoch value"
          }
        }
      ],
      "cleanup": [
        {
          "index": 0,
          "path": "tests/wdio/specs/regression/reportEditor/ReportExecution.spec.js",
          "anchor": "BCIN-9016_01 cleanup 0: Leave NormalReport1 in its known reset state"
        }
      ]
    },
    {
      "id": "BCIN-9016_02",
      "steps": [
        {
          "index": 0,
          "action": {
            "path": "tests/wdio/specs/regression/reportEditor/ReportExecution.spec.js",
            "anchor": "BCIN-9016_02 action 0: Return to Library without changing the report definition and reopen NormalReport1 on the warmed cache"
          },
          "expected": {
            "path": "tests/wdio/pageObjects/report/ReportGrid.js",
            "anchor": "BCIN-9016_02 expected 0: The grid and footer settle from the cached path"
          }
        },
        {
          "index": 1,
          "action": {
            "path": "tests/wdio/specs/regression/reportEditor/ReportExecution.spec.js",
            "anchor": "BCIN-9016_02 action 1: Read the footer and compare Last Updated with the captured first-open stamp"
          },
          "expected": {
            "path": "tests/wdio/pageObjects/report/ReportGrid.js",
            "anchor": "BCIN-9016_02 expected 1: Last Updated remains present and valid; the footer never falls back to rows and columns only because the cached path was used"
          }
        }
      ],
      "cleanup": [
        {
          "index": 0,
          "path": "tests/wdio/specs/regression/reportEditor/ReportExecution.spec.js",
          "anchor": "BCIN-9016_02 cleanup 0: Do not alter the NormalReport1 definition during the cache revisit"
        }
      ]
    },
    {
      "id": "BCIN-9016_03",
      "steps": [
        {
          "index": 0,
          "action": {
            "path": "tests/wdio/specs/regression/reportEditor/ReportExecution.spec.js",
            "anchor": "BCIN-9016_03 action 0: Open NormalReport1 in consumption mode and apply an available report filter that changes the rendered result set"
          },
          "expected": {
            "path": "tests/wdio/pageObjects/report/ReportGrid.js",
            "anchor": "BCIN-9016_03 expected 0: The grid reflects the chosen filter after the result settles"
          }
        },
        {
          "index": 1,
          "action": {
            "path": "tests/wdio/specs/regression/reportEditor/ReportExecution.spec.js",
            "anchor": "BCIN-9016_03 action 1: Read the footer again and validate the shared footer oracle against the recorded initial text"
          },
          "expected": {
            "path": "tests/wdio/pageObjects/report/ReportGrid.js",
            "anchor": "BCIN-9016_03 expected 1: Last Updated remains present, parseable, and outside the Excel epoch; the clock need not advance"
          }
        }
      ],
      "cleanup": [
        {
          "index": 0,
          "path": "tests/wdio/specs/regression/reportEditor/ReportExecution.spec.js",
          "anchor": "BCIN-9016_03 cleanup 0: Clear the consumption filter so NormalReport1 returns to its reset result set"
        }
      ]
    },
    {
      "id": "BCIN-9016_04",
      "steps": [
        {
          "index": 0,
          "action": {
            "path": "tests/wdio/specs/regression/reportEditor/ReportExecution.spec.js",
            "anchor": "BCIN-9016_04 action 0: Confirm the initial page-by selections, then change one page-by selection to a different known value"
          },
          "expected": {
            "path": "tests/wdio/pageObjects/report/ReportGrid.js",
            "anchor": "BCIN-9016_04 expected 0: Page-by selection and grid data both change and stabilize"
          }
        },
        {
          "index": 1,
          "action": {
            "path": "tests/wdio/specs/regression/reportEditor/ReportExecution.spec.js",
            "anchor": "BCIN-9016_04 action 1: Read and validate the footer after the partial-document update"
          },
          "expected": {
            "path": "tests/wdio/pageObjects/report/ReportGrid.js",
            "anchor": "BCIN-9016_04 expected 1: Last Updated remains a valid localized timestamp after the incremental page-by action"
          }
        }
      ],
      "cleanup": [
        {
          "index": 0,
          "path": "tests/wdio/specs/regression/reportEditor/ReportExecution.spec.js",
          "anchor": "BCIN-9016_04 cleanup 0: Restore AttributePageBy7 page-by selections to the reset values"
        }
      ]
    },
    {
      "id": "BCIN-9016_05",
      "steps": [
        {
          "index": 0,
          "action": {
            "path": "tests/wdio/specs/regression/reportEditor/ReportExecution.spec.js",
            "anchor": "BCIN-9016_05 action 0: Open SubsetReportFromTimeProductRegionCube in consumption mode and answer any prompt with its documented default"
          },
          "expected": {
            "path": "tests/wdio/pageObjects/report/ReportGrid.js",
            "anchor": "BCIN-9016_05 expected 0: The subset grid and footer settle"
          }
        },
        {
          "index": 1,
          "action": {
            "path": "tests/wdio/specs/regression/reportEditor/ReportExecution.spec.js",
            "anchor": "BCIN-9016_05 action 1: Read Last Updated and compare it with the independently obtained cube-update clock"
          },
          "expected": {
            "path": "tests/wdio/pageObjects/report/ReportGrid.js",
            "anchor": "BCIN-9016_05 expected 1: Last Updated matches the cube-update clock within display precision and does not claim normal-report execution or JSON-cache generation time"
          }
        }
      ],
      "cleanup": [
        {
          "index": 0,
          "path": "tests/wdio/specs/regression/reportEditor/ReportExecution.spec.js",
          "anchor": "BCIN-9016_05 cleanup 0: Leave SubsetReportFromTimeProductRegionCube in its reset prompt and grid state"
        }
      ]
    },
    {
      "id": "BCIN-9016_06",
      "steps": [
        {
          "index": 0,
          "action": {
            "path": "tests/wdio/specs/regression/reportEditor/ReportExecution.spec.js",
            "anchor": "BCIN-9016_06 action 0: Open NormalReport1 in Library authoring mode, execute it, and validate Last Updated in the authoring footer"
          },
          "expected": {
            "path": "tests/wdio/pageObjects/report/ReportGrid.js",
            "anchor": "BCIN-9016_06 expected 0: Authoring footer shows a valid Last Updated timestamp before the filter change"
          }
        },
        {
          "index": 1,
          "action": {
            "path": "tests/wdio/specs/regression/reportEditor/ReportExecution.spec.js",
            "anchor": "BCIN-9016_06 action 1: Alter a report filter using an existing report object, apply it, execute, and wait for the changed grid"
          },
          "expected": {
            "path": "tests/wdio/pageObjects/report/ReportGrid.js",
            "anchor": "BCIN-9016_06 expected 1: The grid changes and Last Updated remains a valid timestamp in authoring, not Invalid Date or the Excel epoch"
          }
        },
        {
          "index": 2,
          "action": {
            "path": "tests/wdio/specs/regression/reportEditor/ReportExecution.spec.js",
            "anchor": "BCIN-9016_06 action 2: Leave authoring without persisting unintended shared-state changes, then open the same report in consumption mode and validate the footer"
          },
          "expected": {
            "path": "tests/wdio/pageObjects/report/ReportGrid.js",
            "anchor": "BCIN-9016_06 expected 2: Consumption of the restored report still shows Last Updated; the case covers Library authoring, not Workstation or BI Web"
          }
        }
      ],
      "cleanup": [
        {
          "index": 0,
          "path": "tests/wdio/specs/regression/reportEditor/ReportExecution.spec.js",
          "anchor": "BCIN-9016_06 cleanup 0: Restore the original report definition even when an assertion fails"
        }
      ]
    }
  ]
}
```
