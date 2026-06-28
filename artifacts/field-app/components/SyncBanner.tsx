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

  const canSync = isOnline && !isSyncing && pendingCount > 0;

  const inner = (
    <>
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
      {canSync && <Feather name="refresh-cw" size={14} color="#fff" />}
    </>
  );

  if (canSync) {
    return (
      <TouchableOpacity
        style={[styles.banner, { backgroundColor: bg }]}
        onPress={() => router.push("/sync")}
        activeOpacity={0.8}
      >
        {inner}
      </TouchableOpacity>
    );
  }

  return (
    <View style={[styles.banner, { backgroundColor: bg }]}>
      {inner}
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
