#!/bin/bash
# GitHub macOS runner. Create a disposable simulator so no personal devices or profiles are touched.
set -euo pipefail
tmp=$(mktemp -d)
runtime=$(xcrun simctl list runtimes -j | python3 -c 'import json,sys; print([r["identifier"] for r in json.load(sys.stdin)["runtimes"] if r["isAvailable"] and ".iOS-" in r["identifier"]][-1])')
device=$(xcrun simctl create "Portal session test" com.apple.CoreSimulator.SimDeviceType.iPhone-16 "$runtime")
trap 'xcrun simctl delete "$device"; rm -rf "$tmp"' EXIT
xcrun simctl boot "$device"
app="$tmp/SessionProbe.app"
mkdir -p "$app/public"
cp ios/App/App/public/login.css "$app/public/"
id=local.ulportal.SessionProbe
cat > "$app/Info.plist" <<EOF
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>$id</string>
<key>CFBundleExecutable</key><string>SessionProbe</string>
<key>CFBundleName</key><string>SessionProbe</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleVersion</key><string>1</string>
<key>CFBundleShortVersionString</key><string>1.0</string>
<key>MinimumOSVersion</key><string>17.0</string>
<key>UILaunchScreen</key><dict/>
</dict></plist>
EOF
xcrun --sdk iphonesimulator swiftc -target arm64-apple-ios17.0-simulator -sdk "$(xcrun --sdk iphonesimulator --show-sdk-path)" \
  ios/App/App/PortalSession.swift ios/App/App/PortalLoginStyle.swift test-fixtures/session/SessionProbe.swift -o "$app/SessionProbe"
codesign --force --sign - "$app"
xcrun simctl bootstatus "$device" -b
xcrun simctl install "$device" "$app"
data=$(xcrun simctl get_app_container "$device" "$id" data)
failed=0
for phase in style login rotate logout empty; do
  SIMCTL_CHILD_PORTAL_TEST_PHASE="$phase" xcrun simctl launch "$device" "$id"
  file="$data/Documents/$phase"
  for i in {1..45}; do test ! -f "$file" || break; sleep 1; done
  echo "$phase $(cat "$file")"
  if ! test "$(cat "$file")" = ok; then failed=1; fi
  xcrun simctl terminate "$device" "$id"
done
cp "$data/Documents/fixture-0.png" "$data/Documents/fixture-1.png" "$RUNNER_TEMP/"
exit "$failed"
