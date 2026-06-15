import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  runOnJS,
  Easing,
} from "react-native-reanimated";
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
  const [required, setRequired] = useState(false);

  const descShortcuts = useDescriptionShortcuts();
  const locShortcuts = useLocationShortcuts();

  const voice = useVoiceTranscribe((text) => {
    setDescription((prev) => (prev.trim() ? `${prev.trim()} ${text}` : text));
  });

  const rewriter = useRewriteDescription((text) => setDescription(text));
  const hasPending = rewriter.pendingText !== null;
  const isBlocked = rewriter.isLoading || rewriter.isQueued || voice.isRecording || hasPending;

  const [isEditingRewrite, setIsEditingRewrite] = useState(false);
  const [editRewriteText, setEditRewriteText] = useState("");

  const cardOpacity = useSharedValue(0);
  const cardTranslateY = useSharedValue(10);

  const animatedCardStyle = useAnimatedStyle(() => ({
    opacity: cardOpacity.value,
    transform: [{ translateY: cardTranslateY.value }],
  }));

  const dismissCard = (onDone: () => void) => {
    cardOpacity.value = withTiming(0, { duration: 160, easing: Easing.out(Easing.ease) }, (finished) => {
      if (finished) runOnJS(onDone)();
    });
    cardTranslateY.value = withTiming(6, { duration: 160, easing: Easing.out(Easing.ease) });
  };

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
      setRequired(!!entry.is_required);
    }
  }, [entry]);

  useEffect(() => {
    if (visible) {
      refreshRecents();
    } else {
      rewriter.discard();
    }
  }, [visible]);

  useEffect(() => {
    if (hasPending) {
      cardOpacity.value = 0;
      cardTranslateY.value = 10;
      cardOpacity.value = withTiming(1, { duration: 240, easing: Easing.out(Easing.ease) });
      cardTranslateY.value = withTiming(0, { duration: 240, easing: Easing.out(Easing.ease) });
    } else {
      setIsEditingRewrite(false);
      setEditRewriteText("");
    }
  }, [hasPending]);

  const handleSave = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const trimmedCategory = category.trim();
    if (templateId && trimmedCategory) {
      recordRecentCategory(templateId, entryType, trimmedCategory);
    }
    onSave({
      category: trimmedCategory,
      description: description.trim(),
      location: location.trim(),
      looking: looking.trim(),
      is_required: required,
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
            {isDefect && (
              <View style={styles.descActions}>
                {/* Sparkle / AI rewrite button */}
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
            )}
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
          {hasPending && (
            <Animated.View style={[styles.previewCard, { backgroundColor: colors.card, borderColor: colors.primary }, animatedCardStyle]}>
              <View style={styles.previewHeader}>
                <Text style={[styles.previewLabel, { color: colors.primary }]}>✦ Suggested rewrite</Text>
                {!isEditingRewrite && (
                  <TouchableOpacity
                    onPress={() => {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                      setEditRewriteText(rewriter.pendingText ?? "");
                      setIsEditingRewrite(true);
                    }}
                    hitSlop={8}
                    activeOpacity={0.7}
                  >
                    <Text style={[styles.previewEditBtn, { color: colors.primary }]}>Edit</Text>
                  </TouchableOpacity>
                )}
              </View>
              {isEditingRewrite ? (
                <TextInput
                  value={editRewriteText}
                  onChangeText={setEditRewriteText}
                  style={[
                    styles.previewEditInput,
                    { borderColor: colors.primary, backgroundColor: colors.background, color: colors.foreground },
                  ]}
                  multiline
                  autoFocus
                  placeholderTextColor={colors.mutedForeground}
                />
              ) : (
                <Text style={[styles.previewText, { color: colors.foreground }]}>{rewriter.pendingText}</Text>
              )}
              <View style={styles.previewActions}>
                <TouchableOpacity
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                    const text = isEditingRewrite ? editRewriteText.trim() : undefined;
                    dismissCard(() => rewriter.accept(text));
                  }}
                  style={[styles.previewBtn, styles.previewBtnAccept, { backgroundColor: colors.primary }]}
                  activeOpacity={0.8}
                >
                  <Text style={[styles.previewBtnText, { color: colors.primaryForeground }]}>Use this</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                    if (isEditingRewrite) {
                      setIsEditingRewrite(false);
                      setEditRewriteText("");
                    } else {
                      dismissCard(() => rewriter.discard());
                    }
                  }}
                  style={[styles.previewBtn, styles.previewBtnDiscard, { borderColor: colors.border }]}
                  activeOpacity={0.8}
                >
                  <Text style={[styles.previewBtnText, { color: colors.mutedForeground }]}>
                    {isEditingRewrite ? "Cancel" : "Discard"}
                  </Text>
                </TouchableOpacity>
              </View>
            </Animated.View>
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

          <Text style={labelStyle}>Location</Text>
          <ShortcutInput
            value={location}
            onChangeText={setLocation}
            shortcuts={locShortcuts.shortcuts}
            activeCategory={category}
            placeholder="e.g. South Approach"
            placeholderTextColor={colors.mutedForeground}
          />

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
              setRequired((r) => !r);
            }}
            activeOpacity={0.7}
          >
            <Text style={[styles.toggleLabel, { color: colors.foreground }]}>Required photo</Text>
            <View
              style={[
                styles.checkbox,
                {
                  borderColor: required ? colors.primary : colors.border,
                  backgroundColor: required ? colors.primary : "transparent",
                },
              ]}
            >
              {required && <Feather name="check" size={14} color={colors.primaryForeground} />}
            </View>
          </TouchableOpacity>

          <View style={styles.secondaryActions}>
            <TouchableOpacity
              style={[styles.secondaryBtn, { borderColor: colors.border }]}
              onPress={handleDuplicate}
            >
              <Feather name="copy" size={16} color={colors.foreground} />
              <Text style={[styles.secondaryBtnText, { color: colors.foreground }]}>Duplicate</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.secondaryBtn, { borderColor: colors.destructive }]}
              onPress={handleDelete}
            >
              <Feather name="trash-2" size={16} color={colors.destructive} />
              <Text style={[styles.secondaryBtnText, { color: colors.destructive }]}>Delete</Text>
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
  previewCard: {
    borderWidth: 1.5,
    borderRadius: 10,
    padding: 14,
    gap: 10,
  },
  previewHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  previewLabel: {
    fontSize: 11,
    fontFamily: "Inter_600SemiBold",
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  previewEditBtn: {
    fontSize: 13,
    fontFamily: "Inter_600SemiBold",
  },
  previewText: {
    fontSize: 15,
    fontFamily: "Inter_400Regular",
    lineHeight: 22,
  },
  previewEditInput: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    fontFamily: "Inter_400Regular",
    lineHeight: 22,
    minHeight: 72,
    textAlignVertical: "top",
  },
  previewActions: { flexDirection: "row", gap: 8 },
  previewBtn: {
    flex: 1,
    borderRadius: 8,
    paddingVertical: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  previewBtnAccept: {},
  previewBtnDiscard: { borderWidth: 1 },
  previewBtnText: { fontSize: 14, fontFamily: "Inter_600SemiBold" },
});
