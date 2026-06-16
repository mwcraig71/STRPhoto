import { Feather } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React from "react";
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useSyncContext } from "@/context/SyncContext";
import { useColors } from "@/hooks/useColors";

export function SyncBanner() {
  const { isOnline, isSyncing, pendingCount } = useSyncContext();
  const colors = useColors();
  const router = useRouter();

  if (isOnline && !isSyncing && pendingCount === 0) return null;

  const bg = isOnline
    ? pendingCount > 0
      ? colors.warning
      : colors.primary
    : "#475569";

  return (
    <View style={[styles.banner, { backgroundColor: bg }]}>
      {isSyncing ? (
        <ActivityIndicator size="small" color="#fff" />
      ) : (
        <Feather name={isOnline ? "upload-cloud" : "wifi-off"} size={14} color="#fff" />
      )}
      <Text style={styles.text}>
        {!isOnline
          ? "Offline — changes saved locally"
          : isSyncing
          ? "Syncing…"
          : `${pendingCount} pending — tap to sync`}
      </Text>
      {isOnline && !isSyncing && pendingCount > 0 && (
        <TouchableOpacity onPress={() => router.push("/sync")}>
          <Feather name="refresh-cw" size={14} color="#fff" />
        </TouchableOpacity>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 20,
    paddingVertical: 10,
  },
  text: {
    flex: 1,
    color: "#fff",
    fontSize: 13,
    fontFamily: "Inter_500Medium",
  },
});
