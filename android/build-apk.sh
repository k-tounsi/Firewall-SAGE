#!/usr/bin/env bash
set -euo pipefail

export JAVA_HOME=/usr/lib/jvm/java-17-openjdk-amd64

cd /project/android
rm -rf app/build
gradle wrapper --gradle-version 8.7 --no-daemon
./gradlew clean assembleDebug --no-daemon
cp app/build/outputs/apk/debug/app-debug.apk /project/Douchage-Zebra-MC330L.apk

ls -lh /project/Douchage-Zebra-MC330L.apk
