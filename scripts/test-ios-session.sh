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
# The disposable simulator app needs its own Keychain namespace. No device
# signing identity, shared access group or release entitlements are involved.
cat > "$tmp/probe.plist" <<EOF
<plist version="1.0"><dict>
<key>application-identifier</key><string>LOCALTEST0.$id</string>
<key>keychain-access-groups</key><array><string>LOCALTEST0.$id</string></array>
</dict></plist>
EOF
# Simulator reads entitlements from the executable's __TEXT section.
xcrun --sdk iphonesimulator swiftc -target arm64-apple-ios17.0-simulator -sdk "$(xcrun --sdk iphonesimulator --show-sdk-path)" \
  -Xlinker -sectcreate -Xlinker __TEXT -Xlinker __entitlements -Xlinker "$tmp/probe.plist" \
  ios/App/App/PortalSession.swift ios/App/App/PortalLoginStyle.swift test-fixtures/session/SessionProbe.swift -o "$app/SessionProbe"
codesign --force --sign - "$app"
xcrun simctl bootstatus "$device" -b
xcrun simctl install "$device" "$app"
data=$(xcrun simctl get_app_container "$device" "$id" data)
failed=0
for phase in style login rotate expire empty login rotate logout empty; do
  file="$data/Documents/$phase"
  rm -f "$file"
  # SpringBoard can still be starting just after bootstatus succeeds.
  for attempt in 1 2 3; do
    if SIMCTL_CHILD_PORTAL_TEST_PHASE="$phase" xcrun simctl launch "$device" "$id"; then break; fi
    if [[ "$attempt" == 3 ]]; then exit 1; fi
    sleep 5
  done
  for i in {1..45}; do test ! -f "$file" || break; sleep 1; done
  echo "$phase $(cat "$file")"
  if ! test "$(cat "$file")" = ok; then failed=1; fi
  xcrun simctl terminate "$device" "$id"
done
cp "$data/Documents/fixture-0.png" "$data/Documents/fixture-1.png" "$RUNNER_TEMP/"
exit "$failed"
