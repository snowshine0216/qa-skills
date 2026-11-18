// Generated 2026-11-18 from the live ledger (scratch copy) and output/ folders. Prototype data only.
export const bundles = {
 "BCFR-6572": {
  "key": "BCFR-6572",
  "title": "[Report Filter] It shows `This report type is not supported` when i cancel execution for report containing a fitlter has prompt",
  "feature": "BCIN-9416",
  "resolution": "To Do",
  "escape": "confirmed",
  "missedAt": "plan",
  "answers": [
   {
    "field": "missedAt",
    "to": "plan",
    "reason": "the plan should cover it."
   },
   {
    "field": "escapeState",
    "to": "confirmed",
    "reason": "the plan should cover it."
   }
  ],
  "plan": {
   "frozen": null,
   "provenance": null,
   "closest": []
  },
  "runs": [
   {
    "run": "BCIN-9416 · 20261023-1959-rerender",
    "ref": "qa-test-run/BCIN-9416/runs/20261023-1959-rerender/test-results.md",
    "linked": {
     "issue": "I-09",
     "title": "[Report Editor] Saving a report with an ordinary local filter shows \"This report type is not supported\"",
     "file": "qa-test-run/BCIN-9416/runs/20261023-1959-rerender/findings/issues/I-09.md",
     "audit": "qa-test-run/BCIN-9416/runs/20261023-1959-rerender/audit/I-09.md",
     "cases": [
      {
       "tc": "TC-128",
       "audit": "qa-test-run/BCIN-9416/runs/20261023-1959-rerender/audit/cases/TC-128.md"
      }
     ]
    },
    "closestCases": [],
    "excluded": [],
    "receipts": [],
    "brief": null,
    "shots": []
   },
   {
    "run": "BCIN-9416 · 20261027-092328-r2-preflight",
    "unread": true,
    "ref": "qa-test-run/BCIN-9416/runs/20261027-092328-r2-preflight"
   },
   {
    "run": "BCIN-9416 · 20261027-142730-r2-build01116",
    "unread": true,
    "ref": "qa-test-run/BCIN-9416/runs/20261027-142730-r2-build01116"
   },
   {
    "run": "BCIN-9416 · 20261027-173729-r2-build01144",
    "unread": true,
    "ref": "qa-test-run/BCIN-9416/runs/20261027-173729-r2-build01144"
   }
  ]
 },
 "BCIN-10464": {
  "key": "BCIN-10464",
  "title": "[Report Editor] User doesn't have web save template and filter privilege can save the shortcut filter during save report",
  "feature": "BCIN-9416",
  "resolution": "Will Not Fix",
  "escape": "confirmed",
  "missedAt": "run",
  "answers": [
   {
    "field": "escapeState",
    "to": "confirmed",
    "reason": "ai missed this run as the plan is so huge"
   },
   {
    "field": "missedAt",
    "to": "run",
    "reason": "ai missed this run as the plan is so huge"
   }
  ],
  "plan": {
   "frozen": null,
   "provenance": null,
   "closest": []
  },
  "runs": [
   {
    "run": "BCIN-9416 · 20261023-1959-rerender",
    "ref": "qa-test-run/BCIN-9416/runs/20261023-1959-rerender/test-results.md",
    "linked": null,
    "closestCases": [],
    "excluded": [],
    "receipts": [],
    "brief": null,
    "shots": []
   },
   {
    "run": "BCIN-9416 · 20261027-092328-r2-preflight",
    "unread": true,
    "ref": "qa-test-run/BCIN-9416/runs/20261027-092328-r2-preflight"
   },
   {
    "run": "BCIN-9416 · 20261027-142730-r2-build01116",
    "unread": true,
    "ref": "qa-test-run/BCIN-9416/runs/20261027-142730-r2-build01116"
   },
   {
    "run": "BCIN-9416 · 20261027-173729-r2-build01144",
    "unread": true,
    "ref": "qa-test-run/BCIN-9416/runs/20261027-173729-r2-build01144"
   }
  ]
 },
 "BCIN-10864": {
  "key": "BCIN-10864",
  "title": "[Library Report Editor] Opening a report by its edit URL under a report-mode application removes objects from the grid only",
  "feature": "BCIN-6386",
  "resolution": "To Do",
  "escape": "ai-found",
  "missedAt": null,
  "answers": [],
  "plan": {
   "frozen": "qa-test-plan/BCIN-6386/draft.frozen.md",
   "provenance": "frozen at approval",
   "closest": [
    {
     "tc": "TC-12",
     "title": "TC-12 [P1] ★ Dragging a chip to Report Objects stays grid-only; pivot between dropzones removes nothing (Library-Report / authoring; automat",
     "score": 0.45
    },
    {
     "tc": "TC-19",
     "title": "TC-19 [P2] \"x\" in pause mode (edit without data retrieval), then Resume: grid and Report Objects settle (Library-Report / authoring; automat",
     "score": 0.45
    }
   ]
  },
  "runs": [
   {
    "run": "BCIN-6386 · 20261117-1439",
    "ref": "qa-test-run/BCIN-6386/runs/20261117-1439/test-results.md",
    "linked": {
     "issue": "I-03",
     "title": "[Library Report Editor] Opening a report by its edit URL under a report-mode application removes objects from the grid only",
     "file": "qa-test-run/BCIN-6386/runs/20261117-1439/findings/issues/I-03.md",
     "audit": "qa-test-run/BCIN-6386/runs/20261117-1439/audit/I-03.md",
     "cases": [
      {
       "tc": "TC-32",
       "audit": "qa-test-run/BCIN-6386/runs/20261117-1439/audit/cases/TC-32.md"
      },
      {
       "tc": "TC-19",
       "audit": "qa-test-run/BCIN-6386/runs/20261117-1439/audit/cases/TC-19.md"
      }
     ]
    },
    "closestCases": [
     {
      "tc": "TC-12",
      "audit": "qa-test-run/BCIN-6386/runs/20261117-1439/audit/cases/TC-12.md"
     },
     {
      "tc": "TC-19",
      "audit": "qa-test-run/BCIN-6386/runs/20261117-1439/audit/cases/TC-19.md"
     }
    ],
    "excluded": [],
    "receipts": [
     {
      "file": "qa-test-run/BCIN-6386/runs/20261117-1439/receipts/session-claude-8c1ae057-8daf-4e4a-9f80-3a023d00e929.json",
      "session": "8c1ae057-8daf-4e4a-9f80-3a023d00e929",
      "model": "—"
     }
    ],
    "brief": "qa-test-run/BCIN-6386/runs/20261117-1439/work/lane-brief.md",
    "shots": [
     "qa-test-run/BCIN-6386/runs/20261117-1439/evidence/TC-19-00-paused-editor.png",
     "qa-test-run/BCIN-6386/runs/20261117-1439/evidence/TC-19-01-paused-x-region.png",
     "qa-test-run/BCIN-6386/runs/20261117-1439/evidence/TC-19-02-paused-x-metric-names.png",
     "qa-test-run/BCIN-6386/runs/20261117-1439/evidence/TC-19-03-resume.png"
    ]
   },
   {
    "run": "BCIN-6386 · 20261118-0952",
    "ref": "qa-test-run/BCIN-6386/runs/20261118-0952/test-results.md",
    "linked": null,
    "closestCases": [
     {
      "tc": "TC-12",
      "audit": null
     },
     {
      "tc": "TC-19",
      "audit": null
     }
    ],
    "excluded": [],
    "receipts": [
     {
      "file": "qa-test-run/BCIN-6386/runs/20261118-0952/receipts/session-claude-aff9deaf-59b0-44ec-b8ff-ba0a88186b0e.json",
      "session": "aff9deaf-59b0-44ec-b8ff-ba0a88186b0e",
      "model": "—"
     }
    ],
    "brief": "qa-test-run/BCIN-6386/runs/20261118-0952/work/lane-brief.md",
    "shots": []
   }
  ]
 }
};
