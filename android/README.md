# Douchage Zebra MC330L Android APK

This Android wrapper opens the dedicated PDA page:

`http://192.168.1.122:3001/controle-douchage/pda`

The application is a fullscreen WebView:

- No main desktop sidebar
- Douchage and Historique tabs only
- MC330L hardware scanner input
- HTTP cleartext allowed only for `192.168.1.122`
- Screen stays on while the application is open

## Build

The project uses Android Gradle Plugin 8.2.2 and Java 17.

```bash
docker run --rm \
  -e ANDROID_HOME=/opt/android-sdk \
  -v "$PWD/android:/project" \
  thyrlian/android-sdk:latest \
  sh -c "gradle -p /project assembleDebug"
```

Output:

`android/app/build/outputs/apk/debug/app-debug.apk`

Before production use, configure a release keystore and the exact server address
in `MainActivity.java`.
