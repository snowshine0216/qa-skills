**Purpose:** Read and change "Allow URLs to Export", the server-wide allowlist that decides whether an image URL (report header/footer image, attribute-form image, HTML container) is fetched into a PDF or Excel export, and restore it exactly afterwards.
**Related:** [./embedding-settings.md](./embedding-settings.md), [../webstation/project-settings.md](../webstation/project-settings.md), [./api-patterns.md](./api-patterns.md), [../bi-web/README.md](../bi-web/README.md)

## The export image gate is "Allow URLs to Export" in BI Web → Preferences → Project Defaults → Security. Library Embedding has nothing to do with it.

```text
BI Web (…/MicroStrategy/servlet/mstrWeb), log in as an administrator
→ username menu (top right) → Preferences
→ left pane: Project Defaults → Security
→ "Allow URLs to Export": type the URL or URL path → Add → Apply
```

On the lab (BI Web 11.6.1200.00629J, 2026-11-20) the page is titled "User Preferences. Strategy", under PREFERENCES LEVEL → Project Defaults → PREFERENCES → Security. The field reads **"Allow URLs for Export"**, with the hint "This setting is applicable to all projects. Learn more." The list is headed "All URLs (20)". Each row has edit and delete icons, and a text box with **Add** sits below the list. **Apply** is next to "Load Default Values"; never click that one, it resets the list. Leave the scope dropdown on "Apply to all projects on the current Intelligence Server".

The setting applies to every project in the environment and to every product that exports. Library report PDF, BI Web PDF and Developer-scheduled exports all go through the IServer. The administrator needs the Web Administration privilege, Configure Server Basic, and read/write on the server definition. A URL that is not allowed is replaced in the PDF by a 256×202 placeholder image, and no message appears anywhere. The report editor preview still shows the image, so always check the exported file (`pdfimages -list`).

Evidence: product help "Specify URLs and URL Paths to Export" (https://www2.strategy.com/producthelp/Current/WebAdmin/WebHelp/Lang_1033/Content/specify_url_and_url_paths_to_export.htm), KB484127 "Securing PDF and Excel Export with Whitelists". BCVE-11805 (2026-11-20): QA changed Library Embedding allowed origins and the images stayed blocked. Dev closed it as not a product issue: "The images are restricted by 'Allow URLS for Export' … I-Server is a back-end application without a domain or origin. It won't require cross-origin configurations like Embedding SDK."

## Read it over REST: GET /api/v2/iserver/settings → urlWhitelist (a ";"-separated string). Record the exact string before any change.

```bash
# administrator session (POST /api/auth/login, loginMode 1), then:
curl -s -b cookies -H "X-MSTR-AuthToken: $T" "$LIB/api/v2/iserver/settings" | jq -r '.urlWhitelist.value' | tr ';' '\n'
```

Sibling keys in the same response: `htmlWhitelist` and `allowHtmlContent` (HTML containers). The project-level `urlFileUploadAllowlist` in `/api/v2/projects/<id>/settings` is a different list, for data import URLs. A lane account without server rights gets `ERR017` on project settings. Run-tested helper: `output/qa-test-run/BCVE-11350/runs/20261118-1132/harness/urlwhitelist.sh get | check-original` (read-only; it compares against a saved copy).

Evidence: tec-l-1183620, 2026-11-20 (web 11.6.1200.00629J, IServer 11.6.1200.00641). The shipped list had 20 entries: `./images/;http://*.arcgis.com/*;http://*.arcgisonline.com/*;http://maps.google.com/*;http://*.gstatic.com/*;http://*.googleapis.com/*;https://*.arcgis.com/*;https://*.arcgisonline.com/*;https://maps-api-ssl.google.com/*;https://*.gstatic.com/*;https://*.googleapis.com/*;https://*.mapbox.com/*;http://d3js.org/*;https://d3js.org/*;http://www.google.com/jsapi;https://www.google.com/jsapi;https://www.google.com/uds/*;https://www.surveymonkey.com/*;https://www.surveygizmo.com/*;https://cdn.shopify.com/*`. A `www.google.com/images/...` logo is not covered.

## Entry forms: a relative path, or an absolute URL starting https://, http:// or file:///; "*" is a wildcard; "/" alone allows every local file.

```text
https://www.google.com/images/*      # every URL under that path
https://*.gstatic.com/*              # any subdomain (form used by the shipped entries)
https://www.google.com/jsapi         # one exact URL
./images/                            # relative path (case sensitive)
/                                    # every local file (the help page's C:\ example)
```

The help page says relative paths are case sensitive. Measured on the lab (BCVE-11350 TC-93, 2026-11-20, Google logo `https://www.google.com/images/branding/…png`):

| Entry | Logo in the PDF |
|---|---|
| `https://www.google.com/images/*` | renders |
| the exact image URL | renders |
| `https://*.google.com/*` | renders |
| `https://www.google.com` (host only, no `*`) | blocked: an entry is a URL pattern, not an origin |
| `http://www.google.com/*` | blocked: the scheme must match |
| `https://WWW.GOOGLE.COM/IMAGES/*` | blocked: absolute URLs are case sensitive |

A change applied on the very next export, with no restart and no cache delete, in 14 Apply cycles. The BI Web PDF gave byte-identical images. An allowed URL that the IServer cannot fetch prints a 28×30 broken-image icon (red X), not the 256×202 "blocked" placeholder. Telling them apart separates "not allowed" from "unreachable or hotlink-protected"; the zhimg test image shows the broken-image icon in the Developer PDF too. After Apply, the help page says to delete PDF/Excel caches (Developer → Administration → System → Monitors → Caches → Documents, Monitor Caches privilege) if an export still shows the old result. Blocked URLs are logged in the IServer `BlockedURL.log` (Linux `…/MicroStrategy/log/`) and, for dashboard PDFs from the PDF Export Engine, in `NEEBlockedURL.log`.

Evidence: help page above; shipped entries on tec-l-1183620.

## Restore the exact string afterwards: remove only the entries you added, Apply, and compare the GET value byte for byte with the recorded copy.

Never remove or reorder shipped entries. The setting is server-wide, so a leftover entry, or a missing one, changes every project's exports.

Evidence: BCVE-11350 run 20261118-1132, `audit/rest/urlwhitelist-original.json` and `urlwhitelist.sh check-original`.
