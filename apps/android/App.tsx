import React from "react";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AppNavigator } from "./src/navigation/AppNavigator";
import { AuthProvider } from "./src/state/AuthContext";
import { LedgerProvider } from "./src/state/LedgerContext";
import { AndroidThemeProvider, useAndroidTheme } from "./src/theme/theme";

function ThemedRoot() {
  const { mode } = useAndroidTheme();
  return (
    <>
      <AppNavigator />
      <StatusBar style={mode === "dark" ? "light" : "dark"} />
    </>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <AndroidThemeProvider>
        <AuthProvider>
          <LedgerProvider>
            <ThemedRoot />
          </LedgerProvider>
        </AuthProvider>
      </AndroidThemeProvider>
    </SafeAreaProvider>
  );
}
