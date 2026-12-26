#!/bin/bash
# Run from the repository root on macOS with an unsigned Release-iphoneos product.
set -euo pipefail
version=$(node -p "require('./package.json').version")
build=$(sed -nE 's/.*CURRENT_PROJECT_VERSION = ([0-9]+);/\1/p' ios/App/App.xcodeproj/project.pbxproj | sort -u)
test "$build" -ge 136
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp/Payload" dist
ipa="$PWD/dist/ULSU-Portal-iOS-$version-unsigned.ipa"
app="$tmp/Payload/App.app"
ditto --norsrc "$1" "$app"

# Prebuilt frameworks may retain vendor signatures in an otherwise unsigned build.
while IFS= read -r -d '' binary; do
  [[ $(file -b "$binary") == *Mach-O* ]] || continue
  headers=$(otool -l "$binary")
  if [[ "$headers" == *LC_CODE_SIGNATURE* ]]; then
    codesign --remove-signature "$binary"
  fi
done < <(find "$app" -type f -perm -100 -print0)

(cd "$tmp" && zip -q -X -r candidate.zip Payload)
unzip -q "$tmp/candidate.zip" -d "$tmp/check"
app="$tmp/check/Payload/App.app"
plist() { plutil -extract "$1" raw -o - "$app/Info.plist"; }
test "$(plist CFBundleIdentifier)" = ru.ulportal.app
test "$(plist CFBundleShortVersionString)" = "${version%%-*}"
test "$(plist CFBundleVersion)" = "$build"
test "$(plist UlPortalReleaseVersion)" = "$version"
test "$(plist CFBundlePackageType)" = APPL
test "$(plist DTPlatformName)" = iphoneos
test "$(plist CFBundleSupportedPlatforms.0)" = iPhoneOS
test "$(node -p 'require(process.argv[1]).appId' "$app/capacitor.config.json")" = ru.ulportal.app
test -s "$app/Assets.car"
test -z "$(find "$app" -type l -print)"
if find "$app" | grep -Ei '(_CodeSignature|\.(mobileprovision|provisionprofile|entitlements|p12|pfx|key|jks|pem|xcarchive|dSYM))(/|$)'; then
  echo "Unexpected signing material or debug files"; exit 1
fi
while IFS= read -r -d '' src; do
  cmp "$src" "$app/public/${src#www/}"
done < <(find www -type f -print0)

main="$app/$(plist CFBundleExecutable)"
test -x "$main"
[[ $(file -b "$main") == *Mach-O* ]]
while IFS= read -r -d '' binary; do
  [[ $(file -b "$binary") == *Mach-O* ]] || continue
  test "$(lipo -archs "$binary")" = arm64
  xcrun vtool -show-build "$binary" | grep -Ei 'platform[[:space:]]+IOS[[:space:]]*$'
  headers=$(otool -l "$binary")
  if [[ "$headers" =~ LC_CODE_SIGNATURE|__entitlements|__ents_der ]]; then
    echo "Unexpected signature or entitlements on $binary"; exit 1
  fi
  echo "$binary arm64 iOS, unsigned"
done < <(find "$app" -type f -perm -100 -print0)
echo "$(plist CFBundleIdentifier) $version build $build, iOS $(plist MinimumOSVersion)+"
mv "$tmp/candidate.zip" "$ipa"
shasum -a 256 "$ipa"
