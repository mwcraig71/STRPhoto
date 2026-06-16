import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import * as ImagePicker from "expo-image-picker";
import * as Location from "expo-location";
import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useColors } from "@/hooks/useColors";
import { useDescriptionShortcuts, useLocationShortcuts } from "@/hooks/useShortcuts";
import { useVoiceTranscribe } from "@/hooks/useVoiceTranscribe";
import { useRewriteDescription } from "@/hooks/useRewriteDescription";
import { ShortcutInput } from "@/components/ShortcutInput";
import { CompassPicker } from "@/components/CompassPicker";
import { CategoryPicker } from "@/components/CategoryPicker";
import { LocalEntry } from "@/lib/logsDb";
import { useTemplateCategories, useCustomCategories, useRecentCategories } from "@/hooks/useCategories";
import { recordRecentCategory } from "@/lib/categoriesDb";
import { getDb } from "@/lib/db";
import { enqueue } from "@/lib/syncQueue";
import { now } from "@/lib/localId";

export interface EntryEditValues {
  category: string;
  description: string;
  location: string;
  looking: string;
  is_required: boolean;
}

interface Props {
  visible: boolean;
  entry: LocalEntry | null;
  templateId?: string | null;
  onClose: () => void;
  onSave: (values: EntryEditValues) => void;
  onDuplicate: () => void;
  onDelete: () => void;
}

export function EntryEditSheet({ visible, entry, templateId, onClose, onSave, onDuplicate, onDelete }: Props) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const [category, setCategory] = useState("");
  const [description, setDescription] = useState("");
  const [location, setLocation] = useState("");
  const [looking, setLooking] = useState("");
  const [requiredPhoto, setRequiredPhoto] = useState(false);
  const [localPhotoUri, setLocalPhotoUri] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);

  const descShortcuts = useDescriptionShortcuts();
  const locShortcuts = useLocationShortcuts();

  const voice = useVoiceTranscribe((text) => {
    setDescription((prev) => (prev.trim() ? `${prev.trim()} ${text}` : text));
  });

  const rewriter = useRewriteDescription((text) => setDescription(text));
  const isBlocked = rewriter.isLoading || rewriter.isQueued || voice.isRecording;

  const entryType = entry?.entry_type ?? "inventory";
  const templateCategories = useTemplateCategories(templateId, entryType);
  const customCats = useCustomCategories(entryType);
  const { recents, refresh: refreshRecents, clear: clearRecents } = useRecentCategories(templateId, entryType);

  useEffect(() => {
    if (entry) {
      setCategory(entry.category ?? "");
      setDescription(entry.description ?? "");
      setLocation(entry.location ?? "");
      setLooking(entry.looking ?? "");
      setRequiredPhoto(!!entry.is_required);
      setLocalPhotoUri(entry.local_photo ?? null);
    }
  }, [entry]);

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
        setLocalPhotoUri(result.assets[0].uri);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      }
    } finally {
      setPicking(false);
    }
  };

  /** Quick one-shot compass read; resolves to degrees or null on failure. */
  const readHeadingOnce = async (): Promise<number | null> => {
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== "granted") return null;
      return await new Promise<number | null>((resolve) => {
        let sub: Location.LocationSubscription | null = null;
        const timer = setTimeout(() => { sub?.remove(); resolve(null); }, 2000);
        Location.watchHeadingAsync((h) => {
          const deg = h.trueHeading >= 0 ? h.trueHeading : h.magHeading;
          if (deg >= 0) { clearTimeout(timer); sub?.remove(); resolve(deg); }
        }).then((s) => { sub = s; });
      });
    } catch {
      return null;
    }
  };

  const headingToLabel = (deg: number): string => {
    const DIRS = ["N","NE","E","SE","S","SW","W","NW"] as const;
    const LABELS: Record<typeof DIRS[number], string> = {
      N:"North", NE:"North East", E:"East", SE:"South East",
      S:"South", SW:"South West", W:"West", NW:"North West",
    };
    const idx = Math.round(((deg % 360) + 360) % 360 / 45) % 8;
    return LABELS[DIRS[idx]];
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

      // Grab compass heading now — while user is positioned facing the subject.
      // Only capture if looking isn't already set.
      const headingDeg = !looking.trim() ? await readHeadingOnce() : null;

      const result = await ImagePicker.launchCameraAsync({
        allowsEditing: false,
        quality: 0.85,
      });
      if (!result.canceled && result.assets[0]) {
        setLocalPhotoUri(result.assets[0].uri);
        if (!looking.trim() && headingDeg !== null) {
          setLooking(headingToLabel(headingDeg));
        }
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      }
    } catch {
      Alert.alert("Camera unavailable", "Camera is not available on this device.");
    } finally {
      setPicking(false);
    }
  };

  useEffect(() => {
    if (visible) {
      refreshRecents();
    } else {
      rewriter.reset();
    }
  }, [visible]);

  const handleSave = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const trimmedCategory = category.trim();
    if (templateId && trimmedCategory) {
      recordRecentCategory(templateId, entryType, trimmedCategory);
    }
    // Save photo to DB if it changed (new pick or replaced)
    if (entry && Platform.OS !== "web" && localPhotoUri !== (entry.local_photo ?? null)) {
      const db = getDb();
      db.runSync(
        `UPDATE photo_entries SET local_photo=?, dirty=1, updated_at=? WHERE id=?`,
        [localPhotoUri, now(), entry.id]
      );
      if (localPhotoUri) {
        enqueue("upload_photo", { entryLocalId: entry.id, localUri: localPhotoUri });
      }
    }
    onSave({
      category: trimmedCategory,
      description: description.trim(),
      location: location.trim(),
      looking: looking.trim(),
      is_required: requiredPhoto,
    });
    onClose();
  };

  const handleDelete = () => {
    Alert.alert("Delete entry", "This entry will be removed. This cannot be undone.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: () => {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
          onDelete();
          onClose();
        },
      },
    ]);
  };

  const handleDuplicate = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    onDuplicate();
    onClose();
  };

  // Tear down any in-flight recording/audio session before dismissing, so the
  // mic and AVAudioSession aren't left active when the sheet closes.
  const handleClose = () => {
    voice.cancel().catch(() => {});
    onClose();
  };

  const inputStyle = [
    styles.input,
    { borderColor: colors.border, backgroundColor: colors.card, color: colors.foreground },
  ];
  const labelStyle = [styles.label, { color: colors.mutedForeground }];
  const isDefect = entry?.entry_type === "defect";

  const photoSrc = localPhotoUri
    ? { uri: localPhotoUri }
    : entry?.photo_url
    ? { uri: `https://${process.env.EXPO_PUBLIC_DOMAIN}/api/storage${entry.photo_url}` }
    : null;
  const isPendingUpload = !!localPhotoUri && !entry?.photo_url;

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={handleClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        style={[styles.sheet, { backgroundColor: colors.background }]}
      >
        <View style={[styles.handle, { backgroundColor: colors.border }]} />

        <View style={styles.topRow}>
          <View style={styles.titleWrap}>
            <View style={[styles.typeDot, { backgroundColor: isDefect ? "#f59e0b" : colors.primary }]} />
            <Text style={[styles.sheetTitle, { color: colors.foreground }]}>
              {isDefect ? "Defect Entry" : "Inventory Entry"}
            </Text>
          </View>
          <TouchableOpacity onPress={handleClose} hitSlop={12}>
            <Feather name="x" size={22} color={colors.mutedForeground} />
          </TouchableOpacity>
        </View>

        <ScrollView
          contentContainerStyle={styles.form}
          keyboardShouldPersistTaps="handled"
        >
          <Text style={labelStyle}>Category</Text>
          <CategoryPicker
            value={category}
            onChange={setCategory}
            templateCategories={templateCategories}
            customCategories={customCats.categories.map((c) => c.text)}
            recentCategories={recents}
            onClearRecents={clearRecents}
            placeholder="Select category…"
          />

          <View style={styles.labelRow}>
            <Text style={labelStyle}>Description</Text>
            <View style={styles.descActions}>
              {/* Sparkle / AI rewrite button — defect entries only */}
              {isDefect && (
                <TouchableOpacity
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                    rewriter.rewrite(description, location, looking, entry?.id);
                  }}
                  style={[
                    styles.iconCircleBtn,
                    {
                      backgroundColor: rewriter.isLoading || rewriter.isQueued ? colors.muted : colors.card,
                      borderColor: rewriter.isQueued ? colors.primary : colors.border,
                      opacity: !description.trim() || isBlocked ? 0.4 : 1,
                    },
                  ]}
                  hitSlop={8}
                  activeOpacity={0.7}
                  disabled={!description.trim() || isBlocked}
                >
                  {rewriter.isLoading ? (
                    <ActivityIndicator size="small" color={colors.mutedForeground} />
                  ) : (
                    <Text style={[styles.sparkleText, { color: rewriter.isQueued ? colors.primary : colors.mutedForeground }]}>✦</Text>
                  )}
                </TouchableOpacity>
              )}

              {/* Mic / voice dictation button */}
              <TouchableOpacity
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                  if (voice.isRecording) {
                    voice.stop().catch(() => {});
                  } else if (voice.isTranscribing) {
                    // no-op while waiting
                  } else {
                    voice.start().catch(() => {});
                  }
                }}
                style={[
                  styles.micBtn,
                  {
                    backgroundColor: voice.isRecording
                      ? "#ef4444"
                      : voice.isTranscribing
                      ? colors.muted
                      : colors.card,
                    borderColor: voice.isRecording ? "#ef4444" : colors.border,
                  },
                ]}
                hitSlop={8}
                activeOpacity={0.7}
                disabled={voice.isTranscribing || rewriter.isLoading}
              >
                {voice.isTranscribing ? (
                  <ActivityIndicator size="small" color={colors.mutedForeground} />
                ) : voice.isRecording ? (
                  <Feather name="square" size={18} color="#fff" />
                ) : (
                  <Feather
                    name="mic"
                    size={20}
                    color={voice.state === "error" ? colors.destructive : colors.mutedForeground}
                  />
                )}
              </TouchableOpacity>
            </View>
          </View>
          {voice.state === "recording" && (
            <View style={[styles.recordingBar, { backgroundColor: "#ef444418", borderColor: "#ef4444" }]}>
              <View style={[styles.recordingDot, { backgroundColor: "#ef4444" }]} />
              <Text style={[styles.recordingText, { color: "#ef4444" }]}>Recording… tap ■ to finish</Text>
            </View>
          )}
          {voice.state === "error" && voice.errorMsg && (
            <Text style={[styles.voiceError, { color: colors.destructive }]}>{voice.errorMsg}</Text>
          )}
          {rewriter.errorMsg && (
            <Text style={[styles.voiceError, { color: colors.destructive }]}>{rewriter.errorMsg}</Text>
          )}
          {rewriter.isQueued && (
            <Text style={[styles.voiceError, { color: colors.primary }]}>
              ✦ Rewrite queued — will apply when you sync
            </Text>
          )}
          <ShortcutInput
            value={description}
            onChangeText={setDescription}
            shortcuts={descShortcuts.shortcuts}
            activeCategory={category}
            placeholder="What the photo shows"
            placeholderTextColor={colors.mutedForeground}
            multiline
            inputStyle={[styles.multiline]}
          />

          {isDefect && (
            <>
              <Text style={labelStyle}>Location</Text>
              <ShortcutInput
                value={location}
                onChangeText={setLocation}
                shortcuts={locShortcuts.shortcuts}
                activeCategory={category}
                placeholder="e.g. South Approach"
                placeholderTextColor={colors.mutedForeground}
              />
            </>
          )}

          <Text style={labelStyle}>Looking / Direction</Text>
          <CompassPicker
            value={looking}
            onChange={setLooking}
            autoDetectOnMount={!entry?.looking}
          />

          <TouchableOpacity
            style={[styles.toggleRow, { borderColor: colors.border, backgroundColor: colors.card }]}
            onPress={() => {
              Haptics.selectionAsync();
              setRequiredPhoto((v) => !v);
            }}
            activeOpacity={0.7}
          >
            <Text style={[styles.toggleLabel, { color: colors.foreground }]}>
              {isDefect ? "Required photo" : "Photo not needed"}
            </Text>
            <View
              style={[
                styles.checkbox,
                {
                  borderColor: (isDefect ? requiredPhoto : !requiredPhoto) ? colors.primary : colors.border,
                  backgroundColor: (isDefect ? requiredPhoto : !requiredPhoto) ? colors.primary : "transparent",
                },
              ]}
            >
              {(isDefect ? requiredPhoto : !requiredPhoto) && <Feather name="check" size={14} color={colors.primaryForeground} />}
            </View>
          </TouchableOpacity>

          {/* ── Photo ── */}
          <Text style={[labelStyle, { marginTop: 16 }]}>Photo</Text>
          {photoSrc ? (
            <View style={styles.photoPreviewWrap}>
              <Image source={photoSrc} style={[styles.photoPreview, { borderColor: colors.border }]} resizeMode="cover" />
              {isPendingUpload && (
                <View style={styles.photoPendingBadge}>
                  <Feather name="upload" size={11} color="#fff" />
                  <Text style={styles.photoPendingText}>Pending upload</Text>
                </View>
              )}
              <TouchableOpacity
                style={[styles.photoReplaceBtn, { borderColor: colors.border, backgroundColor: colors.card }]}
                onPress={pickPhoto}
                disabled={picking}
                activeOpacity={0.7}
                hitSlop={8}
              >
                <Feather name="refresh-cw" size={14} color={colors.mutedForeground} />
                <Text style={[styles.photoReplaceBtnText, { color: colors.mutedForeground }]}>Replace</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={[styles.photoPickerRow, { borderColor: colors.border, backgroundColor: colors.card }]}>
              <TouchableOpacity
                style={[styles.photoPickerBtn, { borderColor: colors.border }]}
                onPress={pickPhoto}
                disabled={picking}
                activeOpacity={0.7}
              >
                {picking ? (
                  <ActivityIndicator size="small" color={colors.mutedForeground} />
                ) : (
                  <Feather name="image" size={20} color={colors.mutedForeground} />
                )}
                <Text style={[styles.photoPickerBtnText, { color: colors.foreground }]}>Choose Photo</Text>
              </TouchableOpacity>
              {Platform.OS !== "web" && (
                <TouchableOpacity
                  style={[styles.photoPickerBtn, { borderColor: colors.border }]}
                  onPress={takePhoto}
                  disabled={picking}
                  activeOpacity={0.7}
                >
                  {picking ? (
                    <ActivityIndicator size="small" color={colors.primary} />
                  ) : (
                    <Feather name="camera" size={20} color={colors.primary} />
                  )}
                  <Text style={[styles.photoPickerBtnText, { color: colors.foreground }]}>Camera</Text>
                </TouchableOpacity>
              )}
            </View>
          )}

          <View style={styles.secondaryActions}>
            <TouchableOpacity
              style={[styles.secondaryBtn, { borderColor: colors.destructive }]}
              onPress={handleDelete}
            >
              <Feather name="trash-2" size={16} color={colors.destructive} />
              <Text style={[styles.secondaryBtnText, { color: colors.destructive }]}>Delete</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.secondaryBtn, { borderColor: colors.border }]}
              onPress={handleDuplicate}
            >
              <Feather name="copy" size={16} color={colors.foreground} />
              <Text style={[styles.secondaryBtnText, { color: colors.foreground }]}>Duplicate</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>

        <View
          style={[
            styles.footer,
            { paddingBottom: insets.bottom + 12, borderTopColor: colors.border },
          ]}
        >
          <TouchableOpacity
            onPress={handleSave}
            style={[styles.saveBtn, { backgroundColor: colors.primary }]}
          >
            <Text style={[styles.saveBtnText, { color: colors.primaryForeground }]}>Save Entry</Text>
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1, paddingTop: 8 },
  handle: { width: 36, height: 4, borderRadius: 2, alignSelf: "center", marginBottom: 12 },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingBottom: 16,
  },
  titleWrap: { flexDirection: "row", alignItems: "center", gap: 8 },
  typeDot: { width: 10, height: 10, borderRadius: 5 },
  sheetTitle: { fontSize: 18, fontFamily: "Inter_700Bold" },
  form: { paddingHorizontal: 20, gap: 8, paddingBottom: 24 },
  labelRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  descActions: { flexDirection: "row", alignItems: "center", gap: 6 },
  iconCircleBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  micBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  sparkleText: { fontSize: 15, lineHeight: 18 },
  recordingBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  recordingDot: { width: 8, height: 8, borderRadius: 4 },
  recordingText: { fontSize: 13, fontFamily: "Inter_500Medium" },
  voiceError: { fontSize: 12, fontFamily: "Inter_400Regular", marginTop: -4 },
  label: {
    fontSize: 12,
    fontFamily: "Inter_600SemiBold",
    textTransform: "uppercase",
    letterSpacing: 0.5,
    marginTop: 8,
  },
  input: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    fontFamily: "Inter_400Regular",
  },
  multiline: { minHeight: 72, textAlignVertical: "top" },
  toggleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 14,
    marginTop: 16,
  },
  toggleLabel: { fontSize: 15, fontFamily: "Inter_500Medium" },
  checkbox: {
    width: 24,
    height: 24,
    borderRadius: 6,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
  },
  photoPreviewWrap: { gap: 8 },
  photoPreview: {
    width: "100%",
    height: 200,
    borderRadius: 10,
    borderWidth: 1,
  },
  photoPendingBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    alignSelf: "flex-start",
    backgroundColor: "rgba(0,0,0,0.55)",
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
    marginTop: -4,
  },
  photoPendingText: {
    color: "#fff",
    fontSize: 11,
    fontFamily: "Inter_500Medium",
  },
  photoReplaceBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    alignSelf: "flex-start",
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  photoReplaceBtnText: { fontSize: 13, fontFamily: "Inter_500Medium" },
  photoPickerRow: {
    flexDirection: "row",
    borderWidth: 1,
    borderRadius: 10,
    overflow: "hidden",
  },
  photoPickerBtn: {
    flex: 1,
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 18,
    borderRightWidth: StyleSheet.hairlineWidth,
  },
  photoPickerBtnText: { fontSize: 13, fontFamily: "Inter_500Medium" },
  secondaryActions: { flexDirection: "row", gap: 10, marginTop: 20 },
  secondaryBtn: {
    flex: 1,
    flexDirection: "row",
    gap: 8,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderRadius: 8,
    paddingVertical: 12,
  },
  secondaryBtnText: { fontSize: 14, fontFamily: "Inter_600SemiBold" },
  footer: {
    paddingHorizontal: 20,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  saveBtn: { borderRadius: 10, paddingVertical: 15, alignItems: "center" },
  saveBtnText: { fontSize: 16, fontFamily: "Inter_700Bold" },
});
