const androidPackage =
  process.env.EXPO_ANDROID_PACKAGE || "com.boaz.captainhook";
const iosBundleIdentifier =
  process.env.EXPO_IOS_BUNDLE_IDENTIFIER || "com.captainhook.mobile";

module.exports = {
  expo: {
    name: "CaptainHook",
    slug: "captainhook-mobile",
    version: "0.1.0",
    icon: "./assets/favicon.png",
    orientation: "portrait",
    userInterfaceStyle: "light",
    splash: {
      resizeMode: "contain",
      backgroundColor: "#0f172a",
    },
    assetBundlePatterns: ["**/*"],
    android: {
      package: androidPackage,
      adaptiveIcon: {
        foregroundImage: "./assets/favicon.png",
        backgroundColor: "#ffffff",
      },
    },
    ios: {
      supportsTablet: true,
      bundleIdentifier: iosBundleIdentifier,
    },
    web: {
      bundler: "metro",
    },
    extra: {
      eas: {
        projectId: "c54913ef-f16d-4a23-9b30-34bb86857d23",
      },
    },
    plugins: [
      "expo-notifications",
    ],
  },
};
