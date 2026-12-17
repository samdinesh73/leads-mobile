# Leads Call Tracker — React Native (Android) Companion App

Standalone React Native (Expo + custom Kotlin Android native module) mobile app for **Leads CRM** telecallers.

It connects directly to the `backend/` API (`POST /api/leads/:id/calls` and `POST /api/leads/sync-device-calls`) to:
- Display assigned leads and full imported CSV details (`extraData`).
- Tap **Call & Auto-Track** to dial from the phone, detect when the call ends, and automatically read the **real call duration, call type (`OUTGOING` / `INCOMING` / `MISSED`), and timestamp** from Android `CallLog.Calls`.
- Open the **Phone Call Log Sync** tab to scan recent calls on the Android phone, match phone numbers against assigned leads, and sync them in one tap to MySQL so the Admin web dashboard updates immediately.

---

## 1. Environment Variables (`mobile/.env`)

- **Android Emulator**:
  ```env
  EXPO_PUBLIC_API_URL=http://10.0.2.2:5000/api
  ```
- **Real Android Phone (same Wi-Fi as your PC)**:
  Find your PC's local IP (`ipconfig` on Windows, e.g., `192.168.1.10`) and set:
  ```env
  EXPO_PUBLIC_API_URL=http://192.168.1.10:5000/api
  ```
  *(You can also change the Server URL directly inside the mobile Login screen without rebuilding!)*

---

## 2. Install Dependencies

```bash
cd mobile
npm install
```

---

## 3. Build & Run on Android (Native Call Log Permission Required)

Because reading Android `CallLog.Calls` (`READ_CALL_LOG`) requires a native Android build (not Expo Go), build an APK using **either**:

### Option A: Cloud APK Build via EAS (No Android Studio needed on your PC)
```bash
npm install -g eas-cli
eas login
eas build -p android --profile preview
```
Download and install the generated `.apk` on your telecallers' Android phones.

### Option B: Local Build with Android Studio / JDK 17+
```bash
npx expo prebuild --platform android
npx expo run:android
```
Or generate a release APK locally:
```bash
cd android
./gradlew assembleRelease
```
