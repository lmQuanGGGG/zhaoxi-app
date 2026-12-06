import type { ExpoConfig } from "expo/config";

// Google OAuth client IDs are public identifiers (no secret): the native SDK asks Google for an ID
// token whose audience is the web client, and the backend accepts web, iOS and Android client IDs.
const googleWebClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID || "855379016351-gl1ur283ut5s90077fcorggn9p9u4sf2.apps.googleusercontent.com";
const googleIosClientId = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID || "855379016351-9b6uu4v0k9n4soaf6tvvb0kl7qa2b558.apps.googleusercontent.com";
// iOS needs the reversed iOS client ID registered as a URL scheme to receive the sign-in callback.
const googleIosUrlScheme = `com.googleusercontent.apps.${googleIosClientId.replace(/\.apps\.googleusercontent\.com$/, "")}`;

const config: ExpoConfig = {
  name: "ZhaoXi",
  slug: "zhaoxi",
  version: "1.0.1",
  orientation: "portrait",
  icon: "./assets/icon.png",
  userInterfaceStyle: "light",
  scheme: "zhaoxi",
  backgroundColor: "#F7FAF9",
  ios: {
    supportsTablet: true,
    bundleIdentifier: "vn.zhaoxi.app",
    // Written into the Xcode project on prebuild; the Android versionCode is counted remotely by EAS.
    buildNumber: "8",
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
    ["expo-image-picker", { photosPermission: "ZhaoXi cần truy cập ảnh để bạn gửi ảnh trong tin nhắn với cửa hàng và bộ phận hỗ trợ.", cameraPermission: "ZhaoXi cần dùng camera để bạn chụp và gửi ảnh trong tin nhắn với cửa hàng và bộ phận hỗ trợ.", microphonePermission: false }],
    // Saves payment QR codes into Photos (write-only on iOS; images only on Android).
    ["expo-media-library", { photosPermission: "ZhaoXi cần truy cập ảnh để bạn gửi ảnh trong tin nhắn với cửa hàng và bộ phận hỗ trợ.", savePhotosPermission: "ZhaoXi lưu mã QR thanh toán vào thư viện ảnh để bạn quét bằng app ngân hàng.", granularPermissions: ["photo"] }],
    ["@react-native-google-signin/google-signin", { iosUrlScheme: googleIosUrlScheme }],
    "./plugins/with-ios-scene-lifecycle",
  ],
  experiments: { typedRoutes: false },
  extra: {
    apiUrl: process.env.EXPO_PUBLIC_API_URL || "https://api.zhaoxi.trieuhymedia.net",
    webUrl: process.env.EXPO_PUBLIC_CUSTOMER_WEB_URL || "https://zhaoxi.trieuhymedia.net",
    googleWebClientId,
    googleIosClientId,
    eas: { projectId: process.env.EXPO_PUBLIC_EAS_PROJECT_ID || "dbbe73f4-8b81-4266-b23d-3c0710a7d0df" },
  },
};

export default config;
