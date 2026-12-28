#!/usr/bin/env bash
set -euo pipefail

# Called by GitHub Actions on macOS after npm ci and cap sync ios.
mode="${1:-unsigned}"
case "$mode" in unsigned|signed) ;; *) echo 'Usage: bash scripts/build-ios.sh [unsigned|signed]' >&2; exit 2 ;; esac
root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root"
mkdir -p ios/output
if [[ "$(uname -s)" != Darwin ]]; then echo 'An Xcode-equipped macOS runner is required.' >&2; exit 1; fi
command -v xcodebuild >/dev/null
command -v pod >/dev/null
bundle_id="${IOS_BUNDLE_ID:-com.lijin.renqing}"
if [[ ! "$bundle_id" =~ ^[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$ ]]; then echo 'Invalid IOS_BUNDLE_ID' >&2; exit 1; fi
version="$(node -p "require('./package.json').version")"
build_number="${IOS_BUILD_NUMBER:-8}"
settings=("PRODUCT_BUNDLE_IDENTIFIER=$bundle_id" "MARKETING_VERSION=$version" "CURRENT_PROJECT_VERSION=$build_number")
if [[ "$mode" == unsigned ]]; then
  xcodebuild -workspace ios/App/App.xcworkspace -scheme App -configuration Release \
    -sdk iphoneos -destination 'generic/platform=iOS' -derivedDataPath ios/output/DerivedData \
    "${settings[@]}" CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO build
  mkdir -p ios/output/unsigned/Payload
  ditto ios/output/DerivedData/Build/Products/Release-iphoneos/App.app ios/output/unsigned/Payload/App.app
  (cd ios/output/unsigned && zip -qry ../renqing-ledger-unsigned.ipa Payload)
  printf 'This IPA is UNSIGNED. Sign it before installing on an iPhone.\n' > ios/output/UNSIGNED-README.txt
else
  : "${APPLE_TEAM_ID:?Missing APPLE_TEAM_ID}"
  : "${IOS_PROFILE_NAME:?Missing IOS_PROFILE_NAME}"
  : "${IOS_PROFILE_UUID:?Missing IOS_PROFILE_UUID}"
  : "${IOS_PROFILE_PATH:?Missing IOS_PROFILE_PATH}"
  : "${IOS_SIGNING_IDENTITY:?Missing IOS_SIGNING_IDENTITY}"
  : "${IOS_KEYCHAIN_PATH:?Missing IOS_KEYCHAIN_PATH}"
  export_method="${IOS_EXPORT_METHOD:-release-testing}"
  case "$export_method" in app-store-connect|release-testing|debugging|enterprise) ;; *) echo 'Invalid export method' >&2; exit 1 ;; esac
  # Archive without signing first: passing a provisioning profile globally would
  # also apply it to CocoaPods framework targets, which cannot use app profiles.
  xcodebuild -workspace ios/App/App.xcworkspace -scheme App -configuration Release \
    -destination 'generic/platform=iOS' -archivePath ios/output/App.xcarchive \
    "${settings[@]}" CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO archive
  app=ios/output/App.xcarchive/Products/Applications/App.app
  cp "$IOS_PROFILE_PATH" "$app/embedded.mobileprovision"
  python3 scripts/ios-signing.py entitlements "$IOS_PROFILE_PATH" "$bundle_id" "$APPLE_TEAM_ID" ios/output/entitlements.plist
  if [[ -d "$app/Frameworks" ]]; then
    find "$app/Frameworks" -maxdepth 1 \( -name '*.framework' -o -name '*.dylib' \) -print0 |
      while IFS= read -r -d '' framework; do
        /usr/bin/codesign --force --sign "$IOS_SIGNING_IDENTITY" --keychain "$IOS_KEYCHAIN_PATH" --timestamp=none "$framework"
      done
  fi
  /usr/bin/codesign --force --sign "$IOS_SIGNING_IDENTITY" --keychain "$IOS_KEYCHAIN_PATH" \
    --entitlements ios/output/entitlements.plist --generate-entitlement-der --timestamp=none "$app"
  /usr/bin/codesign --verify --deep --strict "$app"
  python3 scripts/ios-signing.py export "$bundle_id" "$APPLE_TEAM_ID" "$IOS_PROFILE_UUID" "$export_method" ios/output/ExportOptions.plist
  xcodebuild -exportArchive -archivePath ios/output/App.xcarchive \
    -exportOptionsPlist ios/output/ExportOptions.plist -exportPath ios/output/signed
fi
