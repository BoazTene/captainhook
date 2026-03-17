import { StatusBar } from "expo-status-bar";
import { Image, StyleSheet, Text, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";

const brandIcon = require("./assets/favicon.png");

export default function App() {
  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.safeArea}>
        <StatusBar style="light" />
        <View style={styles.hero}>
          <View style={styles.brandRow}>
            <Image source={brandIcon} style={styles.brandIcon} />
            <Text style={styles.brandText}>CaptainHook</Text>
          </View>
        </View>

        <View style={styles.card}>
          <Text style={styles.eyebrow}>Mobile app</Text>
          <Text style={styles.title}>React Native skeleton ready</Text>
          <Text style={styles.body}>
            This Expo app is set up and ready for screens, API wiring, and the
            mobile calendar experience.
          </Text>
        </View>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#0a121c",
  },
  hero: {
    paddingTop: 8,
    paddingHorizontal: 24,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#132133",
    backgroundColor: "#0a121c",
  },
  brandRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  brandIcon: {
    width: 42,
    height: 42,
    borderRadius: 10,
  },
  brandText: {
    color: "#f8fafc",
    fontSize: 30,
    fontWeight: "800",
    lineHeight: 36,
  },
  card: {
    margin: 20,
    padding: 20,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "#223247",
    backgroundColor: "#121d2a",
  },
  eyebrow: {
    color: "#14b8a6",
    fontSize: 13,
    fontWeight: "700",
    letterSpacing: 0.8,
    marginBottom: 8,
    textTransform: "uppercase",
  },
  title: {
    color: "#f8fafc",
    fontSize: 28,
    fontWeight: "800",
    lineHeight: 34,
    marginBottom: 10,
  },
  body: {
    color: "#cbd5e1",
    fontSize: 16,
    lineHeight: 24,
  },
});
