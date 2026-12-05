import type { ExpoConfig } from "expo/config";

// iOS permission prompts in the five interface languages (the strings in `ios.infoPlist` and the
// plugins below stay as the base text for any other system language). Keys are iOS language codes.
const usage = (location: string, photos: string, camera: string) => ({
  NSLocationWhenInUseUsageDescription: location,
  NSPhotoLibraryUsageDescription: photos,
  NSCameraUsageDescription: camera,
});
const permissionLocales = {
  vi: usage("ZhaoXi dùng vị trí để tìm nhà hàng, dịch vụ gần bạn và tính phí giao hàng.", "ZhaoXi cần truy cập ảnh để bạn gửi ảnh trong tin nhắn đơn hàng.", "ZhaoXi cần dùng camera để bạn chụp và gửi ảnh trong tin nhắn đơn hàng."),
  en: usage("ZhaoXi uses your location to find restaurants and services near you and to calculate delivery fees.", "ZhaoXi needs access to your photos so you can send pictures in order messages.", "ZhaoXi needs the camera so you can take and send pictures in order messages."),
  "zh-Hans": usage("赵喜使用您的位置查找附近的餐厅和服务，并计算配送费。", "赵喜需要访问您的照片，以便您在订单消息中发送图片。", "赵喜需要使用相机，以便您在订单消息中拍照并发送。"),
  "zh-Hant": usage("趙喜使用您的位置尋找附近的餐廳和服務，並計算外送費。", "趙喜需要存取您的照片，以便您在訂單訊息中傳送圖片。", "趙喜需要使用相機，以便您在訂單訊息中拍照並傳送。"),
  ko: usage("ZhaoXi는 주변 식당과 서비스를 찾고 배달비를 계산하기 위해 위치를 사용합니다.", "주문 메시지에서 사진을 보내려면 ZhaoXi가 사진에 접근할 수 있어야 합니다.", "주문 메시지에서 사진을 찍어 보내려면 ZhaoXi가 카메라를 사용할 수 있어야 합니다."),
};

const config: ExpoConfig = {
  name: "ZhaoXi",
  slug: "zhaoxi",
  version: "1.0.1",
  orientation: "portrait",
  icon: "./assets/icon.png",
  userInterfaceStyle: "light",
  scheme: "zhaoxi",
  locales: permissionLocales,
  backgroundColor: "#F7FAF9",
  ios: {
    supportsTablet: true,
    bundleIdentifier: "vn.zhaoxi.app",
    // Written into the Xcode project on prebuild; the Android versionCode is counted remotely by EAS.
    buildNumber: "8",
    infoPlist: {
      UIBackgroundModes: ["remote-notification"],
      ITSAppUsesNonExemptEncryption: false,
      CFBundleAllowMixedLocalizations: true,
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
    ["expo-image-picker", { photosPermission: "ZhaoXi cần truy cập ảnh để bạn gửi ảnh trong tin nhắn đơn hàng.", cameraPermission: "ZhaoXi cần dùng camera để bạn chụp và gửi ảnh trong tin nhắn đơn hàng.", microphonePermission: false }],
    "./plugins/with-ios-scene-lifecycle",
  ],
  experiments: { typedRoutes: false },
  extra: {
    apiUrl: process.env.EXPO_PUBLIC_API_URL || "https://zhaoxi-app-puce.vercel.app",
    eas: { projectId: process.env.EXPO_PUBLIC_EAS_PROJECT_ID || "dbbe73f4-8b81-4266-b23d-3c0710a7d0df" },
  },
};

export default config;
