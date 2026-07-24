import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import * as ImagePicker from "expo-image-picker";
import React, { useRef, useState } from "react";
import { Alert, Image, Modal, Platform, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Swipeable } from "react-native-gesture-handler";
import { useColors } from "@/hooks/useColors";
import { LocalEntry, deleteEntry } from "@/lib/logsDb";
import { getDb } from "@/lib/db";
import { enqueue, hasPendingRewrite } from "@/lib/syncQueue";
import { now } from "@/lib/localId";
import { authHeadersSync } from "@/lib/auth";

interface Props {
  entry: LocalEntry;
  onRefresh: () => void;
  onEdit?: (entry: LocalEntry) => void;
  /** Opens the full camera screen (with compass + location chips) for this entry. */
  onOpenCamera?: (entry: LocalEntry) => void;
  /** "1/3", "2/3", etc. — shown when this entry is part of a multi-photo defect group. */
  multiPhotoLabel?: string;
}

export function EntryRow({ entry, onRefresh, onEdit, onOpenCamera, multiPhotoLabel }: Props) {
  const colors = useColors();
  const [picking, setPicking] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const swipeRef = useRef<Swipeable>(null);
  const pendingRewrite = Platform.OS !== "web" && hasPendingRewrite(entry.id);

  const handleDelete = () => {
    const label = entry.category?.trim() || (entry.entry_type === "defect" ? "defect" : "item");
    Alert.alert(
      "Delete Entry",
      `Are you sure you want to delete this ${label}?`,
      [
        {
          text: "Cancel",
          style: "cancel",
          onPress: () => swipeRef.current?.close(),
        },
        {
          text: "Delete",
          style: "destructive",
          onPress: () => {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
            deleteEntry(entry.id);
            onRefresh();
          },
        },
      ]
    );
  };

  const renderRightActions = () => (
    <TouchableOpacity
      style={[styles.deleteAction, { backgroundColor: colors.destructive }]}
      onPress={handleDelete}
      activeOpacity={0.85}
    >
      <Feather name="trash-2" size={20} color="#fff" />
      <Text style={styles.deleteActionText}>Delete</Text>
    </TouchableOpacity>
  );

  const hasPhoto = !!(entry.local_photo || entry.photo_url);
  const photoSrc = entry.local_photo
    ? { uri: entry.local_photo }
    : entry.photo_url
    ? { uri: `https://${process.env.EXPO_PUBLIC_DOMAIN}/api/storage${entry.photo_url}`, headers: authHeadersSync() }
    : null;

  const saveLocalPhoto = (uri: string) => {
    if (Platform.OS === "web") return;
    const db = getDb();
    db.runSync(
      `UPDATE photo_entries SET local_photo=?, dirty=1, updated_at=? WHERE id=?`,
      [uri, now(), entry.id]
    );
    enqueue("upload_photo", { entryLocalId: entry.id, localUri: uri });
    onRefresh();
  };

  const pickPhoto = async () => {
    if (picking) return;
    setPicking(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsEditing: false,
        quality: 0.85,
      });
      if (!result.canceled && result.assets[0]) {
        saveLocalPhoto(result.assets[0].uri);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      }
    } finally {
      setPicking(false);
    }
  };

  const takePhoto = async () => {
    if (picking || Platform.OS === "web") return;
    try {
      const { status } = await ImagePicker.requestCameraPermissionsAsync();
      if (status !== "granted") {
        Alert.alert("Camera access needed", "Grant camera permission in Settings to take photos.");
        return;
      }
      setPicking(true);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      const result = await ImagePicker.launchCameraAsync({
        allowsEditing: false,
        quality: 0.85,
      });
      if (!result.canceled && result.assets[0]) {
        saveLocalPhoto(result.assets[0].uri);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      }
    } catch {
      Alert.alert("Camera unavailable", "Camera is not available on this device.");
    } finally {
      setPicking(false);
    }
  };

  const isDefect = entry.entry_type === "defect";
  const dotColor = isDefect ? "#f59e0b" : colors.mutedForeground;

  return (
    <Swipeable
      ref={swipeRef}
      renderRightActions={renderRightActions}
      rightThreshold={60}
      overshootRight={false}
    >
    <View style={[styles.row, { borderColor: colors.border, backgroundColor: colors.card }]}>
      <TouchableOpacity
        style={styles.left}
        activeOpacity={onEdit ? 0.6 : 1}
        onPress={onEdit ? () => onEdit(entry) : undefined}
        disabled={!onEdit}
      >
        <View style={[styles.dot, { backgroundColor: dotColor }]} />
        <View style={styles.info}>
          <View style={styles.dsoRow}>
            {entry.dso != null && (
              <Text style={[styles.dso, { color: colors.mutedForeground }]}>#{entry.dso}</Text>
            )}
            {multiPhotoLabel != null && (
              <View style={[styles.multiPhotoBadge, { backgroundColor: colors.muted, borderColor: colors.border }]}>
                <Feather name="layers" size={9} color={colors.mutedForeground} style={{ marginRight: 2 }} />
                <Text style={[styles.multiPhotoText, { color: colors.mutedForeground }]}>{multiPhotoLabel}</Text>
              </View>
            )}
            {!hasPhoto && !!entry.photo_number?.trim() && (
              <View style={[styles.multiPhotoBadge, { backgroundColor: colors.muted, borderColor: colors.border }]}>
                <Feather name="hash" size={9} color={colors.mutedForeground} style={{ marginRight: 2 }} />
                <Text style={[styles.multiPhotoText, { color: colors.mutedForeground }]}>Image {entry.photo_number.trim()}</Text>
              </View>
            )}
          </View>
          {entry.category ? (
            <Text style={[styles.category, { color: colors.foreground }]} numberOfLines={1}>
              {entry.category}
            </Text>
          ) : null}
          {entry.description ? (
            <Text style={[styles.desc, { color: colors.mutedForeground }]} numberOfLines={2}>
              {entry.description}
            </Text>
          ) : (
            <Text style={[styles.desc, { color: colors.mutedForeground, fontStyle: "italic" }]} numberOfLines={1}>
              Tap to add details
            </Text>
          )}
          {!!entry.is_required && (
            <Text style={[styles.req, { color: colors.primary }]}>Required</Text>
          )}
          {pendingRewrite && (
            <View style={[styles.rewriteBadge, { backgroundColor: colors.muted, borderColor: colors.border }]}>
              <Text style={[styles.rewriteBadgeText, { color: colors.mutedForeground }]}>✦ AI rewrite pending</Text>
            </View>
          )}
        </View>
      </TouchableOpacity>

      <View style={styles.right}>
        {photoSrc ? (
          <TouchableOpacity onPress={() => setPreviewOpen(true)} activeOpacity={0.8}>
            <Image source={photoSrc} style={[styles.thumb, { borderColor: colors.border }]} />
            {!entry.photo_url && entry.local_photo && (
              <View style={styles.pendingBadge}>
                <Feather name="upload" size={10} color="#fff" />
              </View>
            )}
            <View style={[styles.zoomBadge, { borderColor: colors.border }]}>
              <Feather name="maximize-2" size={9} color="#fff" />
            </View>
          </TouchableOpacity>
        ) : (
          <View style={styles.actions}>
            {Platform.OS !== "web" && (
              <TouchableOpacity
                onPress={onOpenCamera ? () => onOpenCamera(entry) : takePhoto}
                style={[styles.iconBtn, { borderColor: colors.border }]}
                disabled={picking}
              >
                <Feather name="camera" size={18} color={colors.primary} />
              </TouchableOpacity>
            )}
            <TouchableOpacity
              onPress={pickPhoto}
              style={[styles.iconBtn, { borderColor: colors.border }]}
              disabled={picking}
            >
              <Feather name="image" size={18} color={colors.mutedForeground} />
            </TouchableOpacity>
          </View>
        )}
      </View>

      {photoSrc && (
        <Modal
          visible={previewOpen}
          transparent
          animationType="fade"
          onRequestClose={() => setPreviewOpen(false)}
        >
          <View style={styles.previewBackdrop}>
            <TouchableOpacity
              style={styles.previewClose}
              onPress={() => setPreviewOpen(false)}
            >
              <Feather name="x" size={26} color="#fff" />
            </TouchableOpacity>

            <Image source={photoSrc} style={styles.previewImage} resizeMode="contain" />

            {(entry.category || entry.dso != null) && (
              <Text style={styles.previewCaption} numberOfLines={2}>
                {entry.dso != null ? `#${entry.dso} · ` : ""}
                {entry.category ?? ""}
              </Text>
            )}

            <View style={styles.previewReplaceRow}>
              {Platform.OS !== "web" && (
                <TouchableOpacity
                  style={styles.previewReplaceBtn}
                  onPress={() => {
                    setPreviewOpen(false);
                    if (onOpenCamera) {
                      onOpenCamera(entry);
                    } else {
                      takePhoto();
                    }
                  }}
                >
                  <Feather name="camera" size={16} color="#fff" />
                  <Text style={styles.previewReplaceText}>Retake</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity
                style={styles.previewReplaceBtn}
                onPress={() => {
                  setPreviewOpen(false);
                  pickPhoto();
                }}
              >
                <Feather name="image" size={16} color="#fff" />
                <Text style={styles.previewReplaceText}>Choose from Photos</Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>
      )}
    </View>
    </Swipeable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    padding: 12,
    borderBottomWidth: 1,
    gap: 12,
  },
  left: {
    flex: 1,
    flexDirection: "row",
    gap: 10,
    alignItems: "flex-start",
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginTop: 5,
    flexShrink: 0,
  },
  info: { flex: 1, gap: 2 },
  dsoRow: { flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" },
  dso: { fontSize: 11, fontFamily: "Inter_400Regular" },
  multiPhotoBadge: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderRadius: 4,
    paddingHorizontal: 4,
    paddingVertical: 1,
  },
  multiPhotoText: { fontSize: 10, fontFamily: "Inter_500Medium" },
  category: { fontSize: 14, fontFamily: "Inter_600SemiBold" },
  desc: { fontSize: 13, fontFamily: "Inter_400Regular", lineHeight: 18 },
  req: { fontSize: 11, fontFamily: "Inter_600SemiBold" },
  rewriteBadge: {
    flexDirection: "row",
    alignSelf: "flex-start",
    borderWidth: 1,
    borderRadius: 4,
    paddingHorizontal: 5,
    paddingVertical: 2,
    marginTop: 2,
  },
  rewriteBadgeText: { fontSize: 10, fontFamily: "Inter_500Medium" },
  right: { alignItems: "center", justifyContent: "center" },
  thumb: {
    width: 60,
    height: 60,
    borderRadius: 6,
    borderWidth: 1,
  },
  pendingBadge: {
    position: "absolute",
    bottom: 2,
    right: 2,
    backgroundColor: "rgba(0,0,0,0.55)",
    borderRadius: 4,
    padding: 2,
  },
  zoomBadge: {
    position: "absolute",
    top: 2,
    right: 2,
    backgroundColor: "rgba(0,0,0,0.55)",
    borderRadius: 4,
    borderWidth: 0.5,
    padding: 2,
  },
  previewBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.92)",
    alignItems: "center",
    justifyContent: "center",
    padding: 16,
  },
  previewClose: {
    position: "absolute",
    top: 48,
    right: 20,
    zIndex: 2,
    padding: 6,
  },
  previewImage: {
    width: "100%",
    height: "70%",
  },
  previewCaption: {
    color: "#fff",
    fontSize: 14,
    fontFamily: "Inter_500Medium",
    textAlign: "center",
    marginTop: 16,
    paddingHorizontal: 24,
  },
  previewReplaceRow: {
    flexDirection: "row",
    gap: 10,
    marginTop: 20,
  },
  previewReplaceBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 18,
    borderRadius: 10,
    backgroundColor: "rgba(255,255,255,0.15)",
  },
  previewReplaceText: {
    color: "#fff",
    fontSize: 15,
    fontFamily: "Inter_600SemiBold",
  },
  deleteAction: {
    width: 80,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    borderBottomWidth: 1,
    borderBottomColor: "transparent",
  },
  deleteActionText: {
    color: "#fff",
    fontSize: 12,
    fontFamily: "Inter_600SemiBold",
  },
  actions: { flexDirection: "row", gap: 6 },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
});
