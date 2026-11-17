---
name: mobile-app
disable-model-invocation: true
description: Fetch, install, and upgrade the Strategy Library mobile app on the iOS Simulator and an Android emulator or USB device, trust the MicroStrategy root CA, point the app at a Library server or application, and report installed versions.
version: 0.1.0
command: bash skills/mobile-app/scripts/run.sh
---

# Library mobile app: install and upgrade

Use this skill to put a known Library mobile build on a test device before a
mobile `qa-test-run`, make the device trust the test server's certificate, and
point the app at that server or at one of its applications. It replaces
hand-copying builds and running `simctl` and `adb` commands one at a time. It
never signs in. Signing in and every test step belong to the test plan;
[Driving the apps](#driving-the-apps) shows how an agent does them.

```bash
bash skills/mobile-app/scripts/run.sh status
```

## iOS (Simulator)

Builds come from the iOS UI-testing share
`smb://10.197.82.157/Automation/TestSuites/Github/UItesting_Build/Library/<branch>/MicroStrategy.zip`.
This is the same layout `mstr-tech/iOS-Automation` `GetBuild.sh` uses.
`m2021` is the mainline (next release). `m26xx` folders are release branches.
The zip is a gzipped tar of `Release-iphonesimulator/` that holds
`MicroStrategy.app`: display name "Strategy Library", bundle id
`com.microstrategy.ipad`, universal iPhone and iPad, arm64 and x86_64.

```bash
bash skills/mobile-app/scripts/run.sh ios-fetch --branch m2021        # mount read-only, copy if new, extract
bash skills/mobile-app/scripts/run.sh ios-install                     # iPhone 18 Pro, upgrade in place
bash skills/mobile-app/scripts/run.sh ios-install --device "iPad Pro 11-inch (M5)" --clean
bash skills/mobile-app/scripts/run.sh ios-install --app /path/Older.app --clean   # e.g. start an upgrade test
```

- `ios-fetch` needs `QA_IOS_BUILD_SMB_USER` and `QA_IOS_BUILD_SMB_PASS` in
  `.env`. It mounts the share read-only in a temp folder, copies
  `MicroStrategy.zip` and `status.txt` to
  `output/mobile-builds/ios/<branch>/<share-mtime>/`, skips the copy when the
  same-size file is already there, extracts only the `.app`, points
  `output/mobile-builds/ios/<branch>/latest` at it, and unmounts.
- `ios-install` without `--clean` is an in-place upgrade: `simctl install` over
  the existing app. The data container path changes, but its content (server
  config, preferences, caches) is carried over, the same as an App Store
  upgrade. `--clean` uninstalls first, which gives a first-run state.
- The default device is `QA_IOS_SIM_DEVICE`, or `iPhone 18 Pro` if unset.
  Names match `xcrun simctl list devices available`.
- The first launch sits on the splash screen for about 25 s and then opens the
  built-in demo server (`mobiledossier.microstrategy.com`).
- The `.app` `Info.plist` key `commit_id` is the `mstr-kiai/dossier-mobile`
  commit the build came from (`plutil -extract commit_id raw <App>.app/Info.plist`).
  `build-inclusion check --ios-app|--ios-device` uses it to prove a fix PR is in
  the build before a fix verification.

## Android (emulator or USB device)

One-time setup on macOS, without sudo:

```bash
brew install openjdk@21 && brew install --cask android-commandlinetools
JAVA_HOME=/opt/homebrew/opt/openjdk@21 \
  /opt/homebrew/share/android-commandlinetools/cmdline-tools/latest/bin/sdkmanager \
  --sdk_root="$HOME/Library/Android/sdk" --licenses        # the operator accepts the licenses
bash skills/mobile-app/scripts/run.sh android-setup        # cmdline-tools, platform-tools, emulator, API 36 arm64 image
```

```bash
bash skills/mobile-app/scripts/run.sh android-avd --start               # create BCIN_Phone (Pixel 9, Android 16) and boot it
bash skills/mobile-app/scripts/run.sh android-fetch --branch m2021      # copy + verify the official APK
bash skills/mobile-app/scripts/run.sh android-install --launch          # latest fetched m2021 APK, upgrade in place
bash skills/mobile-app/scripts/run.sh android-install --apk old.apk --clean   # start an upgrade test
```

- `android-fetch` needs `QA_ANDROID_BUILD_SMB_HOST`, `QA_ANDROID_BUILD_SMB_USER`
  and `QA_ANDROID_BUILD_SMB_PASS` in `.env`. It works like this:
  - It mounts the Android hub share `smb://<host>/Hub` read-only. On the
    "ANDROID-HUB" Samba host 10.197.34.228, the account is `func`.
  - It reads `auto/library/apk/official/latest/<branch>/`, which is the same
    folder the `android_ci` agents load as
    `/home/func/hub/auto/library/apk/official/latest/<branch>/`.
  - It copies `MicroStrategy-release.apk` and `CurrentVersion.txt`
    (`CURRENT_VERSION=11.6.1200.00007`) to
    `output/mobile-builds/android/<branch>/<CURRENT_VERSION>/`. It skips the
    copy when a file of the same size is already there.
  - It verifies the file with `aapt2`. A truncated or non-APK file fails here,
    not at install time, where CI reports it as `INSTALL_PARSE_FAILED_NOT_APK`.
  - It points `.../<branch>/latest` at the new folder.
- The m2021 Library APK is `com.microstrategy.android.dossier`, labelled
  "Strategy Library". It needs minSdk 31 and targets SDK 37, and it ships
  arm64-v8a, armeabi-v7a, x86 and x86_64 code.
- `android-install` installs `--apk PATH`, or by default
  `.../<branch>/latest` (`--branch m2021`). It reads the package, version and
  ABIs with `aapt2`, then runs `adb install -r -g`, which upgrades in place and
  keeps app data. APKs from outside `output/mobile-builds` are first copied to
  `output/mobile-builds/android/manual/<versionName>/`. `--clean` uninstalls
  first. With more than one device connected, pass `--serial <id>` (see
  `adb devices`).
- `adb install -r` kills the running app. Relaunch it, or pass `--launch`.
- The emulator is arm64 only, so the APK must contain `arm64-v8a` (the ABIS
  line in the output).
- Other APK sources:
  - The Mac mini `smb://10.197.32.71/wang` (`LatestAPK/<branch>/`) is in team
    docs, but the documented `wang` login was rejected from a corp-joined Mac
    on 2026-11-07.
  - Jenkins cannot serve the APK, because job workspaces do not contain it.
  - `curl -s "https://devops-api.internal.microstrategy.com/api/version/official/latest?branch=m2021"`
    maps a branch to its release (m2021 = 26.12) and gives the latest official
    build number.
- `--proxy HOST:PORT` on `android-avd --start` routes the emulator through an
  HTTP proxy. Use it when the test host is reachable only through
  10.27.7.110:8080.

## Trust the server certificate and point the app at a Library

Test servers such as `tec-l-*.labs.microstrategy.com` chain to "MicroStrategy
Root Certificate Authority". A device must trust that root before the app can
reach the server. `ios-cert` and `android-cert` download it from
`https://iosota.microstrategy.com/ota/ota.crt` (override with
`QA_MOBILE_CA_CERT_URL` or `--cert PATH`), check that it is a CA certificate,
and print its subject and SHA-256 fingerprint
(`56:B9:5B:66:…:0B:6F:2E:0E`, valid until 2038).

```bash
bash skills/mobile-app/scripts/run.sh ios-cert                    # simctl keychain add-root-cert, no UI needed
bash skills/mobile-app/scripts/run.sh android-cert                # push to /sdcard/Download and open Settings
LIB=https://tec-l-1183620.labs.microstrategy.com/MicroStrategyLibrary
bash skills/mobile-app/scripts/run.sh ios-connect --url "$LIB"                         # default Library
bash skills/mobile-app/scripts/run.sh android-connect --url "$LIB/app/config/<appId>"  # one application
```

- iOS: `xcrun simctl keychain <udid> add-root-cert` trusts the root for the
  whole simulator at once.
- Android lets a CA certificate be installed only through Settings, so
  `android-cert` stops at the Settings screen. On Android 16 (BCIN_Phone):
  More security & privacy → Encryption & credentials → Install a certificate →
  CA certificate → INSTALL ANYWAY → Downloads → `ota.crt`. To check it worked,
  open Trusted credentials → User and look for "MicroStrategy Root Certificate
  Authority". No screen lock is needed. The Library APK trusts user CAs: its
  `network_security_config` base config lists both `system` and `user`.
- The server link is `dossier://?url=<percent-encoded URL>`, a scheme both
  apps register. A plain Library URL opens that server's login. A
  `…/app/config/<32-hex applicationId>` URL switches the app to that
  application, and it stays in the application until the next link.
  - iOS shows the application name in the header.
  - Android always shows "Library".
  - A fixture with Library as home opens on that application's Library home.
- iOS asks `Open in "Strategy Library"?` when the link arrives while the app
  is in the background. The prompt is system UI, so `idb ui describe-all` does
  not list it; tap Open by coordinates. When the app is already in front, the
  link applies without asking.
- First connection to a server: the login page shows the server host and an
  auth-mode dropdown (Standard, LDAP). On iOS the dropdown opens by itself the
  first time; choose Standard. After an iOS login, a system "Save Password?"
  sheet appears; tap Not Now.
- Verified 2026-11-12 against tec-l-1183620 (26.12):
  - iOS m2021 11.6.1200.75370 on iPhone 18 Pro (iOS 27.2).
  - Android m2021 11.6.1200.00031 on BCIN_Phone (Android 16).
  - On both, the certificate, the link and a Standard login worked, and the
    `…/app/config/<appId>` link switched applications.

## Driving the apps

An agent can run a whole mobile case from the shell. Read screens as text first
and take screenshots for evidence.

**Android** (`adb`, no extra install):

- `adb shell uiautomator dump /sdcard/ui.xml`, then `adb exec-out cat
  /sdcard/ui.xml`. This lists native views with their text, content-desc,
  resource-id and bounds. Tap the centre of a view with `adb shell input tap X Y`
  (device pixels).
- Long-press is `adb shell input swipe X Y X Y 1200`. Screenshots are
  `adb exec-out screencap -p > shot.png`.
- `adb shell input text '<value>'` types into the focused field. Replace spaces
  with `%s` and quote the value for the device shell. Read secrets from `.env`
  into the command and never echo them.
- Dashboards render in a WebView, so the Library home, login and settings
  appear in `uiautomator`, but grid cells, bars and menus inside a dashboard
  usually do not. Find them in a screenshot and tap by coordinates
  (screenshot pixels × the scale factor = device pixels).
- Open a dashboard by tapping its cover image. Tapping the title text only
  selects the card.

**iOS Simulator** (`idb`):

```bash
brew tap facebook/fb
brew trust --formula facebook/fb/idb-companion   # Homebrew refuses untrusted taps
brew install idb-companion
uv tool install fb-idb                           # the `idb` client
idb ui describe-all --udid <UDID>                # app accessibility tree as JSON: AXLabel, type, frame (points)
idb ui tap --udid <UDID> X Y                     # points, not pixels; --duration 1.2 for a long-press
idb ui text --udid <UDID> "<value>"              # types into the focused field
xcrun simctl io <UDID> screenshot shot.png
```

- `describe-all` covers the app only, not system alerts or sheets, but it does
  include dashboard text in the iOS app. Search the Library with the Search
  button and `idb ui text`, then tap the result.
- To convert screenshot pixels to points, divide by the device scale (3 on
  iPhone 18 Pro).

## Gotchas

- avdmanager finds the SDK from its own install location, so the copy from the
  Homebrew cask reports "Valid system image paths are: null". `android-setup`
  installs `cmdline-tools;latest` inside the SDK, and the scripts prefer that
  copy.
- The scripts never accept licenses, sign in, or change server data.
- The iOS Simulator uses the Mac's network settings and has no proxy of its
  own. When the test host is reachable only through a proxy, the Mac's system
  proxy must be set, and only the operator can do that. The Android emulator
  takes `--proxy` instead.
