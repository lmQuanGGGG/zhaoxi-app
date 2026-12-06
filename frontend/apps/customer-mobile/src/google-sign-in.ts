import { NativeModules, Platform, TurboModuleRegistry } from "react-native";
import { GOOGLE_IOS_CLIENT_ID, GOOGLE_WEB_CLIENT_ID } from "./config";

type GoogleModule = typeof import("@react-native-google-signin/google-signin");

// The native module exists only in a development or store build (EAS), not in Expo Go or on the web:
// load it lazily so the rest of the app keeps working there and the button is simply hidden.
let loaded: GoogleModule | null | undefined;
let configured = false;

// In a release build React Native reports a failed module init as a fatal error instead of throwing
// to the caller, so the try/catch below cannot save a binary without the native module: check first.
function nativeModulePresent() {
  return Boolean(TurboModuleRegistry.get("RNGoogleSignin") ?? NativeModules.RNGoogleSignin);
}

function load(): GoogleModule | null {
  if (loaded !== undefined) return loaded;
  if (!nativeModulePresent()) {
    loaded = null;
    return loaded;
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    loaded = require("@react-native-google-signin/google-signin") as GoogleModule;
  } catch {
    loaded = null;
  }
  return loaded;
}

export function googleSignInAvailable() {
  return Platform.OS !== "web" && Boolean(GOOGLE_WEB_CLIENT_ID) && Boolean(load());
}

export class GoogleSignInCancelled extends Error {
  constructor() {
    super("GOOGLE_SIGN_IN_CANCELLED");
  }
}

/**
 * Shows the native Google account picker and returns the ID token for the backend.
 * Throws GoogleSignInCancelled when the person closes the picker.
 */
export async function getGoogleIdToken(): Promise<string> {
  const google = load();
  if (!google) throw new Error("GOOGLE_UNAVAILABLE");
  const { GoogleSignin, isCancelledResponse, isErrorWithCode, statusCodes } = google;
  if (!configured) {
    // webClientId makes the ID token's audience the web client on both platforms; iosClientId is the
    // iOS app's own client (its reversed form is the URL scheme set in app.config.ts).
    GoogleSignin.configure({ webClientId: GOOGLE_WEB_CLIENT_ID, iosClientId: GOOGLE_IOS_CLIENT_ID || undefined, scopes: ["email", "profile"] });
    configured = true;
  }
  try {
    if (Platform.OS === "android") await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    // Always offer the account picker rather than reusing the last account silently.
    await GoogleSignin.signOut().catch(() => null);
    const response = await GoogleSignin.signIn();
    if (isCancelledResponse(response)) throw new GoogleSignInCancelled();
    const idToken = response.data.idToken;
    if (!idToken) throw new Error("GOOGLE_NO_ID_TOKEN");
    return idToken;
  } catch (error) {
    if (error instanceof GoogleSignInCancelled) throw error;
    if (isErrorWithCode(error) && (error.code === statusCodes.SIGN_IN_CANCELLED || error.code === statusCodes.IN_PROGRESS)) {
      throw new GoogleSignInCancelled();
    }
    throw error;
  }
}
