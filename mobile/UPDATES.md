# Over-the-air updates (EAS Update)

A fix to the app's JavaScript, or new cosmetic art for the app, can reach
phones without a new App Store review. The binary keeps its native code;
only the JavaScript bundle and the assets it imports are replaced.

## Before it works: one new build

OTA only reaches builds that were made with `expo-updates` installed and
`updates.url` in app.json. Every TestFlight/App Store build before this
change has neither and will never receive an update. The next build made
the usual way (`eas build --local`, uploaded with `xcrun altool`, see
BUILDING.md) is the first that can.

Because `mobile/ios` is gitignored, `eas build --local` regenerates it
and writes the update settings into `Expo.plist` (`EXUpdatesURL`,
`EXUpdatesRuntimeVersion`, `EXUpdatesEnabled`). A leftover `mobile/ios`
from an old `expo run:ios` still says `EXUpdatesEnabled = false`; run
`npx expo prebuild --clean -p ios` before using it for anything real.

## How it behaves on a phone

`src/ota.ts`, started from App.tsx, asks for an update on launch and
each time the app comes back to the front (at most every 30 minutes). A
newer bundle is downloaded in the background and used on the **next cold
start**. The app never reloads itself while someone is using it. There
is no UI. Nothing happens in development or in Expo Go.

So after a publish, a player sees the fix the second time they fully
open the app (first open downloads it, next open runs it).

## Publishing

Each publish is the founder's decision, the same as a TestFlight build.
From `mobile/`:

```
npx eas-cli@latest update --channel production --environment production --message "Fix: ..."
```

`--environment production` is what carries the crash-report key
(`EXPO_PUBLIC_SENTRY_DSN`, BUILDING.md) into the update. Left off, the
phones that take the update stop sending crash reports.

Use `--channel preview --environment preview` to send it only to preview
(internal) builds.
A bad update can be undone with
`npx eas-cli@latest update:rollback` or by publishing the previous
commit again.

## What can and cannot go over the air

Can (it is all JavaScript or a bundled asset):

- Bug fixes and new screens built from code the binary already has.
- Copy, layout, styles.
- Cosmetic art for the app: `src/cosmetic-art-data.ts` (the Skia art
  extracted from the web stylesheet) and `src/shipped-art-svgs.ts` (the
  bundled SVG drawings), plus any image the JS `require`s.

Cannot (needs a new build and a new App Store review):

- A new native module or a native library upgrade (anything that adds or
  changes code under `ios/`, including a new `expo-*` package with native
  code, or an Expo SDK upgrade).
- Permissions and usage strings, entitlements, Info.plist, icons, splash,
  bundle id, or any other native field in app.json.

## Runtime version: why `appVersion`

`runtimeVersion` is `{ "policy": "appVersion" }`, so a build's runtime
version is its app.json `version` (today `1.0.1`). An update is only
delivered to builds with the same runtime version. The rule that keeps
this safe:

**Whenever a change touches native code, bump `version` in app.json
before building.** The new binary then has a new runtime version, and
updates published for it can never land on the old binary (whose native
code they might call and crash), and vice versa.

Forgetting the bump is the one way to break this: an update that needs
a new native module would be offered to an old binary that lacks it.

## Apple's rules

App Review Guideline 2.5.2 and the Apple Developer Program License
Agreement section 3.3.1 permit downloading interpreted code (our
JavaScript) as long as it does not change the app's primary purpose,
does not create a store or storefront for other code, and does not get
around signing or sandboxing. Fixes and new cosmetic art for the
existing shop are inside that line. A feature big enough to change what
the app is should go through review as a new build.
