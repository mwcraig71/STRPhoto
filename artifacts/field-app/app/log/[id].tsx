import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { router, useLocalSearchParams } from "expo-router";
import React, { useCallback, useMemo, useState } from "react";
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
import { EntryRow } from "@/components/EntryRow";
import { SyncBanner } from "@/components/SyncBanner";
import { useSyncContext } from "@/context/SyncContext";
import { useColors } from "@/hooks/useColors";
import { useLog } from "@/hooks/useLogs";

type Tab = "inventory" | "defect";

export default function LogDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { log, entries, refresh } = useLog(id);
  const { isSyncing } = useSyncContext();
  const [tab, setTab] = useState<Tab>("inventory");
  const topPad = Platform.OS === "web" ? 67 : insets.top;

  const filtered = useMemo(
    () => entries.filter((e) => e.entry_type === tab),
    [entries, tab]
  );

  const onRefresh = useCallback(() => {
    refresh();
  }, [refresh]);

  if (!log) {
    return (
      <View style={[styles.center, { backgroundColor: colors.background }]}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  const invCount = entries.filter((e) => e.entry_type === "inventory").length;
  const defCount = entries.filter((e) => e.entry_type === "defect").length;
  const withPhoto = entries.filter((e) => e.local_photo || e.photo_url).length;
  const needsSync = !!log.dirty && !log.synced;

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { paddingTop: topPad + 8, backgroundColor: colors.background, borderColor: colors.border }]}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Feather name="arrow-left" size={22} color={colors.primary} />
        </TouchableOpacity>
        <View style={styles.headerText}>
          <Text style={[styles.logTitle, { color: colors.foreground }]} numberOfLines={1}>
            {log.title ?? "Untitled"}
          </Text>
          <View style={styles.headerMeta}>
            {log.structure_id && (
              <Text style={[styles.metaChip, { color: colors.mutedForeground }]}>{log.structure_id}</Text>
            )}
            {log.state && (
              <Text style={[styles.metaChip, { color: colors.mutedForeground }]}>{log.state}</Text>
            )}
            {needsSync && (
              <View style={[styles.syncBadge, { backgroundColor: colors.warning + "22" }]}>
                <Feather name="upload-cloud" size={11} color={colors.warning} />
                <Text style={[styles.syncBadgeText, { color: colors.warning }]}>Unsynced</Text>
              </View>
            )}
          </View>
        </View>
      </View>

      <SyncBanner />

      <View style={[styles.stats, { borderColor: colors.border, backgroundColor: colors.card }]}>
        <View style={styles.stat}>
          <Text style={[styles.statNum, { color: colors.primary }]}>{entries.length}</Text>
          <Text style={[styles.statLabel, { color: colors.mutedForeground }]}>Total</Text>
        </View>
        <View style={styles.stat}>
          <Text style={[styles.statNum, { color: colors.foreground }]}>{withPhoto}</Text>
          <Text style={[styles.statLabel, { color: colors.mutedForeground }]}>Photos</Text>
        </View>
        <View style={styles.stat}>
          <Text style={[styles.statNum, { color: colors.foreground }]}>{invCount}</Text>
          <Text style={[styles.statLabel, { color: colors.mutedForeground }]}>Inventory</Text>
        </View>
        <View style={styles.stat}>
          <Text style={[styles.statNum, { color: "#f59e0b" }]}>{defCount}</Text>
          <Text style={[styles.statLabel, { color: colors.mutedForeground }]}>Defects</Text>
        </View>
      </View>

      <View style={[styles.tabBar, { borderColor: colors.border, backgroundColor: colors.background }]}>
        {(["inventory", "defect"] as Tab[]).map((t) => {
          const active = tab === t;
          return (
            <TouchableOpacity
              key={t}
              onPress={() => { Haptics.selectionAsync(); setTab(t); }}
              style={[
                styles.tabBtn,
                active && { borderBottomColor: colors.primary, borderBottomWidth: 2 },
              ]}
            >
              <Text style={[styles.tabBtnText, { color: active ? colors.primary : colors.mutedForeground }]}>
                {t === "inventory" ? `Inventory (${invCount})` : `Defects (${defCount})`}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <FlatList
        data={filtered}
        keyExtractor={(e) => e.id}
        renderItem={({ item }) => <EntryRow entry={item} onRefresh={onRefresh} />}
        scrollEnabled={!!filtered.length}
        refreshControl={
          <RefreshControl refreshing={isSyncing} onRefresh={onRefresh} tintColor={colors.primary} />
        }
        contentContainerStyle={filtered.length === 0 ? styles.emptyContainer : { paddingBottom: 120 }}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Feather name="camera-off" size={40} color={colors.mutedForeground} />
            <Text style={[styles.emptyTitle, { color: colors.foreground }]}>
              No {tab} entries
            </Text>
            <Text style={[styles.emptyText, { color: colors.mutedForeground }]}>
              {log.server_id
                ? "This log has no entries yet. Add them from the web app."
                : "This log hasn't synced yet. Connect to the internet to pull entries."}
            </Text>
          </View>
        }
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
    paddingHorizontal: 12,
    paddingBottom: 12,
    gap: 8,
    borderBottomWidth: 1,
  },
  backBtn: { padding: 4 },
  headerText: { flex: 1 },
  logTitle: { fontSize: 16, fontFamily: "Inter_700Bold" },
  headerMeta: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 2 },
  metaChip: { fontSize: 12, fontFamily: "Inter_400Regular" },
  syncBadge: { flexDirection: "row", gap: 4, alignItems: "center", borderRadius: 4, paddingHorizontal: 6, paddingVertical: 2 },
  syncBadgeText: { fontSize: 11, fontFamily: "Inter_600SemiBold" },
  stats: {
    flexDirection: "row",
    borderBottomWidth: 1,
    paddingVertical: 10,
  },
  stat: { flex: 1, alignItems: "center", gap: 2 },
  statNum: { fontSize: 20, fontFamily: "Inter_700Bold" },
  statLabel: { fontSize: 11, fontFamily: "Inter_400Regular" },
  tabBar: {
    flexDirection: "row",
    borderBottomWidth: 1,
  },
  tabBtn: {
    flex: 1,
    alignItems: "center",
    paddingVertical: 12,
    borderBottomWidth: 2,
    borderBottomColor: "transparent",
  },
  tabBtnText: { fontSize: 14, fontFamily: "Inter_600SemiBold" },
  emptyContainer: { flex: 1 },
  empty: {
    alignItems: "center",
    gap: 12,
    padding: 40,
    marginTop: 60,
  },
  emptyTitle: { fontSize: 16, fontFamily: "Inter_700Bold", textAlign: "center" },
  emptyText: { fontSize: 14, fontFamily: "Inter_400Regular", textAlign: "center", lineHeight: 22 },
});
