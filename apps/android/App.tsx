import React, { useState } from "react";
import { StatusBar } from "expo-status-bar";
import { SafeAreaView, ScrollView, StyleSheet, Text, View } from "react-native";
import { ArthIQButton, ArthIQCard } from "./src/components/Primitives";
import { androidMetrics, getAndroidTheme, type AndroidThemeMode } from "./src/theme/theme";

export default function App() {
  const [mode, setMode] = useState<AndroidThemeMode>("light");
  const t = getAndroidTheme(mode);

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: t.bg.canvas }]}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.headerRow}>
          <View>
            <Text style={[styles.brand, { color: t.brand.primary }]}>ArthIQ</Text>
            <Text style={[styles.caption, { color: t.text.muted }]}>
              Sample Preview · Precision Ledger Android
            </Text>
          </View>
          <ArthIQButton
            label={mode === "light" ? "Dark" : "Light"}
            variant="secondary"
            mode={mode}
            onPress={() => setMode((prev) => (prev === "light" ? "dark" : "light"))}
          />
        </View>

        <ArthIQCard
          title="Liquid Balance (Sample)"
          subtitle="Excludes internal self-transfers"
          mode={mode}
        >
          <Text style={[styles.heroAmount, { color: t.text.primary }]}>₹1,48,320.00</Text>
          <Text style={[styles.body, { color: t.financial.positive }]}>
            +₹28,450.00 net surplus this cycle (29.9%)
          </Text>
        </ArthIQCard>

        <ArthIQCard
          title="Upcoming Pressure (Sample Forecast)"
          subtitle="Next 14 days · Confidence band p10–p90"
          mode={mode}
        >
          <Text style={[styles.body, { color: t.text.secondary }]}>
            Rent (₹22,000) and Education EMI (₹8,000) clear on 01 Jan. Projected safe
            runway remains above ₹42,000.
          </Text>
        </ArthIQCard>
      </ScrollView>
      <StatusBar style={mode === "dark" ? "light" : "dark"} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scroll: {
    padding: androidMetrics.screenPadding,
    gap: 16,
  },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  brand: {
    fontSize: 22,
    fontWeight: "700",
    letterSpacing: -0.5,
  },
  caption: {
    fontSize: 12,
  },
  heroAmount: {
    fontSize: 28,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  body: {
    fontSize: 14,
    lineHeight: 20,
  },
});
