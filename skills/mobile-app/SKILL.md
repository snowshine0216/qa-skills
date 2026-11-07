---
name: mobile-app
disable-model-invocation: true
description: Fetch, install, and upgrade the Strategy Library mobile app on the iOS Simulator and an Android emulator or USB device, and report installed versions.
version: 0.1.0
command: bash skills/mobile-app/scripts/run.sh
---

# Library mobile app: install and upgrade

Use this skill to put a known Library mobile build on a test device before a
mobile `qa-test-run`. It replaces hand-copying builds and running `simctl` and
`adb` commands one at a time. It never configures the app or signs in. Those
steps belong to the test plan.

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
bash skills/mobile-app/scripts/run.sh android-install --apk ~/Downloads/MicroStrategy-release.apk
bash skills/mobile-app/scripts/run.sh android-install --apk old.apk --clean   # start an upgrade test
```

- `android-install` reads the package, version and ABIs with `aapt2`, keeps a
  copy under `output/mobile-builds/android/<versionName>/`, and runs
  `adb install -r -g`, which upgrades in place and keeps app data. `--clean`
  uninstalls first. With more than one device connected, pass
  `--serial <id>` (see `adb devices`).
- The emulator is arm64 only, so the APK must contain `arm64-v8a` (the ABIS
  line in the output).
- Where Library APKs come from. There is no `android-fetch` yet, so pass the
  file with `--apk`. There are three places to look:
  - **Master host** (the team's documented source): the Mac mini share
    `smb://10.197.32.71/wang`, folder `LatestAPK/<branch>/`, which holds
    `MicroStrategy-release.apk` and `CurrentVersion.txt`. DevOps pushes the
    latest verified build there. Mount it in Finder (`open 'smb://wang@10.197.32.71/wang'`)
    and copy the APK. On 2026-11-07 the documented `wang` login was rejected
    from a corp-joined Mac, both plain and as `WORKGROUP;wang`.
  - **CI agents** (`android_ci` = ci-master.labs.microstrategy.com:8011):
    jobs EnvInject `/home/func/hub/auto/library/apk/official/latest/<branch>/CurrentVersion.txt`,
    then md5-check and copy the APK from that agent-local folder. The folder is
    filled outside Jenkins, and job workspaces (`/job/<job>/ws/`) do not contain
    the APK, so it cannot be downloaded through Jenkins.
  - **Branch to release**: `curl -s "https://devops-api.internal.microstrategy.com/api/version/official/latest?branch=m2021"`
    returns `release_folder` (m2021 = 26.12) and the latest official build number.
- `--proxy HOST:PORT` on `android-avd --start` routes the emulator through an
  HTTP proxy. Use it when the test host is reachable only through
  10.27.7.110:8080.

## Gotchas

- avdmanager finds the SDK from its own install location, so the copy from the
  Homebrew cask reports "Valid system image paths are: null". `android-setup`
  installs `cmdline-tools;latest` inside the SDK, and the scripts prefer that
  copy.
- The scripts never accept licenses, sign in, or change server data.
