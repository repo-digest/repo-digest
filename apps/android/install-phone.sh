#!/usr/bin/env sh
# Build the release app and install it on the user's phone, over wireless debugging. Waits up to an hour for the
# phone, so run it in the background. Usage: sh install-phone.sh   (from anywhere)

cd "$(dirname "$0")" || exit 1
ADB="${ADB:-$LOCALAPPDATA/Android/Sdk/platform-tools/adb.exe}"
APK=app/build/outputs/apk/release/app-release.apk
DATA="${DATA_REPO_CLONE:-../../../repo-digest-data}"
[ -n "$JAVA_HOME" ] || export JAVA_HOME="/c/Program Files/Eclipse Adoptium/jdk-21.0.13.10002-hotspot"

stop() {
  echo "STOPPED: $1"
  exit 1
}

# A new app can read files that only the data repo's new workflows write, so those go live first.
[ -d "$DATA/.git" ] || stop "no clone of the data repo at $DATA"
[ -z "$(git -C "$DATA" status --porcelain)" ] || stop "the data repo has changes that are not committed"
unpushed=$(git -C "$DATA" log --oneline '@{upstream}..') || stop "the data repo has no upstream branch"
[ -z "$unpushed" ] || stop "the data repo has commits that are not pushed"

sh ./gradlew --console=plain -q :app:assembleRelease || stop "the release build failed"

echo "waiting for the phone: turn on Wireless debugging"
tries=0
phone=
while [ -z "$phone" ]; do
  [ "$tries" -lt 720 ] || stop "no phone seen in an hour"
  [ "$tries" -eq 0 ] || sleep 5
  tries=$((tries + 1))
  # Only a phone with wireless debugging on has this entry. Other devices on the network show up as _adb._tcp.
  phone=$("$ADB" mdns services | tr -d '\r' | awk '/_adb-tls-connect/ { print $NF; exit }')
  # Discovery can miss a phone that is already connected. The check for the app below refuses any other device.
  [ -n "$phone" ] || phone=$("$ADB" devices | tr -d '\r' | awk '$2 == "device" && $1 ~ /^[0-9.]+:[0-9]+$/ { print $1; exit }')
  # And adb can miss a phone that is there.
  [ -n "$phone" ] || phone=$(uv run --no-project --with zeroconf python find-phone.py | tr -d '\r')
done
"$ADB" connect "$phone"
"$ADB" -s "$phone" wait-for-device
"$ADB" -s "$phone" shell pm path app.repodigest | grep -q package: || stop "$phone does not have the app, so it can be another device"
"$ADB" -s "$phone" install -r "$APK" || stop "the install failed"
"$ADB" -s "$phone" shell dumpsys package app.repodigest | grep lastUpdateTime
