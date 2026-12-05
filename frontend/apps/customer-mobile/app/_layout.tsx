import AsyncStorage from "@react-native-async-storage/async-storage";
import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
import { router, Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useState } from "react";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { ensureSession, loadAuth, useAuth, isGuest } from "../src/api/client";
import { hydrateCart } from "../src/cart";
import { deviceLocale, I18nProvider, loadStoredLocale, type ZhaoXiLocale } from "../src/i18n";
import { hydrateLocation } from "../src/location";
import { useUnread } from "../src/hooks";
import { useMiniAppPushGuard } from "../src/miniapps/push";
import { configureNotificationChannels, registerForPush, useAppIconBadge, useNotificationRouting } from "../src/notifications";
import { CACHE_BUSTER, persister, queryClient } from "../src/query";
import { ONBOARDING_KEY } from "../src/constants";
import { LaunchSplash } from "../src/splash/launch-splash";
import { colors } from "../src/theme";
import { Dock } from "../src/ui/chrome";
import { ToastHost } from "../src/ui/toast";

// The native splash stays up until <LaunchSplash> has painted its first frame
// (the same bare petrol as the native launch screen) and hides it itself.
void SplashScreen.preventAutoHideAsync().catch(() => undefined);
SplashScreen.setOptions({ duration: 200, fade: true });

export default function RootLayout() {
  const [boot, setBoot] = useState<{ locale: ZhaoXiLocale; onboarded: boolean } | null>(null);
  // The app boots underneath the launch animation; "ready" only tells it when it may lift.
  const [appReady, setAppReady] = useState(false);
  const [splashDone, setSplashDone] = useState(false);
  const markReady = useCallback(() => setAppReady(true), []);
  const finishSplash = useCallback(() => setSplashDone(true), []);

  useEffect(() => {
    // Everything local first: the UI renders from cache immediately, network follows.
    void Promise.all([loadStoredLocale(), loadAuth(), hydrateCart(), hydrateLocation(), AsyncStorage.getItem(ONBOARDING_KEY)])
      .then(([storedLocale, , , , onboarded]) => {
        const locale = storedLocale || deviceLocale();
        setBoot({ locale, onboarded: onboarded === "1" });
        void ensureSession(locale);
        void configureNotificationChannels();
      })
      .catch(() => setBoot({ locale: deviceLocale(), onboarded: true }));
  }, []);

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.bg }}>
      {boot ? (
        <SafeAreaProvider>
          <PersistQueryClientProvider
            client={queryClient}
            persistOptions={{ persister, buster: CACHE_BUSTER, maxAge: 1000 * 60 * 60 * 24 * 3 }}
            onSuccess={markReady}
          >
            <I18nProvider initialLocale={boot.locale}>
              <AppNavigator onboarded={boot.onboarded} locale={boot.locale} onReady={markReady} splashActive={!splashDone} />
            </I18nProvider>
          </PersistQueryClientProvider>
        </SafeAreaProvider>
      ) : null}
      {splashDone ? null : <LaunchSplash ready={appReady} onDone={finishSplash} />}
    </GestureHandlerRootView>
  );
}

function AppNavigator({ onboarded, locale, onReady, splashActive }: { onboarded: boolean; locale: ZhaoXiLocale; onReady: () => void; splashActive: boolean }) {
  const auth = useAuth();
  const [navigationReady, setNavigationReady] = useState(false);
  useNotificationRouting(navigationReady);
  useMiniAppPushGuard();
  useAppIconBadge(useUnread().data?.total);

  useEffect(() => {
    setNavigationReady(true);
    // Re-check storage: the boot snapshot is stale if this navigator remounts after onboarding.
    if (!onboarded) void AsyncStorage.getItem(ONBOARDING_KEY).then((done) => { if (done !== "1") router.replace("/onboarding"); });
    const timer = setTimeout(onReady, 600);
    return () => clearTimeout(timer);
  }, [onboarded, onReady]);

  // Re-bind the push token whenever the identity changes (guest → signed in).
  useEffect(() => {
    if (auth?.session.userId) void registerForPush(locale, false);
  }, [auth?.session.userId, isGuest(auth), locale]);

  return (
    <>
      {/* Light over the petrol launch sheet, dark for the white screens after it. */}
      <StatusBar style={splashActive ? "light" : "dark"} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg }, animation: "slide_from_right", animationDuration: 240, gestureEnabled: true }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="onboarding" options={{ animation: "fade", gestureEnabled: false }} />
        <Stack.Screen name="login" options={{ presentation: "transparentModal", animation: "fade" }} />
        <Stack.Screen name="cart" options={{ presentation: "card" }} />
        <Stack.Screen name="location" options={{ presentation: "fullScreenModal", animation: "slide_from_bottom" }} />
        <Stack.Screen name="request-success" options={{ animation: "fade_from_bottom", gestureEnabled: false }} />
        {/* Mini app phủ toàn màn hình; chỉ đóng bằng nút kính "×" để không lẫn với cử chỉ bên trong mini app.
            Dùng card (không phải native modal) để toast của host và màn host mở từ mini app vẫn hiện lên trên. */}
        <Stack.Screen name="miniapp/[id]" options={{ presentation: "card", animation: "slide_from_bottom", gestureEnabled: false }} />
        <Stack.Screen name="language" options={{ presentation: "formSheet", sheetAllowedDetents: [0.55, 0.9], sheetGrabberVisible: true, sheetCornerRadius: 28 }} />
      </Stack>
      <Dock />
      <ToastHost />
    </>
  );
}
