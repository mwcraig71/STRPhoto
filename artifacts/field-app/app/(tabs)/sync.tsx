import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import React from "react";
import {
  ActivityIndicator,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useSyncContext } from "@/context/SyncContext";
import { useColors } from "@/hooks/useColors";
import { getPendingOps } from "@/lib/syncQueue";

export default function SyncScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { isOnline, isSyncing, pendingCount, lastSyncAt, lastError, triggerSync } = useSyncContext();
  const topPad = Platform.OS === "web" ? 67 : insets.top;
  const bottomPad = Platform.OS === "web" ? 34 : insets.bottom;
  const ops = getPendingOps();

  const statusColor = !isOnline ? colors.mutedForeground : pendingCount > 0 ? colors.warning : colors.success;
  const statusLabel = !isOnline ? "Offline" : pendingCount > 0 ? `${pendingCount} pending` : "Up to date";
  const statusIcon = !isOnline ? "wifi-off" : pendingCount > 0 ? "upload-cloud" : "check-circle";

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { paddingTop: topPad + 12, backgroundColor: colors.background, borderColor: colors.border }]}>
        <Text style={[styles.title, { color: colors.foreground }]}>Sync Status</Text>
      </View>

      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: bottomPad + 80 }]}>
        <View style={[styles.statusCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={styles.statusRow}>
            {isSyncing ? (
              <ActivityIndicator color={colors.primary} size="small" />
            ) : (
              <Feather name={statusIcon as any} size={28} color={statusColor} />
            )}
            <View style={styles.statusText}>
              <Text style={[styles.statusLabel, { color: colors.foreground }]}>
                {isSyncing ? "Syncing…" : statusLabel}
              </Text>
              {lastSyncAt && (
                <Text style={[styles.statusSub, { color: colors.mutedForeground }]}>
                  Last sync: {lastSyncAt.toLocaleTimeString()}
                </Text>
              )}
              {lastError && (
                <Text style={[styles.statusSub, { color: colors.destructive }]} numberOfLines={2}>
                  {lastError}
                </Text>
              )}
            </View>
          </View>

          <TouchableOpacity
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
              triggerSync();
            }}
            disabled={!isOnline || isSyncing}
            style={[
              styles.syncBtn,
              { backgroundColor: isOnline && !isSyncing ? colors.primary : colors.muted },
            ]}
          >
            <Feather name="refresh-cw" size={16} color={isOnline && !isSyncing ? "#fff" : colors.mutedForeground} />
            <Text style={[styles.syncBtnText, { color: isOnline && !isSyncing ? "#fff" : colors.mutedForeground }]}>
              {isSyncing ? "Syncing…" : "Sync Now"}
            </Text>
          </TouchableOpacity>
        </View>

        <View style={[styles.section, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[styles.sectionTitle, { color: colors.foreground }]}>Connection</Text>
          <View style={styles.infoRow}>
            <Feather name={isOnline ? "wifi" : "wifi-off"} size={16} color={isOnline ? colors.success : colors.mutedForeground} />
            <Text style={[styles.infoText, { color: colors.foreground }]}>
              {isOnline ? "Connected to network" : "No network connection"}
            </Text>
          </View>
        </View>

        {ops.length > 0 && (
          <View style={[styles.section, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.sectionTitle, { color: colors.foreground }]}>Pending Operations</Text>
            {ops.map((op) => (
              <View key={op.id} style={[styles.opRow, { borderColor: colors.border }]}>
                <Feather name="clock" size={14} color={colors.warning} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.opType, { color: colors.foreground }]}>{op.op_type.replace(/_/g, " ")}</Text>
                  {op.attempts > 0 && (
                    <Text style={[styles.opAttempts, { color: colors.mutedForeground }]}>
                      {op.attempts} attempt{op.attempts !== 1 ? "s" : ""}
                      {op.last_error ? ` — ${op.last_error}` : ""}
                    </Text>
                  )}
                </View>
              </View>
            ))}
          </View>
        )}

        <View style={[styles.section, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[styles.sectionTitle, { color: colors.foreground }]}>How it works</Text>
          <Text style={[styles.howto, { color: colors.mutedForeground }]}>
            All edits and photos are saved locally on this device first. When connected to the internet,
            changes sync automatically to the server every 30 seconds, or tap "Sync Now" to push immediately.{"\n\n"}
            You can work entirely offline — logs, entries, and photos will all queue up and sync when you're back online.
          </Text>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    paddingHorizontal: 20,
    paddingBottom: 14,
    borderBottomWidth: 1,
  },
  title: { fontSize: 26, fontFamily: "Inter_700Bold" },
  content: { padding: 16, gap: 16 },
  statusCard: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 16,
    gap: 16,
  },
  statusRow: { flexDirection: "row", gap: 12, alignItems: "center" },
  statusText: { flex: 1, gap: 2 },
  statusLabel: { fontSize: 18, fontFamily: "Inter_700Bold" },
  statusSub: { fontSize: 13, fontFamily: "Inter_400Regular" },
  syncBtn: {
    flexDirection: "row",
    gap: 8,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 10,
    paddingVertical: 12,
  },
  syncBtnText: { fontSize: 15, fontFamily: "Inter_600SemiBold" },
  section: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 16,
    gap: 10,
  },
  sectionTitle: { fontSize: 14, fontFamily: "Inter_700Bold", textTransform: "uppercase", letterSpacing: 0.5 },
  infoRow: { flexDirection: "row", gap: 10, alignItems: "center" },
  infoText: { fontSize: 15, fontFamily: "Inter_400Regular" },
  opRow: { flexDirection: "row", gap: 10, alignItems: "flex-start", paddingVertical: 6, borderTopWidth: 1 },
  opType: { fontSize: 14, fontFamily: "Inter_500Medium", textTransform: "capitalize" },
  opAttempts: { fontSize: 12, fontFamily: "Inter_400Regular" },
  howto: { fontSize: 14, fontFamily: "Inter_400Regular", lineHeight: 22 },
});
