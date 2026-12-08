#!/usr/bin/env bash
# Native packaging gate; no developer credentials or paid signing required.
set -euo pipefail
cd "$(dirname "$0")/.."
root="$PWD"
out="$root/build/native-ios"
mkdir -p "$out"
xcodebuild -version | tee "$out/xcode-version.txt"
tool=safari-web-extension-packager
if ! xcrun --find "$tool" >/dev/null 2>&1; then tool=safari-web-extension-converter; fi
xcrun --find "$tool"
xcrun "$tool" "$root/native" --ios-only --swift --app-name "BridgeTabs" --bundle-identifier com.shivammahajan.iphonebrowseruse.tabs --project-location "$out/project" --copy-resources --no-open --no-prompt 2>&1 | tee "$out/packager.log"
project="$(find "$out/project" -name '*.xcodeproj' -type d -print -quit)"
test -n "$project"
xcodebuild -list -json -project "$project" > "$out/schemes.json"
scheme="$(python3 - "$out/schemes.json" <<'PY'
import json,sys
s=json.load(open(sys.argv[1]))['project']['schemes']
matches=[x for x in s if x=='BridgeTabs' or x=='BridgeTabs (iOS)']
if len(matches)!=1: raise SystemExit('Cannot identify the iOS containing-app scheme: '+repr(s))
print(matches[0])
PY
)"
xcodebuild -project "$project" -scheme "$scheme" -configuration Debug -destination 'generic/platform=iOS Simulator' -derivedDataPath "$out/derived" CODE_SIGNING_ALLOWED=NO build 2>&1 | tee "$out/build.log"
app="$(find "$out/derived/Build/Products/Debug-iphonesimulator" -maxdepth 1 -name '*.app' -type d -print -quit)"
test -n "$app"
python3 - "$app" "$root/native" <<'PY'
import pathlib,sys,plistlib,hashlib
app,source=map(pathlib.Path,sys.argv[1:])
info=plistlib.loads((app/'Info.plist').read_bytes())
assert info['CFBundleIdentifier']=='com.shivammahajan.iphonebrowseruse.tabs', info['CFBundleIdentifier']
extensions=list((app/'PlugIns').glob('*.appex'))
assert len(extensions)==1,extensions
ext=extensions[0]
ei=plistlib.loads((ext/'Info.plist').read_bytes())
assert ei['NSExtension']['NSExtensionPointIdentifier']=='com.apple.Safari.web-extension'
for p in sorted(source.iterdir()):
    if not p.is_file(): continue
    matches=list(ext.rglob(p.name))
    assert len(matches)==1,(p.name,matches)
    assert hashlib.sha256(matches[0].read_bytes()).digest()==hashlib.sha256(p.read_bytes()).digest(),p.name
    print('PASS embedded resource',p.name)
print('PASS iOS app and embedded Safari extension bundle')
PY
xcrun simctl list devices available -j > "$out/devices.json"
udid="$(python3 - "$out/devices.json" <<'PY'
import json,sys,re
data=json.load(open(sys.argv[1]))['devices']
runtimes=sorted((k for k in data if '.iOS-' in k),key=lambda k:tuple(map(int,re.findall(r'\d+',k.split('.iOS-')[-1]))),reverse=True)
for k in runtimes:
    phones=[d for d in data[k] if d.get('isAvailable') and d['name'].startswith('iPhone')]
    if phones:
        print(phones[0]['udid']);break
else: raise SystemExit('No installed iPhone simulator')
PY
)"
trap 'xcrun simctl shutdown "$udid" || true' EXIT
xcrun simctl boot "$udid" || test "$(xcrun simctl list devices | grep "$udid" | grep -c Booted)" -gt 0
xcrun simctl bootstatus "$udid" -b
xcrun simctl install "$udid" "$app"
xcrun simctl launch "$udid" com.shivammahajan.iphonebrowseruse.tabs | tee "$out/launch.txt"
sleep 3
xcrun simctl spawn "$udid" launchctl list | grep -F com.shivammahajan.iphonebrowseruse.tabs > "$out/process.txt"
xcrun simctl io "$udid" screenshot "$out/containing-app.png"
# Evidence is the containing app, NOT proof the extension is enabled or tab APIs work.
ditto -c -k --keepParent "$app" "$out/simulator-app.zip"
echo 'PASS containing app installed and launched in iPhone simulator'
