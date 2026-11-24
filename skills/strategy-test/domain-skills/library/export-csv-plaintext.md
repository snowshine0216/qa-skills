**Purpose:** Drive the Library report CSV and Plain Text export panels (Share > Export to CSV / Export to Plain Text) for enclose-setting tests: open the report under the application that owns the default, read the prefilled "Enclose Each Data Item With" choice, and check the downloaded file. What each setting produces is in `knowledge/domain/library-report-pdf-export-limitations-BCVE-11350.md` (Cross-client settings).
**Related:** [./README.md](./README.md), [./consumption-view.md](./consumption-view.md), [./applications/README.md](./applications/README.md), [../bi-web/report-export.md](../bi-web/report-export.md), [../../interaction-skills/downloads.md](../../interaction-skills/downloads.md)

## The enclose default comes from the application: open the report under it and reload after every application change

Both panels carry MORE SETTINGS > "Enclose Each Data Item With" (None / Double quotes / Single quotes / Other). The prefill is the application's `exportSettings.reportSettings.csvSettings.encloseData` / `plainTextSettings.encloseData` (absent = Double quotes), not a report property, so a report opened outside the application shows the default app's value. Within one page load the panel keeps the last choice, and an application change shows up only after a reload: reload before each case.

```bash
playwright-cli goto 'https://<host>/MicroStrategyLibrary/app/config/<appId>/<projectId>/<reportId>/K53--K46'
# Share is a toggle (consumption-view.md); then "Export to CSV" or "Export to Plain Text"
playwright-cli click '.mstrd-Collapse-header--clickable:has-text("MORE SETTINGS")'
playwright-cli snapshot | grep -n -A6 'Enclose Each Data Item With'   # fresh load => the application's value
# commit with .mstrd-Button--hot.mstrd-Button--lg and capture per interaction-skills/downloads.md
playwright-cli reload   # before the next case, and after editing the application
```

## Check the bytes, not a spreadsheet view

Files start with a UTF-8 BOM and use CRLF line ends. Double quotes doubles an inner `"`; Single quotes and Other write an inner qualifier unescaped, so a split on the qualifier is not a valid parse. The Plain Text delimiter defaults to Comma.

```bash
head -c 3 out.csv | xxd -p            # efbbbf => BOM
grep -c $'\r$' out.csv                # = line count => CRLF
sed -n 2p out.csv | cat -A | head -c 300   # see the qualifier and any doubled quotes
```

Evidence: BCVE-11350 TC-61 to TC-65, web 11.6.1200.00598J, tec-l-1183620 (2026-11-19); owner ruling Q26 (2026-11-20).
