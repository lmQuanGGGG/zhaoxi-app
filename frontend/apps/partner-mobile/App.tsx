import { SafeAreaProvider } from "react-native-safe-area-context";
import { getGoogleIdToken, googleSignInAvailable } from "./src/google-sign-in";
import { installNotificationHandler } from "./src/notifications";
import { PartnerApp, type PartnerGoogle } from "./src/PartnerApp";

// App ZhaoXi Partner độc lập. Cùng giao diện chạy như mini app trong ZhaoXi qua src/miniapp.tsx.
installNotificationHandler();

// Google Sign-In là module native: chỉ app độc lập có, mini app (src/miniapp.tsx) không truyền.
const google: PartnerGoogle = { available: googleSignInAvailable, getIdToken: getGoogleIdToken };

export default function App() {
  return (
    <SafeAreaProvider>
      <PartnerApp google={google}/>
    </SafeAreaProvider>
  );
}
