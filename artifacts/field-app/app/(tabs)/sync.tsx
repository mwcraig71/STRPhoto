import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import React, { useState } from "react";
import {
  ActivityIndicator,
  Modal,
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
import { getPendingOps, resetQueueAttempts, discardQueue } from "@/lib/syncQueue";
import { getPendingPhotoStats, type PendingPhotoStats } from "@/lib/sync";

function formatBytes(bytes: number): string {
  if (bytes <= 0) return "0 KB";
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) return `${mb.toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export default function SyncScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { isOnline, isSyncing, pendingCount, pendingBridgeCount, lastSyncAt, lastError, triggerSync } = useSyncContext();
  const topPad = Platform.OS === "web" ? 67 : insets.top;
  const bottomPad = Platform.OS === "web" ? 34 : insets.bottom;
  const ops = getPendingOps();

  const [confirmVisible, setConfirmVisible] = useState(false);
  const [stats, setStats] = useState<PendingPhotoStats | null>(null);
  const [checking, setChecking] = useState(false);
  const [queueAction, setQueueAction] = useState<"reset" | "discard" | null>(null);

  const statusColor = !isOnline ? colors.mutedForeground : pendingCount > 0 ? colors.warning : colors.success;
  const statusLabel = !isOnline
    ? "Offline"
    : pendingBridgeCount > 0
    ? `${pendingBridgeCount} bridge${pendingBridgeCount === 1 ? "" : "s"} pending`
    : "Up to date";
  const statusIcon = !isOnline ? "wifi-off" : pendingCount > 0 ? "upload-cloud" : "check-circle";

  const onSyncPress = async () => {
    if (!isOnline || isSyncing) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setChecking(true);
    try {
      const s = await getPendingPhotoStats();
      if (s.count > 0) {
        // There are photos to upload — always confirm size first.
        setStats(s);
        setConfirmVisible(true);
      } else {
        // No photos queued; just push the metadata changes.
        triggerSync();
      }
    } finally {
      setChecking(false);
    }
  };

  const runSync = (reduceSize: boolean) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setConfirmVisible(false);
    triggerSync({ reduceSize });
  };

  const confirmQueueAction = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    if (queueAction === "reset") {
      resetQueueAttempts();
    } else if (queueAction === "discard") {
      discardQueue();
    }
    setQueueAction(null);
  };

  const busy = isSyncing || checking;

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { paddingTop: topPad + 12, backgroundColor: colors.background, borderColor: colors.border }]}>
        <Text style={[styles.title, { color: colors.foreground }]}>Sync Status</Text>
      </View>

      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: bottomPad + 80 }]}>
        <View style={[styles.statusCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={styles.statusRow}>
            {busy ? (
              <ActivityIndicator color={colors.primary} size="small" />
            ) : (
              <Feather name={statusIcon as any} size={28} color={statusColor} />
            )}
            <View style={styles.statusText}>
              <Text style={[styles.statusLabel, { color: colors.foreground }]}>
                {isSyncing ? "Syncing…" : checking ? "Checking…" : statusLabel}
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
            onPress={onSyncPress}
            disabled={!isOnline || busy}
            style={[
              styles.syncBtn,
              { backgroundColor: isOnline && !busy ? colors.primary : colors.muted },
            ]}
          >
            <Feather name="upload-cloud" size={16} color={isOnline && !busy ? "#fff" : colors.mutedForeground} />
            <Text style={[styles.syncBtnText, { color: isOnline && !busy ? "#fff" : colors.mutedForeground }]}>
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
            <View style={[styles.queueActions, { borderColor: colors.border }]}>
              <TouchableOpacity
                onPress={() => setQueueAction("reset")}
                style={[styles.queueBtn, { borderColor: colors.border }]}
              >
                <Feather name="refresh-cw" size={14} color={colors.foreground} />
                <Text style={[styles.queueBtnText, { color: colors.foreground }]}>Reset & retry</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setQueueAction("discard")}
                style={[styles.queueBtn, styles.queueBtnDestructive, { borderColor: colors.destructive }]}
              >
                <Feather name="trash-2" size={14} color={colors.destructive} />
                <Text style={[styles.queueBtnText, { color: colors.destructive }]}>Discard all</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        <View style={[styles.section, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[styles.sectionTitle, { color: colors.foreground }]}>How it works</Text>
          <Text style={[styles.howto, { color: colors.mutedForeground }]}>
            All edits and photos are saved locally on this device first and stay there until you choose to
            sync — nothing is uploaded automatically.{"\n\n"}
            Tap "Sync Now" when you're ready. Before uploading photos you'll see the total size and can
            optionally shrink them to your agency's required size to save data on cellular.
          </Text>
        </View>
      </ScrollView>

      {/* Queue action confirmation (reset / discard) */}
      <Modal
        visible={queueAction !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setQueueAction(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={styles.modalHeader}>
              <Feather
                name={queueAction === "discard" ? "trash-2" : "refresh-cw"}
                size={22}
                color={queueAction === "discard" ? colors.destructive : colors.primary}
              />
              <Text style={[styles.modalTitle, { color: colors.foreground }]}>
                {queueAction === "discard" ? "Discard pending?" : "Reset & retry?"}
              </Text>
            </View>
            <Text style={[styles.modalBody, { color: colors.foreground }]}>
              {queueAction === "discard"
                ? "All pending operations will be removed and the queue will be cleared. Data already on the server is safe. Local-only records will no longer be queued for upload."
                : "All error counts will be reset to zero so the next sync retries every operation from scratch."}
            </Text>
            <TouchableOpacity
              onPress={confirmQueueAction}
              style={[
                styles.modalBtn,
                { backgroundColor: queueAction === "discard" ? colors.destructive : colors.primary },
              ]}
            >
              <Text style={[styles.modalBtnText, { color: "#fff" }]}>
                {queueAction === "discard" ? "Discard all pending" : "Reset attempts"}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setQueueAction(null)} style={styles.modalCancel}>
              <Text style={[styles.modalCancelText, { color: colors.mutedForeground }]}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Photo upload size confirmation */}
      <Modal
        visible={confirmVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setConfirmVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={styles.modalHeader}>
              <Feather name="upload-cloud" size={22} color={colors.primary} />
              <Text style={[styles.modalTitle, { color: colors.foreground }]}>Ready to sync</Text>
            </View>

            <Text style={[styles.modalBody, { color: colors.foreground }]}>
              {stats?.count ?? 0} photo{(stats?.count ?? 0) !== 1 ? "s" : ""} ready to upload —{" "}
              <Text style={{ fontFamily: "Inter_700Bold" }}>{formatBytes(stats?.totalBytes ?? 0)}</Text> total
              at full quality.
            </Text>

            <View style={[styles.wifiNote, { backgroundColor: colors.muted }]}>
              <Feather name="wifi" size={15} color={colors.warning} />
              <Text style={[styles.wifiText, { color: colors.mutedForeground }]}>
                Connect to Wi-Fi before uploading at full quality to avoid using cellular data.
              </Text>
            </View>

            <TouchableOpacity
              onPress={() => runSync(true)}
              style={[styles.modalBtn, { backgroundColor: colors.primary }]}
            >
              <Feather name="minimize-2" size={16} color="#fff" />
              <Text style={[styles.modalBtnText, { color: "#fff" }]}>Reduce to agency size & sync</Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => runSync(false)}
              style={[styles.modalBtnOutline, { borderColor: colors.border }]}
            >
              <Feather name="maximize-2" size={16} color={colors.foreground} />
              <Text style={[styles.modalBtnText, { color: colors.foreground }]}>Sync at full quality</Text>
            </TouchableOpacity>

            <TouchableOpacity onPress={() => setConfirmVisible(false)} style={styles.modalCancel}>
              <Text style={[styles.modalCancelText, { color: colors.mutedForeground }]}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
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
  queueActions: {
    flexDirection: "row",
    gap: 8,
    paddingTop: 12,
    borderTopWidth: 1,
    marginTop: 4,
  },
  queueBtn: {
    flex: 1,
    flexDirection: "row",
    gap: 6,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderRadius: 8,
    paddingVertical: 9,
  },
  queueBtnDestructive: {},
  queueBtnText: { fontSize: 13, fontFamily: "Inter_500Medium" },
  howto: { fontSize: 14, fontFamily: "Inter_400Regular", lineHeight: 22 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.5)",
    justifyContent: "center",
    padding: 24,
  },
  modalCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 20,
    gap: 14,
  },
  modalHeader: { flexDirection: "row", alignItems: "center", gap: 10 },
  modalTitle: { fontSize: 19, fontFamily: "Inter_700Bold" },
  modalBody: { fontSize: 15, fontFamily: "Inter_400Regular", lineHeight: 22 },
  wifiNote: { flexDirection: "row", gap: 10, alignItems: "center", borderRadius: 10, padding: 12 },
  wifiText: { flex: 1, fontSize: 13, fontFamily: "Inter_400Regular", lineHeight: 18 },
  modalBtn: {
    flexDirection: "row",
    gap: 8,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 10,
    paddingVertical: 13,
  },
  modalBtnOutline: {
    flexDirection: "row",
    gap: 8,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 10,
    borderWidth: 1,
    paddingVertical: 13,
  },
  modalBtnText: { fontSize: 15, fontFamily: "Inter_600SemiBold" },
  modalCancel: { alignItems: "center", paddingVertical: 6 },
  modalCancelText: { fontSize: 14, fontFamily: "Inter_500Medium" },
});
