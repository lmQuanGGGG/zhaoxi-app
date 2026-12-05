import type { ExpoConfig } from "expo/config";

const config: ExpoConfig = {
  name: "ZhaoXi Partner",
  slug: "zhaoxi-partner",
  version: "1.0.1",
  orientation: "portrait",
  icon: "./assets/icon.png",
  userInterfaceStyle: "light",
  scheme: "zhaoxi-partner",
  ios: {
    supportsTablet: true,
    bundleIdentifier: "vn.zhaoxi.partner",
    // Written into the Xcode project on prebuild; the Android versionCode is counted remotely by EAS.
    buildNumber: "2",
    infoPlist: {
      UIBackgroundModes: ["remote-notification"],
      ITSAppUsesNonExemptEncryption: false,
      UIApplicationSceneManifest: {
        UIApplicationSupportsMultipleScenes: false,
        UISceneConfigurations: {
          UIWindowSceneSessionRoleApplication: [
            {
              UISceneConfigurationName: "Default Configuration",
              UISceneDelegateClassName: "EXExpoAppSceneDelegate",
            },
          ],
        },
      },
    },
  },
  android: {
    package: "vn.zhaoxi.partner",
    adaptiveIcon: { foregroundImage: "./assets/adaptive-icon.png", backgroundColor: "#063c2b" },
    permissions: ["POST_NOTIFICATIONS", "VIBRATE", "WAKE_LOCK", "RECEIVE_BOOT_COMPLETED"],
    blockedPermissions: [
      "android.permission.READ_EXTERNAL_STORAGE",
      "android.permission.WRITE_EXTERNAL_STORAGE",
      "android.permission.SYSTEM_ALERT_WINDOW",
    ],
  },
  plugins: [
    "expo-secure-store",
    ["expo-notifications", { sounds: ["./assets/order_alert.wav"], color: "#0b8f55", defaultChannel: "new-orders" }],
    ["expo-image-picker", { photosPermission: "ZhaoXi Partner cần truy cập ảnh để bạn gửi ảnh trong tin nhắn đơn hàng.", cameraPermission: "ZhaoXi Partner cần dùng camera để bạn chụp và gửi ảnh trong tin nhắn đơn hàng.", microphonePermission: false }],
    "./plugins/with-ios-scene-lifecycle",
  ],
  extra: {
    apiUrl: process.env.EXPO_PUBLIC_API_URL || "https://api.zhaoxi.trieuhymedia.net",
    eas: { projectId: process.env.EXPO_PUBLIC_EAS_PROJECT_ID || "ae9f8d76-c519-4c20-afc3-4c7e6b1c0ea2" },
  },
};

export default config;
