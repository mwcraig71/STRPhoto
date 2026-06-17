import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import React, { useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Platform,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { LogCard } from "@/components/LogCard";
import { NewLogSheet } from "@/components/NewLogSheet";
import { SyncBanner } from "@/components/SyncBanner";
import { useSyncContext } from "@/context/SyncContext";
import { useColors } from "@/hooks/useColors";
import { useLogs } from "@/hooks/useLogs";
import { useDb } from "@/context/DbContext";

export default function LogsScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { ready } = useDb();
  const { logs, addLog, refresh, removeLog } = useLogs();
  const { isSyncing } = useSyncContext();
  const [showNew, setShowNew] = useState(false);
  // Holds the ID of a just-created log. Navigation happens in onAfterClose,
  // which fires via Modal's onDismiss — after the iOS animation fully completes.
  const pendingLogIdRef = useRef<string | null>(null);

  const topPad = Platform.OS === "web" ? 67 : insets.top;

  if (!ready) {
    return (
      <View style={[styles.center, { backgroundColor: colors.background }]}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { paddingTop: topPad + 12, backgroundColor: colors.background, borderColor: colors.border }]}>
        <Text style={[styles.title, { color: colors.foreground }]}>Inspection Logs</Text>
        <TouchableOpacity
          onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); setShowNew(true); }}
          style={[styles.addBtn, { backgroundColor: colors.primary }]}
        >
          <Feather name="plus" size={20} color="#fff" />
        </TouchableOpacity>
      </View>

      <SyncBanner />

      <FlatList
        data={logs}
        keyExtractor={(l) => l.id}
        renderItem={({ item }) => (
          <LogCard
            log={item}
            onPress={() => router.push({ pathname: "/log/[id]", params: { id: item.id } })}
            onDelete={() => removeLog(item.id)}
          />
        )}
        scrollEnabled={!!logs.length}
        refreshControl={
          <RefreshControl
            refreshing={isSyncing}
            onRefresh={() => { refresh(); }}
            tintColor={colors.primary}
          />
        }
        contentContainerStyle={logs.length === 0 ? styles.emptyContainer : { paddingBottom: 120 }}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Feather name="folder" size={48} color={colors.mutedForeground} />
            <Text style={[styles.emptyTitle, { color: colors.foreground }]}>No inspection logs</Text>
            <Text style={[styles.emptyText, { color: colors.mutedForeground }]}>
              Tap + to create your first log.{"\n"}Logs created offline sync automatically when online.
            </Text>
          </View>
        }
      />

      <NewLogSheet
        visible={showNew}
        onClose={() => setShowNew(false)}
        onAfterClose={() => {
          if (pendingLogIdRef.current) {
            const id = pendingLogIdRef.current;
            pendingLogIdRef.current = null;
            router.push({ pathname: "/log/[id]", params: { id } });
          }
        }}
        onCreate={(data) => {
          const log = addLog(data);
          if (log) pendingLogIdRef.current = log.id;
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingBottom: 14,
    borderBottomWidth: 1,
  },
  title: { fontSize: 26, fontFamily: "Inter_700Bold" },
  addBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  emptyContainer: { flex: 1 },
  empty: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
    padding: 40,
    marginTop: 80,
  },
  emptyTitle: { fontSize: 18, fontFamily: "Inter_700Bold", textAlign: "center" },
  emptyText: { fontSize: 14, fontFamily: "Inter_400Regular", textAlign: "center", lineHeight: 22 },
});
