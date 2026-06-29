# Run-Walk Interval Timer

A React Native Android app for run-walk interval training. Build structured workout plans from timed interval steps, execute them hands-free with haptic (vibration) feedback at every transition, and track progress week over week.

## Screenshots

<p align="center">
  <img src="docs/screenshots/plan-list.png" width="30%" alt="Plan List" />
  &nbsp;&nbsp;
  <img src="docs/screenshots/plan-editor.png" width="30%" alt="Plan Editor" />
  &nbsp;&nbsp;
  <img src="docs/screenshots/session.png" width="30%" alt="Active Session" />
</p>

## Features

- **Custom workout plans** — name your plan, add interval steps (label, duration, repetitions), set how many times the whole cycle repeats
- **Couch to 5K preset** — built-in C25K Week 1 plan ready to copy and run
- **Hands-free sessions** — strong vibration at every Run→Walk transition so you never need to look at the screen
- **Countdown alert** — brief double-tap vibration a few seconds before each interval ends so you can mentally prepare
- **Pause / Resume** — timer picks up exactly where you left off
- **Session summary** — total elapsed time shown after every workout
- **Settings** — toggle vibration on/off, enable/disable countdown alert, adjust countdown threshold (1–10 s)
- **Offline-first** — all data stored locally, no account or internet required

## Installation

### Download APK

Grab the latest release APK from the [Releases](../../releases) page, transfer it to your Android device, and install it directly (enable "Install from unknown sources" in your device settings if prompted).

### Build from source

Requirements: Node 22+, JDK 17+, Android SDK

```bash
git clone <repo-url>
cd run
npm install

# Debug build (runs on connected device / emulator)
npx react-native run-android

# Release APK (see "Building a release APK" below)
cd android
./gradlew assembleRelease
```

The release APK will be at:
```
android/app/build/outputs/apk/release/app-release.apk
```

## Building a release APK

### 1. Generate a signing keystore (once only)

```bash
keytool -genkeypair -v \
  -keystore android/app/release.keystore \
  -alias run-key \
  -keyalg RSA \
  -keysize 2048 \
  -validity 10000
```

### 2. Configure signing in `android/gradle.properties`

Add these lines (replace with your actual values):

```
MYAPP_RELEASE_STORE_FILE=release.keystore
MYAPP_RELEASE_KEY_ALIAS=run-key
MYAPP_RELEASE_STORE_PASSWORD=your_store_password
MYAPP_RELEASE_KEY_PASSWORD=your_key_password
```

### 3. Reference the keystore in `android/app/build.gradle`

In the `android { ... }` block, add:

```groovy
signingConfigs {
    release {
        storeFile file(MYAPP_RELEASE_STORE_FILE)
        storePassword MYAPP_RELEASE_STORE_PASSWORD
        keyAlias MYAPP_RELEASE_KEY_ALIAS
        keyPassword MYAPP_RELEASE_KEY_PASSWORD
    }
}
buildTypes {
    release {
        signingConfig signingConfigs.release
        minifyEnabled true
        proguardFiles getDefaultProguardFile("proguard-android.txt"), "proguard-rules.pro"
    }
}
```

### 4. Build

```bash
cd android
./gradlew assembleRelease
```

Output: `android/app/build/outputs/apk/release/app-release.apk`

## Project structure

```
src/
  navigation/       # React Navigation stack
  screens/          # PlanList, PlanEditor, Session, SessionSummary, Settings
  components/       # IntervalStepRow, VibrationUnavailableAlert
  stores/           # Zustand stores (plans, session, settings)
  services/         # TimerEngine, VibrationService, StorageService, PresetService
  models/           # TypeScript interfaces
  constants/        # Validation limits, vibration durations
  utils/            # Validation helpers
docs/
  screenshots/      # App preview images
```

## Tech stack

| Concern | Library |
|---|---|
| Framework | React Native 0.86 (bare, Android only) |
| Navigation | React Navigation 7 native stack |
| State | Zustand 5 |
| Storage | AsyncStorage |
| Haptics | React Native `Vibration` API |
| Screen awake | `@sayem314/react-native-keep-awake` |

## License

MIT
