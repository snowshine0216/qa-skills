# How Library WDIO tests are invoked locally (`tests/wdio`)

Inspected checkout: `/Users/xuyin/Documents/Repository/web-dossier` (Documents, `m2021`). Contrast CI Groovy: `/Users/xuyin/Documents/Repository/application_jenkins_configfile/libraryTest/Jenkinsfile_web.groovy`. Did not run tests.

Parent question: what `qa-wdio-author` would execute at reserved stage `local_run`. Facts only.

---

## Verdict

Local WDIO is run from **`tests/wdio` as cwd**. The XML analogue of Jenkins is:

```sh
cd /Users/xuyin/Documents/Repository/web-dossier/tests/wdio
HEADLESS=1 npm run regression -- \
  --xml=specs/regression/config/<ConfigFile> \
  --baseUrl=<Library URL> \
  --params.credentials.username=<user>
```

`<ConfigFile>` is the XML **basename** (same as Jenkins `$ConfigFile`). `--xml` is a path **relative to `tests/wdio`**. `--specKind regression` is already baked into `npm run regression`. Password is omitted or empty (`DEFAULT_PARAMS.credentials.password` is `''`; Jenkins `Password` default is `''`). There is **no** `TESTER_PASSWORD` env var in this harness.

`npm run regression` is the local script (`RETRY=0`, **headed unless** `HEADLESS=1`). `npm run regression-CI` is the CI script (`RETRY=2`, `MAX_INSTANCES=2`, `HEADLESS=1`). CLAUDE.md’s documented one-TC local form is `HEADLESS=1 npx wdio wdio.conf.ts … --specKind regression --tcList …` from the same cwd.

`--xml` selects **every** `<TestSuite>` in that one XML into **one** WDIO process. `--tcList` wins over `--xml` if both are non-empty. Framework is **Jasmine**, not Mocha. Pass = WDIO CLI exit 0 after Jasmine TCs in the selection pass (excluded TCs are skipped, not failures). Allure raw is always written; HTML Allure / JUnit are not a local pass gate. ChromeDriver is the **`wdio-chromedriver-service` + npm `chromedriver` package**, not a PATH binary. CLI username is **one value for the whole run**; privilege / second users are **hardcoded in the spec** (or `switchUser`), not per-suite in XML, and not looked up as login from `testData/users.json`.

---

## 1. `package.json` scripts

File: `/Users/xuyin/Documents/Repository/web-dossier/tests/wdio/package.json`

```json
"wdio": "cross-env MAX_INSTANCES=2 RETRY=1 wdio run ./wdio.conf.ts --specKind demo",
"ci": "cross-env RETRY=2 HEADLESS=1 wdio run ./wdio.conf.ts --specKind pre-checkin --glob 'specs/pre-checkin/*/*.spec.js'",
"wdio-raw": "wdio run ./wdio.conf.ts",
"infra": "cross-env RETRY=0 wdio run ./wdio.conf.ts --specKind infra-test",
"pre-checkin": "wdio run ./wdio.conf.ts --specKind pre-checkin --glob 'specs/pre-checkin/*/*.spec.js'",
"regression": "cross-env RETRY=0 wdio run ./wdio.conf.ts --specKind regression",
"regression-noretry": "HEADLESS=1 wdio run ./wdio.conf.ts --specKind regression",
"regression-premerge": "cross-env RETRY=2 wdio run ./wdio.conf.ts --specKind regression --spectre.url='http://10.23.38.50:3000'",
"regression-edge": "wdio run ./wdio.conf.ts --specKind regression",
"regression-ABA": "cross-env RETRY=2 HEADLESS=1 wdio run ./wdio.conf.ts --specKind regression",
"regression-web": "cross-env MAX_INSTANCES=2 RETRY=2 HEADLESS=1 wdio run ./wdio.conf.ts --specKind web_regression",
"regression-CI": "cross-env RETRY=2 MAX_INSTANCES=2 HEADLESS=1 wdio run ./wdio.conf.ts --specKind regression",
"regression-CI-HQ": "cross-env MAX_INSTANCES=2 RETRY=2 HEADLESS=1 wdio run ./wdio.conf.ts --specKind regression-hq",
"regression-hq": "wdio run ./wdio.conf.ts --specKind regression-hq",
"premerge-customapp-CI": "cross-env HEADLESS=1 wdio run ./wdio.conf.ts --specKind regression --xml specs/regression/config/premerge/CustomApp_all.config.xml",
"postinstall": "npm run update-chromedriver && patch-package",
"update-chromedriver": "node ./node_modules/chromedriver/install.js",
"allure-report": "npm run gen-allure-report && allure open ./reports/allure-report",
"gen-allure-report": "allure generate ./reports/allure-raw --clean -o ./reports/allure-report"
```

Facts from those lines:

| Script | `--specKind` | `RETRY` | `HEADLESS` | `MAX_INSTANCES` |
|---|---|---|---|---|
| `wdio` | **demo** (not regression) | 1 | unset → headed | 2 |
| `regression` | regression | **0** | unset → headed | unset → 1 (see §7) |
| `regression-noretry` | regression | unset → 0 | **1** | unset → 1 |
| `regression-CI` | regression | **2** | **1** | **2** |

There is no script named `local` or `headless`. Headless is the `HEADLESS` env var, not an npm script name.

Repo root has **no** `package.json`; npm scripts live only under `tests/wdio`.

---

## 2. CLI flags that actually work

Parser: `yargs` in `wdio.conf.ts` (`npx wdio run ./wdio.conf.ts -h`). Extra args after `npm run <script> --` are forwarded.

### `--xml` vs `--tcList` vs `--spec` vs `--glob` vs `--featureList`

From `wdio.conf.ts`:

```226:263:/Users/xuyin/Documents/Repository/web-dossier/tests/wdio/wdio.conf.ts
        baseUrl: {
            describe: 'WDIO base url',
            demandOption: true,
        },
        specKind: { … default: 'regression' },
        featureList: { describe: 'Run by feature list, such as "Favorites,Bookmark"', type: 'string' },
        tcList: { describe: 'Run by TC list, such as "TC31543,TC73329"', type: 'string' },
        xml: {
            describe: 'Run by xml config, such as "specs/regression/config/test.config.xml"',
            type: 'string',
            normalize: true,
        },
        glob: { describe: 'Run by specFiles of glob pattern, such as "specs/demo/*/*.spec.js"', type: 'string' },
```

`selectTC` precedence is **featureList, then tcList, then xml** — not XML-first:

```220:234:/Users/xuyin/Documents/Repository/web-dossier/tests/wdio/scripts/selectTC.ts
export default function selectTC({ featureList, tcList, xml: xmlFilePath }, { resolveBaseDir }): InputJSON | null {
    if (featureList) { … }
    else if (tcList) { … }
    else if (xmlFilePath) { … }
    return null;
}
```

If all three are absent, `pickSpecFilesAndTestcases` returns `glob` if set, else `null` (WDIO’s own `--spec` / `--suite` then apply):

```911:935:/Users/xuyin/Documents/Repository/web-dossier/tests/wdio/wdio.conf.ts
function pickSpecFilesAndTestcases({ featureList, tcList, xml, glob }, specKind: string): string[] | null {
    …
    const inputJSON = selectTc({ featureList, tcList, xml }, { resolveBaseDir: `specs/${specKind}` });
    …
    if (inputJSON) {
        fs.writeJSONSync('.by-tc/input.json', inputJSON, { spaces: 2 });
        return Object.keys(inputJSON);
    } else {
        fs.writeFileSync('.by-tc/input.json', '');
        return glob ? [glob] : null;
    }
}
```

`--xml` `normalize: true` is yargs `path.normalize`, **not** `path.resolve`. Relative paths stay relative to cwd.

`selectTC.md` documents working local forms (infra, not regression, but same flags):

```93:123:/Users/xuyin/Documents/Repository/web-dossier/tests/wdio/scripts/selectTC.md
## Run with --xml
HEADLESS=1 npm run infra -- --baseUrl=$BASE_URL --xml specs/infra-test/config/test.config.xml
…
## Run by specFile
### using built-in --spec, not recommended
HEADLESS=1 npm run infra -- --baseUrl=$BASE_URL --spec specs/infra-test/specFolder/a.spec.js
### using glob pattern with --glob
HEADLESS=1 npm run infra -- --baseUrl=$BASE_URL --glob 'specs/infra-test/*/*.spec.js'
```

CLAUDE.md: **do not grep**; `--mochaOpts.grep` / `--jasmineOpts.grep` have no effect; `--spec` still loads the whole spec; `--tcList TCxxxxx[,TCyyyy]` (no spaces) is the TC filter; non-matching `it()`s are Jasmine `excluded`.

`--specKind` must match the tree under `specs/`. `npm run wdio` hardcodes `--specKind demo`. A regression XML under `specs/regression/config/` will not resolve if you use `npm run wdio` unless you also pass `--specKind regression` (and even then demo is already on the script line; last yargs value wins only if both parse — safer to use `npm run regression` / `npx wdio wdio.conf.ts --specKind regression`).

### `--baseUrl` / TestURL

`baseUrl` is **required** (`demandOption: true`). Config object sets `baseUrl: ''` with comment “pass in via command line”. Jenkins interpolates `--baseUrl=$TestURL`. Local docs use `--baseUrl=https://…/MicroStrategyLibrary/` (trailing slash in README / CLAUDE.md.local). There is no `--TestURL` flag; TestURL is the Jenkins parameter name only.

### `--params.credentials.username` / `password`

`params` is a nested yargs object. `DEFAULT_PARAMS`:

```187:208:/Users/xuyin/Documents/Repository/web-dossier/tests/wdio/wdio.conf.ts
export const DEFAULT_PARAMS = {
    credentials: {
        username: 'yaqzhu',
        password: '',
        webServerUsername: 'admin',
        webServerPassword: 'admin',
    },
    browser: { browserName: 'chrome' },
    …
};
```

Merged: `const params = deepmerge(DEFAULT_PARAMS, argv.params || {});` then `global.browsers.params = params`. Comment in conf:

```
When we run wdio like `wdio run ./wdio.conf.ts --params.credentials.username=abc`
We can access this variable in specFile like `browsers.params.credentials.username`
```

Helpers: `getAccountName()` / `getAccountPassword()` in `utils/index.js` read those same fields.

README XML example (fullwidth `。` typo on one line):

```sh
npm run wdio -- --baseUrl=https://hanw15949-t.labs.microstrategy.com:8443/MicroStrategyLibrary/  --params.credentials。username=tester_auto --xml specs/demo/config/Bookmark.config.xml
```

Correct ASCII form on the next README lines: `--params.credentials.username=tester_auto`.

### Headless / headed

Not a CLI flag. Env `HEADLESS` truthy → Chrome args `headless`, `disable-gpu`, `window-size=1200,800`. Unset → those args omitted (headed). CLAUDE.md: “Prefix any run with `HEADLESS=1` … omit it only when you need to watch the run.”

### ChromeDriver / browser

Default `params.browser.browserName` is `'chrome'`. Override: `--params.browser.browserName=safari` (Safari forces `maxInstances = 1` and uses `safaridriver` service). Chrome uses `wdio-chromedriver-service` with a dynamically allocated port (`getAvailablePort()`), not Selenium Grid.

### Retries / MaxRetry

`specFileRetries = parseInt(RETRY || '0', 10)` from **env `RETRY`**, not a `--MaxRetry` CLI flag. Jenkins parameter is `MaxRetry`; Groovy does `export RETRY=${MaxRetry}` in a **separate** `sh` from the `npm run` (see §10). The `regression-CI` script itself is `cross-env RETRY=2 …`. Local `regression` is `RETRY=0`. Framework is Jasmine (`framework: 'jasmine'`); there are no Mocha retries.

`bail: 0` — do not stop the run on first failure.

---

## 3. Cwd

Yes: **`tests/wdio`**.

Evidence:

- Root `CLAUDE.md.local`: `cd tests/wdio` then `npm run wdio -- …`.
- `by-tc/worker.ts`: “We expect wdio is running in the root of the project (aka the folder containing package.json). By default, whenever we use npm-scripts to run wdio, the current working directory is the root of the project.” That package.json is `tests/wdio/package.json`.
- `selectTC` / XML `fs.existsSync(filePath)` and `resolveBaseDir: specs/${specKind}` are relative to cwd.
- `.by-tc/input.json`, `CurrentVersion.txt`, `reports/allure-raw`, `downloads/` are all under cwd.
- Jenkins: `dir("${WORKSPACE}/tests/wdio"){ … npm run regression-CI -- --xml=specs/regression/config/$ConfigFile … }`.

`npm run` **must** be issued in `tests/wdio` (or with `--prefix tests/wdio`). There is no root npm workspace wrapping these scripts.

---

## 4. How XML ConfigFile is passed

Jenkins:

```
npm run regression-CI -- --xml=specs/regression/config/$ConfigFile
```

`$ConfigFile` is the **basename** (e.g. `CustomApp.config.xml`, `Explorer_FileUpload.config.xml`), an extra job parameter, not declared in the Groovy `parameters {}` block. Path after `--xml=` is **relative to `tests/wdio`**.

Local analogue (same relative path, local script instead of `-CI`):

```sh
cd tests/wdio
HEADLESS=1 npm run regression -- --xml=specs/regression/config/Explorer_FileUpload.config.xml --baseUrl=<url> --params.credentials.username=<user>
```

Equals-form (`--xml=…`) and space-form (`--xml …`) both parse in yargs. `selectTC.md` uses space; Jenkins uses `=`.

`converXML2InputJSON` reads that file, then for each `<TestSuite name='Foo.spec.js'>` globs `specs/${specKind}/**/${fileName}` (exactly one match required). TC children become `[TC…]` strings in `.by-tc/input.json`. The XML does **not** contain usernames, baseUrl, or passwords.

Missing file: `throw new Error(\`${filePath} does not exist!\`)`.

---

## 5. Two-user / privilege specs — how credentials bind

**CLI username is process-global.** One `--params.credentials.username` is merged into `browsers.params.credentials` in `beforeSession` for every worker. There is no per-TestSuite username in XML.

Three binding patterns exist:

### A. CLI user for the whole spec

`customCredentials(suffix)` appends a suffix to the CLI username:

```25:36:/Users/xuyin/Documents/Repository/web-dossier/tests/wdio/constants/index.js
export const customCredentials = (customSuffix, pwd) => {
    try {
        return {
            credentials: {
                username: `${browsers.params.credentials.username}${customSuffix}`,
                password: pwd ? pwd : '',
            },
        };
    } catch (err) {
        throw new Error(`customCredentials(): Tester account credentials are required.`, err);
    }
};
```

Pre-checkin specs (`CI_ReportFilter.spec.js`, `CI_ListView.spec.js`, …) `loginPage.login(specConfiguration.credentials)` from that helper. `ManageLibrary.spec.js` logs in with `browsers.params.credentials` and uses `users[username].id` from `users.json` as an **ID lookup**, not as login.

### B. Hardcoded suite users (Explorer, privilege-hide)

Explorer File Upload logs in as `bot.explorerFileUpload` (`username: 'bot2_auto_fileupload', password: ''`), not the CLI tester. The no-privilege TC switches to another hardcoded user:

```275:287:/Users/xuyin/Documents/Repository/web-dossier/tests/wdio/specs/regression/explorer/Explorer_FileUpload.spec.js
    it('[TC99041_07] no privilege to upload', async () => {
        await explorer.goToLibraryHome();
        await libraryPage.switchUser(bot.unstructuredDataNoPrivilegeUser);
        …
        await libraryPage.switchUser(bot.explorerFileUpload);
    });
```

`constants/bot2.js`: `unstructuredDataNoPrivilegeUser = { username: 'bot2_auto_unstructure_nopri', password: '' }`.

Explorer Basic QA: `loginPage.login(bot.explorerUser)` (`bot2_explorer`, empty password). Passing `--params.credentials.username` does **not** change that login.

Manage Access privilege-hide (info window “manage access” absent) defines users inline and `switchUser`s:

```7:40:/Users/xuyin/Documents/Repository/web-dossier/tests/wdio/specs/regression/sharewithacl/ManageAccess.spec.js
    const manageAccessUser = { credentials: { username: 'tester_auto_ma', password: '' } };
    …
    const manageAccessWithoutPrivilegeWithFullACL = {
        credentials: { username: 'tester_auto_ma_noprivilege_full_acl', password: '' },
    };
```

```260:262:/Users/xuyin/Documents/Repository/web-dossier/tests/wdio/specs/regression/sharewithacl/ManageAccess.spec.js
        await libraryPage.switchUser(manageAccessWithoutPrivilegeWithFullACL.credentials);
```

`LibraryPage.switchUser(credentials)` logs out if needed, then `loginPage.login(credentials)` (or guest).

Collaboration privilege XML `Collaboration_07Privilege.config.xml` maps to `CollaborationE2E_m2021_PrivilegeTest.spec.js`, which logs in as `consts.test100.credentials` / `consts.nocollab.credentials` / `consts.partaccess.credentials` from `constants/collaborationPrivate.js` (`password: ''` on those users).

Export privilege: `loginPage.login({username: 'nee_auto', password: ''})` etc. Git privilege: `{ username: 'test_no_git_priv', password: 'mstr123#' }` hardcoded in the spec; CLI is only used for `webServerUsername` / `webServerPassword` in a comment-example command.

### C. `testData/users.json`

Most entries are `{ id, name }` keyed by username (user GUID / display name). A minority have nested `credentials: { username, password }` (SAML/OIDC/admin-style). Specs that `import users from '../../../testData/users.json'` typically index `users[cliUsername].id` or pick a named IdP user (`users['okta_nopri']`). **XML does not point at this file. Login password for lab Library users is not sourced from users.json for Explorer.**

`LoginPage.standardLogin` types `credentials.username` and `credentials.password` into the form; empty password is a real empty field, not an env lookup.

---

## 6. Pass / fail

- **Framework:** Jasmine (`wdio.conf.ts` `framework: 'jasmine'`, `defaultTimeoutInterval: 30 * 60 * 1000`).
- **Retries locally:** `npm run regression` → `RETRY=0` → `specFileRetries = 0`. CI script → 2. by-tc retries **failed TCs inside a retried spec file**, not Mocha `this.retries`.
- **Exit code:** no `process.exit` in `wdio.conf.ts`. WDIO CLI (`@wdio/cli` 8.43.0) is the process; Jasmine failed specs make the CLI fail. `bail: 0` still runs remaining TCs. Result-summary service prints `Test Result Summary` (search “test summary” / the banner in `generateTestSummary.ts`) but does not set the exit code.
- **Excluded TCs** (`👉🚫`) from `--tcList` / XML TC lists are Jasmine `excluded`, counted as skipped in the summary, not failed.
- **Allure:** always a reporter; `onPrepare` empties `./reports/allure-raw`. HTML via `npm run allure-report` is **optional** (“Check with Allure Reports” in README). Jenkins `post { always { allure … path: 'tests/wdio/reports/allure-raw' } }` is CI evidence, not a local gate. Local green does not require opening Allure.
- **JUnit:** **not** configured. Jenkinsfile has `// junit 'junit.xml'` commented out. No `junit` string under `tests/wdio` reporters.
- **Spectre screenshots:** service enabled by default (`spectre.enable` default `true`, url `http://10.23.33.4:3000`). `takeScreenshotByElement` calls `browser.compareScreenshot` then `toMatchBaseline()`, unless `browsers.params.disableScreenshotAssertion`. Specs that call that helper (Explorer File Upload TC01, Manage Access, Collab privilege) need Spectre reachable for those assertions to pass. Visual service (`@wdio/visual-service`) is also always registered (`baselineImage/`, `outputImage/`). Video reporter writes `./reports/videos` (`saveAllVideos: false`).
- **Console gate the docs name:** README “Search 'test summary' in the console”. Summary prints passed/failed spec and TC counts; failed TC ids as a comma list.

---

## 7. ChromeDriver / Selenium

- Service: `'chromedriver'` with `{ port: CHROME_DRIVER_PORT }` when `browserName` is chrome. Package: `wdio-chromedriver-service` + `chromedriver` `^150.0.1`.
- `postinstall` runs `update-chromedriver` → `node ./node_modules/chromedriver/install.js`.
- README: version must match local Chrome; mismatch → `npm run update-chromedriver`. “npm package `chromedriver` is used to download chromedriver binary”.
- CLAUDE.md: `./node_modules/chromedriver/lib/chromedriver/chromedriver --version` vs `Google Chrome.app`; drop a matching Chrome-for-Testing binary into that folder if the npm binary is behind.
- **Not** documented as “chromedriver on PATH”. **Not** Selenium standalone. `runner: 'local'` means WDIO local-runner (Node), not “headed local Chrome”.
- Headless default: **off** unless `HEADLESS` is set. `regression-CI` / `regression-noretry` / `regression-ABA` set it; `regression` does not.

`MAX_INSTANCES` env, default `'1'` if unset (`parseInt(MAX_INSTANCES || '1', 10)`).

---

## 8. Password

| Source | Name | Default |
|---|---|---|
| CLI | `--params.credentials.password` | merge of `DEFAULT_PARAMS` → `''` |
| Jenkins | parameter `Password` | `''` |
| Env | `TESTER_PASSWORD` | **does not exist** in `tests/wdio` |
| Hardcoded lab users (bot2, collab, manage-access, explorer) | `password: ''` | empty |
| Occasional hardcoded | `'newman1#'`, `'mstr123#'`, `'00000000'` | per spec/constants |

Empty lab password is the documented / default path: failure-analysis docs say “password is **blank**”; Jenkins Groovy default `Password` is empty; `standardInputCredential` still `setValue`s the empty string.

Web-server basic auth is a **different** pair: `--params.credentials.webServerUsername` / `webServerPassword` (defaults `admin`/`admin`; Jenkins `mstr` / `hqtoViS+Tu8Vc0Gxx+W8`).

---

## 9. Documented real local invocations

**Root CLAUDE.md.local** (cwd `tests/wdio`):

```sh
cd tests/wdio
npm install
npm run wdio -- --baseUrl=<url> --params.credentials.username=<u> \
    --xml specs/demo/config/<Feature>.config.xml
npm run wdio -- ... --featureList "<Feature>"
npm run wdio -- ... --spec 'specs/demo/<Feature>/foo.spec.js'
npm run wdio -- ... --tcList=TC56656
npm run regression                # full regression
```

**tests/wdio/CLAUDE.md** (one TC, headless — author-facing default):

```bash
HEADLESS=1 npx wdio wdio.conf.ts --baseUrl "https://<env>/MicroStrategyLibrary/" \
    --specKind regression --tcList TC84700_2
```

**README** XML (demo Bookmark, headed `npm run wdio`):

```sh
npm run wdio -- --baseUrl=https://hanw15949-t.labs.microstrategy.com:8443/MicroStrategyLibrary/  --params.credentials。username=tester_auto --xml specs/demo/config/Bookmark.config.xml
```

**selectTC.md** XML (infra):

```sh
HEADLESS=1 npm run infra -- --baseUrl=$BASE_URL --xml specs/infra-test/config/test.config.xml
```

**by-tc README** tcList + retry:

```shell
HEADLESS=1 RETRY=1 npm run wdio-raw -- --specKind infra-test \
    --baseUrl "https://hanw15949-t.labs.microstrategy.com:8443/MicroStrategyLibrary/" --tcList TC1103,TC1104
```

**Spec comment** (git privilege, `--spec` not `--xml`):

```
npm run regression -- --baseUrl=https://mci-jlonq-dev.hypernow.microstrategy.com/MicroStrategyLibrary/ --spec=specs/regression/gitIntegration/gitIntegrationPrivilege.spec.js --params.credentials.webServerUsername=mstr --params.credentials.webServerPassword="…"
```

**One-XML Explorer analogue** (composed from Jenkins xml shape + local `regression` + CLAUDE.md `HEADLESS=1`; not copy-pasted as a single example in README):

```sh
cd tests/wdio
HEADLESS=1 npm run regression -- \
  --xml=specs/regression/config/Explorer_FileUpload.config.xml \
  --baseUrl=https://<env>/MicroStrategyLibrary/ \
  --params.credentials.username=<user>
```

That XML lists TC99041_01–07 in one TestSuite (`Explorer_FileUpload.spec.js`). Login inside the spec is still `bot.explorerFileUpload`, not `<user>`.

---

## 10. Jenkins contrast (`Jenkinsfile_web.groovy`)

Cwd: `dir("${WORKSPACE}/tests/wdio")`. Node via nvm `$NodeVersion` (parameter default `v24.14.0`). Then:

```
sh "source /home/admin/.bashrc && npm install"
sh "source /home/admin/.bashrc && npm install @ffmpeg-installer/linux-x64"
sh "export RETRY=${MaxRetry}"
sh "npm run regression-CI -- --xml=specs/regression/config/$ConfigFile \
--baseUrl=$TestURL \
--params.credentials.username=$Tester \
--params.credentials.password=$Password \
--params.credentials.webServerUsername=$webServerUsername \
--params.credentials.webServerPassword=$webServerPassword \
--spectre.tolerance=$TOLERANCE \
--branch=$Branch \
--save2DB.postExecutionResults=$postExecutionResults \
--save2DB.testSuite=$ConfigFile \
--save2DB.buildNumber=$MSTR_PLATFORM_VERSION \
--save2DB.team='$Team'\
--save2DB.owner='$Owner' \
--save2DB.product='Library Web - Part2' \
--tcList='$tcList' \
--addsIn='$addsIn' \
--save2DB.enableTeamsMessage=true \
--save2DB.buildUrl='$BUILD_URL' \
--params.dbUrl='$DBUrl' "
```

Parameter defaults in the same file: `TestURL=https://mci-u6btx-dev.hypernow.microstrategy.com/MicroStrategyLibrary/`, `Tester=app`, `Password=''`, `HEADLESS=1`, `MaxRetry=3`.

Contrast with local (not definitions of local-green):

- Script is `regression-CI` (`RETRY=2 HEADLESS=1 MAX_INSTANCES=2`), not `regression` (`RETRY=0`, headed).
- Groovy `HEADLESS` parameter is **not** exported into the npm `sh`; headless comes from the npm script’s `cross-env HEADLESS=1`.
- `export RETRY=${MaxRetry}` is a **different** `sh` than `npm run`; `regression-CI` then sets `RETRY=2` via `cross-env` in the npm script.
- `--tcList='$tcList'` with default `''` is falsy in `selectTC`, so `--xml` is used. A non-empty tcList **overrides** xml (§2).
- Extra CI-only flags: `--save2DB.*`, `--branch`, `--spectre.tolerance`, `--addsIn`, `--params.dbUrl`. Local docs do not require them.
- Post: Allure on `tests/wdio/reports/allure-raw`; JUnit commented out.

---

## 11. What “all TCs in the XML” means

One XML → one `selectTC` call → one `inputJSON` object whose keys are **all** matched spec files from **all** `<TestSuite>` elements → `config.specs = Object.keys(inputJSON)` → **one WDIO process**.

`converXML2InputJSON` iterates `$('TestSuite')`; each suite’s `<TC>` texts become `[id]` entries for that spec. Example multi-suite file: `specs/web_regression/config/Authentication_WebAdmin.config.xml` (eight TestSuites / eight spec files). Explorer XMLs are one TestSuite each (e.g. `Explorer_FileUpload.config.xml` lists seven TCs of one spec).

by-tc then **filters `it()`s** to those TC ids (others `excluded`). So “all TCs in the XML” means: every listed TC in every TestSuite, not every `it()` that happens to live in those spec files if the XML omitted some.

Parallelism: `maxInstances` workers (local default 1; `regression-CI` 2). Multiple specs in one XML can run in parallel workers; they share the same `params` (one CLI username).

**Two specs / two usernames in one `npm run`:**

- **Yes**, if each spec **hardcodes** its login (Explorer + a privilege spec in one XML, or Manage Access switching users mid-spec). XML cannot assign usernames.
- **No** as two CLI `--params.credentials.username` values. There is a single `argv.params` merge.
- If both specs use `browsers.params.credentials` / `customCredentials()`, they share the **same** CLI user (plus suffix).
- `npm run regression` without `--xml`/`--tcList`/`--glob`/`--spec` leaves `specs: []` (selectTC returns null, glob is null) — it does **not** mean “run every XML”.

---

## Compact `local_run` fact sheet

| Item | Fact |
|---|---|
| cwd | `…/web-dossier/tests/wdio` |
| XML command | `HEADLESS=1 npm run regression -- --xml=specs/regression/config/<ConfigFile> --baseUrl=<Library URL> --params.credentials.username=<user>` |
| One-TC command (CLAUDE.md) | `HEADLESS=1 npx wdio wdio.conf.ts --baseUrl "https://<env>/MicroStrategyLibrary/" --specKind regression --tcList TC…` |
| Do not use for regression XML | `npm run wdio` (forces `--specKind demo`) |
| Password | omit or empty; no `TESTER_PASSWORD` |
| Headless | `HEADLESS=1` env; not a CLI flag; `regression` does not set it |
| ChromeDriver | npm `chromedriver` + wdio service; match local Chrome |
| Pass | WDIO CLI 0; Jasmine TCs listed in XML/tcList passed; excluded ≠ failed |
| Allure HTML / JUnit | not required for local process success |
| CLI user vs suite user | CLI is global; Explorer/privilege suites often ignore it and hardcode users |
