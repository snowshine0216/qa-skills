**Purpose:** Read and change a project-level setting (Workstation → Monitors → Projects → Properties → All Settings) through the GUI or through REST (`PATCH /api/v2/projects/<pid>/settings`), and know why a newly shipped setting can be missing from both.
**Related:** [./README.md](./README.md), [./environment-settings.md](./environment-settings.md), [../library/api-patterns.md](../library/api-patterns.md), [../library/export-url-allowlist.md](../library/export-url-allowlist.md)

## GUI path: Monitors → Projects → right-click the project → Properties → "All Settings" tab, then use the in-frame Search box. Booleans are switches, and nothing is saved until the window's Save button.

```text
playwright-cli goto "https://<host>/MicroStrategyLibrary/apps/workstation/#/projects"
# the project grid is in an iframe: snapshot, right-click the name cell (e.g. "MicroStrategy Tutorial") → menuitem "Properties"
# window URL: #/properties/<pid>?type=32&subType=8192&tab=General&ctx=...&windowId=projectsMonitor
# click tab "All Settings" (iframe allProjectSettings) → fill its textbox "Search" → the row shows label + REST key:
#   row "Apply all report PDF settings in Library applyAllPDFSettingsForReportInLibrary ..."
#     switch "applyAllPDFSettingsForReportInLibrary"            # [checked] when On
# top-level button "Save" persists; "Cancel" discards with no prompt
```

The All Settings list is built from the admin-rest settings config, so each row's second line is the REST key you use below. On first open, Workstation can show a "Select Projects" (Active Projects) modal. That is the admin user's own filter preference, written with `PUT /api/preferences/user/adminhub` (`adminhubActiveProjectIds`). It is not a project setting.

Evidence: BCVE-11350 run 20261118-1132, 2026-11-21, tec-l-1183620 (web 11.6.1200.00662J, IServer 11.6.1200.00683, container 11.6.1200.0146), administrator account. Screenshots `evidence/api-capture/ac-02…ac-05`.

## Save sends ONE request: PATCH /api/v2/projects/<pid>/settings with the FULL settings set. For fixtures, send only the key you change: the server merges it.

```http
PATCH <library>/api/v2/projects/<pid>/settings
X-MSTR-AuthToken: <token>          # plus the session cookies from POST /api/auth/login (loginMode 1, an administrator)
X-MSTR-ProjectID: <pid>
Content-Type: application/json

{ "applyAllPDFSettingsForReportInLibrary": { "value": true } }
```

```bash
# read back one key (GET returns every setting as {"<key>":{"value":...}})
curl -s -b cookies -H "X-MSTR-AuthToken: $T" -H "X-MSTR-ProjectID: $PID" "$LIB/api/v2/projects/$PID/settings" | jq -c '{applyAllPDFSettingsForReportInLibrary}'
```

The response is 200 with the full settings object. The GUI body carried about 240 keys (every setting except locale ones), but a one-key body is enough. Measured: a dump of all 245 keys, then a one-key PATCH to On, changed only that key in the diff. PATCH back to Off gave a dump byte-identical to the first. The change shows in the GUI the next time the Properties window is opened. Run-tested helper: `output/qa-test-run/BCVE-11350/runs/20261118-1132/harness/project-setting.sh get|set|dump` (`ACC=QA_LIBRARY_ADMINISTRATOR`; it never prints credentials).

Use REST only to set up or tear down a test whose purpose is not the Workstation GUI (for example, set the project switch before a Library export test). When the GUI itself is under test, use the GUI. Inside a browser test run, the REST ban in [SKILL.md](../../SKILL.md) still applies. Always record the value first and restore it at the end: the setting applies to every user of the project.

Gap (inferred from the full-body PATCH, not tested): if a Properties window stays open while another tool changes a setting, saving that window writes back the values it loaded and silently undoes the other change. Reopen the window before saving.

Evidence: captured with a Playwright request/response listener on the Workstation page (`evidence/api-capture/captured-writes.json`, no auth headers kept). Before/after dumps are `settings-A-off.json`, `settings-B-on.json` and `settings-C-off.json`, all from the same run.

## A newly shipped project setting is invisible in REST AND in the GUI until the metadata is updated: admin-rest drops every property the project's metadata does not define.

```text
# symptom: code is deployed, but the key is absent from
GET /api/v2/projects/<pid>/settings                 # 244 keys instead of 245
GET /api/v2/projects/<pid>/settings/config          # per-project config (the global /api/v2/projects/settings/config is a 404, ERR004)
# and the All Settings search finds no row
```

A new project setting usually takes three PRs:
- **binsource:** a `PROPERTYDEF` in `CNFGPROP.PDS`, with the property set's `INCREMENTAL_UPDATE` bumped, e.g. `11.06.12.0000`.
- **admin-rest:** the key in `ProjectSettingsConfiguration.json` and `PropertySet.java`.
- **workstation-settings:** the label.

admin-rest calls `collectUnfoundPropertySetSettings` and then `removeUnfoundPropertySetSettings`. These remove any key whose property-set item the project's metadata lacks, so the key disappears from the settings and from the config, and the GUI row goes with it. On container envs, an image upgrade does not update the metadata: the `iserver-post-upgrade` job only runs the Platform Analytics bootstrap. Someone has to run Update Metadata (Workstation, or the Configuration Wizard). Afterwards the key appears with its PDS default, and no restart is needed.

How to tell "not deployed" from "metadata not updated" on a k3s env (read-only `kubectl exec`):
- **PDS in the iserver pod:** `grep -c -a <PropertyName> /opt/mstr/MicroStrategy/install/CNFGPROP.PDS`
- **admin-rest config in the library pod:** `unzip -p /usr/local/tomcat/webapps/0/WEB-INF/lib/restful-api-1.0-SNAPSHOT-jar-with-dependencies.jar ProjectSettingsConfiguration.json | grep -c <restKey>`

If both are present but REST lacks the key, the metadata is the problem. `build-inclusion check` proves code ancestry only; see qa-skills issue #1242.

Evidence: BCVE-11350, 2026-11-21. With container 11.6.1200.0146 deployed, both greps returned 1, yet REST had 244 keys with no `applyAllPDFSettingsForReportInLibrary`. After the owner ran the metadata update, REST had 245 keys and the key read `{"value": false}`, and the GUI row appeared, Off. Sources: admin-rest `ProjectSettingUtil.java` and `ProjectServiceV2Impl.java` (m2021); binsource PR #1402; workstation-settings PR #974 (its body lists the metadata update as a prerequisite).

## A lane account without server rights gets ERR017 on /api/v2/projects/<pid>/settings. Use the administrator slot for project settings.

Evidence: BCVE-11350 round 3 (2026-11-20). `probe-env.sh` with the lane account ai-admin-1 got ERR017, while `QA_LIBRARY_ADMINISTRATOR` read all the keys.
