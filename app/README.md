# CaptainHook Mobile

This folder contains a minimal React Native skeleton using Expo and TypeScript.

## API base URL

Set the primary backend URL before starting Expo. If the primary host cannot be
reached, the app will retry the same request against the fallback host:

```bash
EXPO_PUBLIC_API_BASE_URL=http://your-primary-api-host:8000 \
EXPO_PUBLIC_API_FALLBACK_BASE_URL=http://your-fallback-api-host:8000 \
npm run start
```

## Android release builds

A local `Makefile` is included with the production API domains already set:

```bash
make android-release
```

That builds a release APK with:

```bash
EXPO_PUBLIC_API_BASE_URL=https://captainhook.tenehub.org
EXPO_PUBLIC_API_FALLBACK_BASE_URL=https://captainhook.mesh.tenehub.org
```

To build an Android App Bundle instead, run:

```bash
make android-bundle
```

Build outputs:

- APK: `android/app/build/outputs/apk/release/app-release.apk`
- AAB: `android/app/build/outputs/bundle/release/app-release.aab`

## Expo push setup

This app now uses `expo-notifications`, so push testing still requires a native
development build, not Expo Go.

Start with your app identifiers, EAS project id, and backend URL:

```bash
EXPO_PUBLIC_API_BASE_URL=http://your-api-host:8000 \
EXPO_PUBLIC_API_FALLBACK_BASE_URL=http://your-fallback-api-host:8000 \
EXPO_ANDROID_PACKAGE=com.yourname.captainhook \
EXPO_IOS_BUNDLE_IDENTIFIER=com.yourname.captainhook \
EXPO_EAS_PROJECT_ID=your-eas-project-id \
npm run android
```

If native Expo notification packages were not installed yet, run `npm install`
first and rebuild the development app.

## Get started

```bash
npm install
npm run start
```

## Available scripts

- `npm run start`
- `npm run android`
- `npm run ios`
- `npm run web`
- `npm run typecheck`
