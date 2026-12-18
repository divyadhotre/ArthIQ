import { Platform } from "react-native";

/**
 * Resolve backend base URL from Expo public env var, falling back safely
 * to Android emulator host loopback (10.0.2.2) vs 127.0.0.1.
 */
export function getApiBaseUrl(): string {
  const configured = process.env.EXPO_PUBLIC_API_BASE_URL?.trim();
  if (configured) {
    return configured.replace(/\/+$/, "");
  }
  if (Platform.OS === "android") {
    return "http://10.0.2.2:8000/api/v1";
  }
  return "http://127.0.0.1:8000/api/v1";
}
