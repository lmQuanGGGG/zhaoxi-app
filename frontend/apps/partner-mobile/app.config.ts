import type { ExpoConfig } from "expo/config";

// iOS permission prompts in the app's languages (the plugin strings below stay as the base text
// for any other system language). Keys are iOS language codes.
const usage = (photos: string, camera: string) => ({ NSPhotoLibraryUsageDescription: photos, NSCameraUsageDescription: camera });
const permissionLocales = {
  vi: usage("ZhaoXi Partner cần truy cập ảnh để bạn gửi ảnh trong tin nhắn đơn hàng.", "ZhaoXi Partner cần dùng camera để bạn chụp và gửi ảnh trong tin nhắn đơn hàng."),
  en: usage("ZhaoXi Partner needs access to your photos so you can send pictures in order messages.", "ZhaoXi Partner needs the camera so you can take and send pictures in order messages."),
  "zh-Hans": usage("赵喜商家版需要访问您的照片，以便您在订单消息中发送图片。", "赵喜商家版需要使用相机，以便您在订单消息中拍照并发送。"),
  "zh-Hant": usage("趙喜商家版需要存取您的照片，以便您在訂單訊息中傳送圖片。", "趙喜商家版需要使用相機，以便您在訂單訊息中拍照並傳送。"),
  ko: usage("주문 메시지에서 사진을 보내려면 ZhaoXi Partner가 사진에 접근할 수 있어야 합니다.", "주문 메시지에서 사진을 찍어 보내려면 ZhaoXi Partner가 카메라를 사용할 수 있어야 합니다."),
};

const config: ExpoConfig = {
  name: "ZhaoXi Partner",
  slug: "zhaoxi-partner",
  version: "1.0.1",
  orientation: "portrait",
  icon: "./assets/icon.png",
  userInterfaceStyle: "light",
  scheme: "zhaoxi-partner",
  locales: permissionLocales,
  ios: {
    supportsTablet: true,
    bundleIdentifier: "vn.zhaoxi.partner",
    // Written into the Xcode project on prebuild; the Android versionCode is counted remotely by EAS.
    buildNumber: "2",
    infoPlist: {
      UIBackgroundModes: ["remote-notification"],
      ITSAppUsesNonExemptEncryption: false,
      CFBundleAllowMixedLocalizations: true,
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
    apiUrl: process.env.EXPO_PUBLIC_API_URL || "https://zhaoxi-app-puce.vercel.app",
    eas: { projectId: process.env.EXPO_PUBLIC_EAS_PROJECT_ID || "ae9f8d76-c519-4c20-afc3-4c7e6b1c0ea2" },
  },
};

export default config;
