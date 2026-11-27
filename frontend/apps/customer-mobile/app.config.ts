import type { ExpoConfig } from "expo/config";

/** Google Maps SDK key for Android (Maps SDK for Android, restricted to vn.zhaoxi.app + the signing SHA-1). */
const androidMapsKey = (process.env.GOOGLE_MAPS_ANDROID_API_KEY || "").trim();

const config: ExpoConfig = {
  name: "ZhaoXi",
  slug: "zhaoxi",
  version: "1.0.0",
  orientation: "portrait",
  icon: "./assets/icon.png",
  userInterfaceStyle: "light",
  scheme: "zhaoxi",
  backgroundColor: "#F7FAF9",
  ios: {
    supportsTablet: true,
    bundleIdentifier: "vn.zhaoxi.app",
    infoPlist: {
      UIBackgroundModes: ["remote-notification"],
      ITSAppUsesNonExemptEncryption: false,
      // White status bar over the petrol launch screen; JS takes over once the app is running.
      UIStatusBarStyle: "UIStatusBarStyleLightContent",
      NSLocationWhenInUseUsageDescription: "ZhaoXi dùng vị trí để tìm nhà hàng, dịch vụ gần bạn và tính phí giao hàng.",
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
    package: "vn.zhaoxi.app",
    // react-native-maps draws Google Maps on Android, and the Maps SDK kills the app ("API key not found")
    // the moment a map mounts without a key. Builds without GOOGLE_MAPS_ANDROID_API_KEY show src/maps.ts'
    // map-less fallback instead (extra.androidMaps).
    ...(androidMapsKey ? { config: { googleMaps: { apiKey: androidMapsKey } } } : {}),
    adaptiveIcon: { foregroundImage: "./assets/adaptive-icon.png", backgroundColor: "#00323A" },
    permissions: ["POST_NOTIFICATIONS", "VIBRATE", "ACCESS_COARSE_LOCATION", "ACCESS_FINE_LOCATION"],
    blockedPermissions: [
      "android.permission.READ_EXTERNAL_STORAGE",
      "android.permission.WRITE_EXTERNAL_STORAGE",
      "android.permission.SYSTEM_ALERT_WINDOW",
      "android.permission.ACCESS_BACKGROUND_LOCATION",
    ],
  },
  plugins: [
    "expo-router",
    "expo-secure-store",
    // Plain petrol launch screen: src/splash/launch-splash.tsx draws the logo onto that same colour
    // (palette.background), so frame one matches it. The image is a transparent placeholder — without
    // one the plugin leaves the storyboard background white.
    ["expo-splash-screen", { image: "./assets/splash-blank.png", imageWidth: 64, backgroundColor: "#00323A" }],
    ["expo-notifications", { color: "#0FAF7A", defaultChannel: "orders" }],
    ["expo-location", { locationWhenInUsePermission: "ZhaoXi dùng vị trí để tìm nhà hàng, dịch vụ gần bạn và tính phí giao hàng." }],
    ["expo-image-picker", { photosPermission: "ZhaoXi cần truy cập ảnh để bạn gửi ảnh trong tin nhắn đơn hàng.", cameraPermission: "ZhaoXi cần dùng camera để bạn chụp và gửi ảnh trong tin nhắn đơn hàng.", microphonePermission: false }],
    "./plugins/with-ios-scene-lifecycle",
  ],
  experiments: { typedRoutes: false },
  extra: {
    apiUrl: process.env.EXPO_PUBLIC_API_URL || "https://zhaoxi-app-puce.vercel.app",
    androidMaps: Boolean(androidMapsKey),
    eas: { projectId: process.env.EXPO_PUBLIC_EAS_PROJECT_ID || "dbbe73f4-8b81-4266-b23d-3c0710a7d0df" },
  },
};

export default config;
