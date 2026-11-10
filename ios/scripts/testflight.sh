#!/usr/bin/env bash
# Archive the app and upload it to TestFlight from this Mac.
#
# Needs: Xcode (release, not beta) signed in to the Apple developer account
# (Xcode > Settings > Accounts) and xcodegen (`brew install xcodegen`).
# TestFlight builds expire 90 days after upload; re-run this to renew.
#
#   ios/scripts/testflight.sh            # archive + upload
#   ios/scripts/testflight.sh --no-upload  # archive + export an .ipa only
set -euo pipefail

ios_dir="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ios_dir"

export DEVELOPER_DIR="${DEVELOPER_DIR:-/Applications/Xcode.app/Contents/Developer}"
build_number="${BUILD_NUMBER:-$(date +%Y%m%d%H%M)}"   # always higher than the last upload
archive="build/FamilyHub.xcarchive"
options="exportOptions.plist"

if [ "${1:-}" = "--no-upload" ]; then
  options="build/exportOptions.local.plist"
  mkdir -p build
  sed 's#<string>upload</string>#<string>export</string>#' exportOptions.plist > "$options"
fi

echo "== xcodegen =="
xcodegen generate

echo "== archive (build $build_number) =="
xcodebuild archive \
  -project FamilyHub.xcodeproj -scheme FamilyHub -configuration Release \
  -destination 'generic/platform=iOS' \
  -archivePath "$archive" \
  CURRENT_PROJECT_VERSION="$build_number" \
  -allowProvisioningUpdates

echo "== export ($options) =="
xcodebuild -exportArchive \
  -archivePath "$archive" \
  -exportOptionsPlist "$options" \
  -exportPath build/export \
  -allowProvisioningUpdates

echo "Done: build $build_number. Check App Store Connect > TestFlight (processing takes a few minutes)."
