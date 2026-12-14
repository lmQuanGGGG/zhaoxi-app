import type { ExpoConfig } from "expo/config";

// Google OAuth client ID là định danh công khai (không phải bí mật), cùng project Google Cloud zhaoxi-516310
// với app ZhaoXi. Web client: audience của ID token (backend đã chấp nhận). iOS: client "ZhaoXi Partner iOS"
// riêng cho bundle vn.zhaoxi.partner (team 79C936B7TQ). Android: client Android cho package vn.zhaoxi.partner
// + SHA-1 keystore EAS, tạo trên Google Cloud, không cần đặt vào app.
const googleWebClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID || "855379016351-gl1ur283ut5s90077fcorggn9p9u4sf2.apps.googleusercontent.com";
const googleIosClientId = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID || "855379016351-36b9h8hmr5436v9m9cjjpfncb07f0qne.apps.googleusercontent.com";
// iOS nhận kết quả đăng nhập qua URL scheme là client iOS viết ngược.
const googleIosUrlScheme = googleIosClientId ? `com.googleusercontent.apps.${googleIosClientId.replace(/\.apps\.googleusercontent\.com$/, "")}` : "";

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
    // Plugin chỉ thêm URL scheme cho iOS. Gọi không có tham số thì nó chuyển sang chế độ Firebase (đòi
    // google-services.json), nên chưa có client iOS thì bỏ hẳn plugin: Android vẫn chạy nhờ autolinking.
    ...(googleIosUrlScheme ? [["@react-native-google-signin/google-signin", { iosUrlScheme: googleIosUrlScheme }] as [string, object]] : []),
    "./plugins/with-ios-scene-lifecycle",
  ],
  extra: {
    apiUrl: process.env.EXPO_PUBLIC_API_URL || "https://api.zhaoxi.trieuhymedia.net",
    googleWebClientId,
    googleIosClientId,
    eas: { projectId: process.env.EXPO_PUBLIC_EAS_PROJECT_ID || "ae9f8d76-c519-4c20-afc3-4c7e6b1c0ea2" },
  },
};

export default config;
