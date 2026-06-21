import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import React, { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useColors } from "@/hooks/useColors";
import { useDescriptionShortcuts, useLocationShortcuts } from "@/hooks/useShortcuts";
import { useAllCustomCategories } from "@/hooks/useCategories";
import { useRewritePrompt } from "@/hooks/useRewritePrompt";
import { useCameraLocations } from "@/hooks/useCameraLocations";
import { useCameraSettings } from "@/hooks/useCameraSettings";
import { DescriptionShortcut, LocationShortcut } from "@/lib/shortcutsDb";
import { CameraLocation, CameraLocationPhotoType } from "@/lib/cameraLocationsDb";
import { CustomCategory, clearAllRecentCategories } from "@/lib/categoriesDb";

type AnyShortcut = DescriptionShortcut | LocationShortcut;

interface EditState {
  kind: "description" | "location";
  id: string | null;
  text: string;
  category: string;
}

interface CatEditState {
  id: string | null;
  text: string;
  entryType: "inventory" | "defect";
}

interface CamLocEditState {
  id: string | null;
  label: string;
  photoType: CameraLocationPhotoType;
}

function emptyEdit(kind: "description" | "location"): EditState {
  return { kind, id: null, text: "", category: "" };
}

function emptyCatEdit(): CatEditState {
  return { id: null, text: "", entryType: "defect" };
}

export default function SettingsScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const topPad = Platform.OS === "web" ? 67 : insets.top;

  const desc = useDescriptionShortcuts();
  const loc = useLocationShortcuts();
  const customCats = useAllCustomCategories();
  const rewritePrompt = useRewritePrompt();
  const invLocs = useCameraLocations("inventory");
  const defLocs = useCameraLocations("defect");
  const camSettings = useCameraSettings();

  const [rewritePromptText, setRewritePromptText] = useState(rewritePrompt.prompt);

  React.useEffect(() => {
    setRewritePromptText(rewritePrompt.prompt);
  }, [rewritePrompt.prompt]);

  const [editing, setEditing] = useState<EditState | null>(null);
  const [catEditing, setCatEditing] = useState<CatEditState | null>(null);
  const [camLocEditing, setCamLocEditing] = useState<CamLocEditState | null>(null);
  const [showFeedback, setShowFeedback] = useState(false);
  const [fbType, setFbType] = useState<"bug" | "improvement">("improvement");
  const [fbMessage, setFbMessage] = useState("");
  const [fbSubmitting, setFbSubmitting] = useState(false);

  const handleFeedbackSubmit = async () => {
    const msg = fbMessage.trim();
    if (!msg) return;
    setFbSubmitting(true);
    try {
      const base = `https://${process.env.EXPO_PUBLIC_DOMAIN}`;
      const res = await fetch(`${base}/api/feedback`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: fbType, message: msg, platform: "mobile" }),
      });
      if (!res.ok) throw new Error("Server error");
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setFbMessage("");
      setFbType("improvement");
      setShowFeedback(false);
      Alert.alert("Feedback sent", "Thanks! Your feedback has been recorded.");
    } catch {
      Alert.alert("Failed to send", "Could not submit feedback right now. Please try again when you have a connection.");
    } finally {
      setFbSubmitting(false);
    }
  };

  const openAdd = (kind: "description" | "location") => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setEditing(emptyEdit(kind));
  };

  const openEdit = (kind: "description" | "location", item: AnyShortcut) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setEditing({ kind, id: item.id, text: item.text, category: item.category ?? "" });
  };

  const handleSave = () => {
    if (!editing) return;
    const text = editing.text.trim();
    if (!text) {
      Alert.alert("Required", "Shortcut text cannot be empty.");
      return;
    }
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    const cat = editing.category.trim() || null;
    if (editing.kind === "description") {
      if (editing.id) desc.update(editing.id, text, cat);
      else desc.add(text, cat);
    } else {
      if (editing.id) loc.update(editing.id, text, cat);
      else loc.add(text, cat);
    }
    setEditing(null);
  };

  const handleDelete = (kind: "description" | "location", id: string) => {
    Alert.alert("Delete shortcut", "Remove this shortcut?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: () => {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
          if (kind === "description") desc.remove(id);
          else loc.remove(id);
        },
      },
    ]);
  };

  const openCatAdd = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setCatEditing(emptyCatEdit());
  };

  const openCatEdit = (item: CustomCategory) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setCatEditing({
      id: item.id,
      text: item.text,
      entryType: item.entry_type as "inventory" | "defect",
    });
  };

  const handleCatSave = () => {
    if (!catEditing) return;
    const text = catEditing.text.trim();
    if (!text) {
      Alert.alert("Required", "Category name cannot be empty.");
      return;
    }
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    if (catEditing.id) {
      customCats.update(catEditing.id, text, catEditing.entryType);
    } else {
      customCats.add(text, catEditing.entryType);
    }
    setCatEditing(null);
  };

  const handleCatDelete = (id: string) => {
    Alert.alert("Delete category", "Remove this custom category?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: () => {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
          customCats.remove(id);
        },
      },
    ]);
  };

  const handleCamLocSave = () => {
    if (!camLocEditing) return;
    const label = camLocEditing.label.trim();
    if (!label) {
      Alert.alert("Required", "Chip label cannot be empty.");
      return;
    }
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    const locs = camLocEditing.photoType === "defect" ? defLocs : invLocs;
    if (camLocEditing.id) {
      locs.update(camLocEditing.id, label);
    } else {
      locs.add(label);
    }
    setCamLocEditing(null);
  };

  const handleCamLocDelete = (id: string, photoType: CameraLocationPhotoType) => {
    Alert.alert("Remove chip", "Remove this location chip from the camera screen?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Remove",
        style: "destructive",
        onPress: () => {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
          const locs = photoType === "defect" ? defLocs : invLocs;
          locs.remove(id);
        },
      },
    ]);
  };

  const inputBase = {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    fontFamily: "Inter_400Regular",
    borderColor: colors.border,
    backgroundColor: colors.card,
    color: colors.foreground,
  } as const;

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <View
        style={[
          styles.header,
          { paddingTop: topPad + 12, backgroundColor: colors.background, borderBottomColor: colors.border },
        ]}
      >
        <Text style={[styles.title, { color: colors.foreground }]}>Settings</Text>
      </View>

      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}>
        {/* ── Camera Settings ───────────────────────────────── */}
        <View style={styles.section}>
          <Text style={[styles.sectionLabel, { color: colors.foreground }]}>Camera</Text>
          <Text style={[styles.sectionHint, { color: colors.mutedForeground }]}>
            These settings are applied at capture time on this device.
          </Text>

          {/* Date stamp toggle */}
          <View style={[styles.settingRow, { borderColor: colors.border, backgroundColor: colors.card }]}>
            <View style={{ flex: 1, gap: 3 }}>
              <Text style={[styles.settingRowTitle, { color: colors.foreground }]}>Date Stamp</Text>
              <Text style={[styles.settingRowHint, { color: colors.mutedForeground }]}>
                Burns the capture date and time into the photo (bottom-right, orange).
              </Text>
            </View>
            <Switch
              value={camSettings.settings.dateStamp}
              onValueChange={(v) => { Haptics.selectionAsync(); camSettings.update({ dateStamp: v }); }}
              trackColor={{ false: colors.muted, true: colors.primary }}
              thumbColor="#fff"
            />
          </View>

          {/* Image ratio */}
          <Text style={[styles.settingGroupLabel, { color: colors.mutedForeground }]}>IMAGE RATIO</Text>
          <View style={styles.chipGrid}>
            {(["4:3", "16:9", "1:1", "3:2"] as const).map((ratio) => {
              const active = camSettings.settings.imageRatio === ratio;
              return (
                <TouchableOpacity
                  key={ratio}
                  onPress={() => { Haptics.selectionAsync(); camSettings.update({ imageRatio: ratio }); }}
                  style={[
                    styles.settingChip,
                    {
                      borderColor: active ? colors.primary : colors.border,
                      backgroundColor: active ? colors.primary + "20" : colors.card,
                    },
                  ]}
                  activeOpacity={0.7}
                >
                  <Text style={[styles.settingChipText, { color: active ? colors.primary : colors.foreground, fontFamily: active ? "Inter_700Bold" : "Inter_500Medium" }]}>
                    {ratio}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* Image size */}
          <Text style={[styles.settingGroupLabel, { color: colors.mutedForeground }]}>IMAGE SIZE</Text>
          <View style={styles.chipGrid}>
            {(
              [
                { key: "original", label: "Original" },
                { key: "large", label: "Large  2048px" },
                { key: "medium", label: "Medium  1024px" },
                { key: "small", label: "Small  640px" },
              ] as const
            ).map(({ key, label }) => {
              const active = camSettings.settings.imageSize === key;
              return (
                <TouchableOpacity
                  key={key}
                  onPress={() => { Haptics.selectionAsync(); camSettings.update({ imageSize: key }); }}
                  style={[
                    styles.settingChip,
                    {
                      borderColor: active ? colors.primary : colors.border,
                      backgroundColor: active ? colors.primary + "20" : colors.card,
                    },
                  ]}
                  activeOpacity={0.7}
                >
                  <Text style={[styles.settingChipText, { color: active ? colors.primary : colors.foreground, fontFamily: active ? "Inter_700Bold" : "Inter_500Medium" }]}>
                    {label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* ── AI Rewrite Prompt ─────────────────────────────── */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={[styles.sectionLabel, { color: colors.foreground }]}>AI Rewrite Prompt</Text>
            {rewritePrompt.saved && (
              <View style={[styles.savedBadge, { backgroundColor: "#22c55e18" }]}>
                <Text style={{ fontSize: 12, fontFamily: "Inter_600SemiBold", color: "#16a34a" }}>Saved ✓</Text>
              </View>
            )}
          </View>

          <Text style={[styles.sectionHint, { color: colors.mutedForeground }]}>
            Instructions sent to the AI when you tap ✦ next to a defect description. The AI sees the description, location, and looking direction.
          </Text>

          <TextInput
            style={[
              inputBase,
              { minHeight: 100, textAlignVertical: "top" },
            ]}
            value={rewritePromptText}
            onChangeText={setRewritePromptText}
            multiline
            numberOfLines={5}
            placeholderTextColor={colors.mutedForeground}
          />

          <TouchableOpacity
            onPress={() => {
              Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
              rewritePrompt.save(rewritePromptText);
            }}
            style={[styles.promptSaveBtn, { backgroundColor: colors.primary }]}
            activeOpacity={0.8}
          >
            <Text style={[styles.promptSaveBtnText, { color: colors.primaryForeground }]}>Save Prompt</Text>
          </TouchableOpacity>
        </View>

        {/* ── Custom Categories ─────────────────────────────── */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <View style={styles.sectionTitleRow}>
              <Text style={[styles.sectionLabel, { color: colors.foreground }]}>Custom Categories</Text>
              <View style={[styles.countBadge, { backgroundColor: colors.muted }]}>
                <Text style={[styles.countText, { color: colors.mutedForeground }]}>
                  {customCats.categories.length}
                </Text>
              </View>
            </View>
            <TouchableOpacity
              onPress={openCatAdd}
              style={[styles.addBtn, { backgroundColor: colors.primary }]}
            >
              <Feather name="plus" size={16} color={colors.primaryForeground} />
              <Text style={[styles.addBtnText, { color: colors.primaryForeground }]}>Add</Text>
            </TouchableOpacity>
          </View>

          <Text style={[styles.sectionHint, { color: colors.mutedForeground }]}>
            Extra categories that appear at the bottom of the category picker for all logs. These should only be used when no standard template category fits.
          </Text>

          <TouchableOpacity
            onPress={() => {
              Alert.alert(
                "Clear category history",
                "This will remove all recently used categories from the picker across all templates and entry types.",
                [
                  { text: "Cancel", style: "cancel" },
                  {
                    text: "Clear all",
                    style: "destructive",
                    onPress: () => {
                      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
                      clearAllRecentCategories();
                    },
                  },
                ]
              );
            }}
            style={[styles.clearRecentsBtn, { borderColor: colors.border, backgroundColor: colors.card }]}
            activeOpacity={0.7}
          >
            <Feather name="clock" size={15} color={colors.mutedForeground} />
            <Text style={[styles.clearRecentsBtnText, { color: colors.mutedForeground }]}>
              Clear all recent category history
            </Text>
          </TouchableOpacity>

          {customCats.categories.length === 0 ? (
            <View style={[styles.empty, { borderColor: colors.border }]}>
              <Feather name="tag" size={22} color={colors.mutedForeground} />
              <Text style={[styles.emptyText, { color: colors.mutedForeground }]}>No custom categories yet</Text>
            </View>
          ) : (
            <View style={[styles.list, { borderColor: colors.border }]}>
              {customCats.categories.map((item, idx) => (
                <View
                  key={item.id}
                  style={[
                    styles.row,
                    { borderColor: colors.border, backgroundColor: colors.card },
                    idx < customCats.categories.length - 1 && styles.rowBorder,
                  ]}
                >
                  <TouchableOpacity
                    style={styles.rowContent}
                    onPress={() => openCatEdit(item)}
                    activeOpacity={0.7}
                  >
                    <Text style={[styles.rowText, { color: colors.foreground }]} numberOfLines={1}>
                      {item.text}
                    </Text>
                    <View
                      style={[
                        styles.catBadge,
                        {
                          backgroundColor:
                            item.entry_type === "defect"
                              ? "#f59e0b22"
                              : colors.primary + "22",
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.catText,
                          {
                            color:
                              item.entry_type === "defect" ? "#d97706" : colors.primary,
                          },
                        ]}
                      >
                        {item.entry_type === "defect" ? "Defect" : "Inventory"}
                      </Text>
                    </View>
                  </TouchableOpacity>

                  <View style={styles.rowActions}>
                    <TouchableOpacity
                      onPress={() => openCatEdit(item)}
                      style={styles.iconBtn}
                      hitSlop={8}
                    >
                      <Feather name="edit-2" size={16} color={colors.mutedForeground} />
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => handleCatDelete(item.id)}
                      style={styles.iconBtn}
                      hitSlop={8}
                    >
                      <Feather name="trash-2" size={16} color={colors.destructive} />
                    </TouchableOpacity>
                  </View>
                </View>
              ))}
            </View>
          )}
        </View>

        {/* ── Inventory Location Chips ──────────────────────── */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <View style={styles.sectionTitleRow}>
              <Text style={[styles.sectionLabel, { color: colors.foreground }]}>Inventory Photo Locations</Text>
              <View style={[styles.countBadge, { backgroundColor: colors.muted }]}>
                <Text style={[styles.countText, { color: colors.mutedForeground }]}>
                  {invLocs.locations.length}
                </Text>
              </View>
            </View>
            <TouchableOpacity
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                setCamLocEditing({ id: null, label: "", photoType: "inventory" });
              }}
              style={[styles.addBtn, { backgroundColor: colors.primary }]}
            >
              <Feather name="plus" size={16} color={colors.primaryForeground} />
              <Text style={[styles.addBtnText, { color: colors.primaryForeground }]}>Add</Text>
            </TouchableOpacity>
          </View>

          <Text style={[styles.sectionHint, { color: colors.mutedForeground }]}>
            These location chips appear in the camera when taking inventory entry photos. Use the arrows to reorder.
          </Text>

          {invLocs.locations.length === 0 ? (
            <View style={[styles.empty, { borderColor: colors.border }]}>
              <Feather name="camera" size={22} color={colors.mutedForeground} />
              <Text style={[styles.emptyText, { color: colors.mutedForeground }]}>No inventory location chips yet</Text>
            </View>
          ) : (
            <View style={[styles.list, { borderColor: colors.border }]}>
              {invLocs.locations.map((item, idx) => (
                <View
                  key={item.id}
                  style={[
                    styles.row,
                    { borderColor: colors.border, backgroundColor: colors.card },
                    idx < invLocs.locations.length - 1 && styles.rowBorder,
                  ]}
                >
                  <View style={styles.camLocReorder}>
                    <TouchableOpacity
                      onPress={() => { Haptics.selectionAsync(); invLocs.moveUp(item.id); }}
                      hitSlop={6}
                      disabled={idx === 0}
                      style={{ opacity: idx === 0 ? 0.25 : 1 }}
                    >
                      <Feather name="chevron-up" size={16} color={colors.mutedForeground} />
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => { Haptics.selectionAsync(); invLocs.moveDown(item.id); }}
                      hitSlop={6}
                      disabled={idx === invLocs.locations.length - 1}
                      style={{ opacity: idx === invLocs.locations.length - 1 ? 0.25 : 1 }}
                    >
                      <Feather name="chevron-down" size={16} color={colors.mutedForeground} />
                    </TouchableOpacity>
                  </View>
                  <TouchableOpacity
                    style={styles.rowContent}
                    onPress={() => {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                      setCamLocEditing({ id: item.id, label: item.label, photoType: "inventory" });
                    }}
                    activeOpacity={0.7}
                  >
                    <Text style={[styles.rowText, { color: colors.foreground }]} numberOfLines={1}>
                      {item.label}
                    </Text>
                  </TouchableOpacity>
                  <View style={styles.rowActions}>
                    <TouchableOpacity
                      onPress={() => {
                        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                        setCamLocEditing({ id: item.id, label: item.label, photoType: "inventory" });
                      }}
                      style={styles.iconBtn}
                      hitSlop={8}
                    >
                      <Feather name="edit-2" size={16} color={colors.mutedForeground} />
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => handleCamLocDelete(item.id, "inventory")}
                      style={styles.iconBtn}
                      hitSlop={8}
                    >
                      <Feather name="trash-2" size={16} color={colors.destructive} />
                    </TouchableOpacity>
                  </View>
                </View>
              ))}
            </View>
          )}
        </View>

        {/* ── Defect Location Chips ─────────────────────────── */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <View style={styles.sectionTitleRow}>
              <Text style={[styles.sectionLabel, { color: colors.foreground }]}>Defect Photo Locations</Text>
              <View style={[styles.countBadge, { backgroundColor: colors.muted }]}>
                <Text style={[styles.countText, { color: colors.mutedForeground }]}>
                  {defLocs.locations.length}
                </Text>
              </View>
            </View>
            <TouchableOpacity
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                setCamLocEditing({ id: null, label: "", photoType: "defect" });
              }}
              style={[styles.addBtn, { backgroundColor: colors.primary }]}
            >
              <Feather name="plus" size={16} color={colors.primaryForeground} />
              <Text style={[styles.addBtnText, { color: colors.primaryForeground }]}>Add</Text>
            </TouchableOpacity>
          </View>

          <Text style={[styles.sectionHint, { color: colors.mutedForeground }]}>
            These location chips appear in the camera when taking defect photos. Use the arrows to reorder.
          </Text>

          {defLocs.locations.length === 0 ? (
            <View style={[styles.empty, { borderColor: colors.border }]}>
              <Feather name="camera" size={22} color={colors.mutedForeground} />
              <Text style={[styles.emptyText, { color: colors.mutedForeground }]}>No defect location chips yet</Text>
            </View>
          ) : (
            <View style={[styles.list, { borderColor: colors.border }]}>
              {defLocs.locations.map((item, idx) => (
                <View
                  key={item.id}
                  style={[
                    styles.row,
                    { borderColor: colors.border, backgroundColor: colors.card },
                    idx < defLocs.locations.length - 1 && styles.rowBorder,
                  ]}
                >
                  <View style={styles.camLocReorder}>
                    <TouchableOpacity
                      onPress={() => { Haptics.selectionAsync(); defLocs.moveUp(item.id); }}
                      hitSlop={6}
                      disabled={idx === 0}
                      style={{ opacity: idx === 0 ? 0.25 : 1 }}
                    >
                      <Feather name="chevron-up" size={16} color={colors.mutedForeground} />
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => { Haptics.selectionAsync(); defLocs.moveDown(item.id); }}
                      hitSlop={6}
                      disabled={idx === defLocs.locations.length - 1}
                      style={{ opacity: idx === defLocs.locations.length - 1 ? 0.25 : 1 }}
                    >
                      <Feather name="chevron-down" size={16} color={colors.mutedForeground} />
                    </TouchableOpacity>
                  </View>
                  <TouchableOpacity
                    style={styles.rowContent}
                    onPress={() => {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                      setCamLocEditing({ id: item.id, label: item.label, photoType: "defect" });
                    }}
                    activeOpacity={0.7}
                  >
                    <Text style={[styles.rowText, { color: colors.foreground }]} numberOfLines={1}>
                      {item.label}
                    </Text>
                  </TouchableOpacity>
                  <View style={styles.rowActions}>
                    <TouchableOpacity
                      onPress={() => {
                        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                        setCamLocEditing({ id: item.id, label: item.label, photoType: "defect" });
                      }}
                      style={styles.iconBtn}
                      hitSlop={8}
                    >
                      <Feather name="edit-2" size={16} color={colors.mutedForeground} />
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => handleCamLocDelete(item.id, "defect")}
                      style={styles.iconBtn}
                      hitSlop={8}
                    >
                      <Feather name="trash-2" size={16} color={colors.destructive} />
                    </TouchableOpacity>
                  </View>
                </View>
              ))}
            </View>
          )}
        </View>

        {/* ── Description & Location Shortcuts ─────────────── */}
        <ShortcutSection
          label="Description Shortcuts"
          hint="Tap while typing a description to auto-fill. Category-tagged shortcuts surface first when a matching category is active."
          items={desc.shortcuts}
          onAdd={() => openAdd("description")}
          onEdit={(item) => openEdit("description", item)}
          onDelete={(id) => handleDelete("description", id)}
          colors={colors}
        />

        <ShortcutSection
          label="Location Shortcuts"
          hint="Tap while typing a location to auto-fill. Deck shortcuts include span and lane variants — add your own to match the structure."
          items={loc.shortcuts}
          onAdd={() => openAdd("location")}
          onEdit={(item) => openEdit("location", item)}
          onDelete={(id) => handleDelete("location", id)}
          colors={colors}
        />

        {/* ── Feedback ─────────────────────────────────────── */}
        <View style={[styles.section, { paddingBottom: 8 }]}>
          <Text style={[styles.sectionLabel, { color: colors.foreground }]}>Send Feedback</Text>
          <Text style={[styles.sectionHint, { color: colors.mutedForeground }]}>
            Report a bug or suggest an improvement to the app.
          </Text>
          <TouchableOpacity
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              setShowFeedback(true);
            }}
            style={[styles.feedbackBtn, { backgroundColor: colors.primary }]}
            activeOpacity={0.8}
          >
            <Feather name="message-square" size={16} color={colors.primaryForeground} />
            <Text style={[styles.feedbackBtnText, { color: colors.primaryForeground }]}>
              Open Feedback Form
            </Text>
          </TouchableOpacity>
        </View>
      </ScrollView>

      {/* ── Shortcut edit modal ───────────────────────────── */}
      <Modal
        visible={!!editing}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setEditing(null)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={[styles.sheet, { backgroundColor: colors.background }]}
        >
          <View style={[styles.handle, { backgroundColor: colors.border }]} />

          <View style={styles.sheetHeader}>
            <Text style={[styles.sheetTitle, { color: colors.foreground }]}>
              {editing?.id ? "Edit Shortcut" : "New Shortcut"}
            </Text>
            <TouchableOpacity onPress={() => setEditing(null)} hitSlop={12}>
              <Feather name="x" size={22} color={colors.mutedForeground} />
            </TouchableOpacity>
          </View>

          <ScrollView
            contentContainerStyle={styles.sheetForm}
            keyboardShouldPersistTaps="handled"
          >
            <Text style={[styles.label, { color: colors.mutedForeground }]}>Shortcut text</Text>
            <TextInput
              style={inputBase}
              value={editing?.text ?? ""}
              onChangeText={(t) => setEditing((e) => e && { ...e, text: t })}
              placeholder={
                editing?.kind === "location"
                  ? "e.g. Top of deck, Span 3, Lane 2"
                  : "e.g. Active corrosion with section loss"
              }
              placeholderTextColor={colors.mutedForeground}
              autoFocus
              multiline={editing?.kind === "description"}
              numberOfLines={editing?.kind === "description" ? 3 : 1}
            />

            <Text style={[styles.label, { color: colors.mutedForeground }]}>
              Category <Text style={{ fontFamily: "Inter_400Regular", textTransform: "none" }}>(optional)</Text>
            </Text>
            <TextInput
              style={inputBase}
              value={editing?.category ?? ""}
              onChangeText={(t) => setEditing((e) => e && { ...e, category: t })}
              placeholder={
                editing?.kind === "location" ? "e.g. Deck, Bearings, Abutment" : "e.g. Deck and Joints"
              }
              placeholderTextColor={colors.mutedForeground}
            />
            <Text style={[styles.hint, { color: colors.mutedForeground }]}>
              When an entry with this category is open, this shortcut will appear first in the chip list.
            </Text>
          </ScrollView>

          <View
            style={[
              styles.sheetFooter,
              { paddingBottom: insets.bottom + 12, borderTopColor: colors.border },
            ]}
          >
            <TouchableOpacity
              onPress={handleSave}
              style={[styles.saveBtn, { backgroundColor: colors.primary }]}
            >
              <Text style={[styles.saveBtnText, { color: colors.primaryForeground }]}>
                Save Shortcut
              </Text>
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* ── Custom category edit modal ────────────────────── */}
      <Modal
        visible={!!catEditing}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setCatEditing(null)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={[styles.sheet, { backgroundColor: colors.background }]}
        >
          <View style={[styles.handle, { backgroundColor: colors.border }]} />

          <View style={styles.sheetHeader}>
            <Text style={[styles.sheetTitle, { color: colors.foreground }]}>
              {catEditing?.id ? "Edit Category" : "New Category"}
            </Text>
            <TouchableOpacity onPress={() => setCatEditing(null)} hitSlop={12}>
              <Feather name="x" size={22} color={colors.mutedForeground} />
            </TouchableOpacity>
          </View>

          <ScrollView
            contentContainerStyle={styles.sheetForm}
            keyboardShouldPersistTaps="handled"
          >
            <Text style={[styles.label, { color: colors.mutedForeground }]}>Category name</Text>
            <TextInput
              style={inputBase}
              value={catEditing?.text ?? ""}
              onChangeText={(t) => setCatEditing((e) => e && { ...e, text: t })}
              placeholder="e.g. Abutment Walls"
              placeholderTextColor={colors.mutedForeground}
              autoFocus
            />

            <Text style={[styles.label, { color: colors.mutedForeground }]}>Entry type</Text>
            <View style={styles.typeRow}>
              {(["inventory", "defect"] as const).map((t) => {
                const active = catEditing?.entryType === t;
                return (
                  <TouchableOpacity
                    key={t}
                    onPress={() => {
                      Haptics.selectionAsync();
                      setCatEditing((e) => e && { ...e, entryType: t });
                    }}
                    activeOpacity={0.7}
                    style={[
                      styles.typeBtn,
                      {
                        borderColor: active ? colors.primary : colors.border,
                        backgroundColor: active ? colors.primary + "18" : colors.card,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.typeBtnText,
                        { color: active ? colors.primary : colors.mutedForeground },
                      ]}
                    >
                      {t === "inventory" ? "Inventory" : "Defect"}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            <Text style={[styles.hint, { color: colors.mutedForeground }]}>
              This category will appear at the bottom of the category picker for all {catEditing?.entryType ?? "defect"} entries, below standard template categories.
            </Text>
          </ScrollView>

          <View
            style={[
              styles.sheetFooter,
              { paddingBottom: insets.bottom + 12, borderTopColor: colors.border },
            ]}
          >
            <TouchableOpacity
              onPress={handleCatSave}
              style={[styles.saveBtn, { backgroundColor: colors.primary }]}
            >
              <Text style={[styles.saveBtnText, { color: colors.primaryForeground }]}>
                Save Category
              </Text>
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* ── Camera location chip edit modal ──────────────── */}
      <Modal
        visible={!!camLocEditing}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setCamLocEditing(null)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={[styles.sheet, { backgroundColor: colors.background }]}
        >
          <View style={[styles.handle, { backgroundColor: colors.border }]} />

          <View style={styles.sheetHeader}>
            <Text style={[styles.sheetTitle, { color: colors.foreground }]}>
              {camLocEditing?.id
                ? `Edit ${camLocEditing.photoType === "defect" ? "Defect" : "Inventory"} Chip`
                : `New ${camLocEditing?.photoType === "defect" ? "Defect" : "Inventory"} Location Chip`}
            </Text>
            <TouchableOpacity onPress={() => setCamLocEditing(null)} hitSlop={12}>
              <Feather name="x" size={22} color={colors.mutedForeground} />
            </TouchableOpacity>
          </View>

          <ScrollView
            contentContainerStyle={styles.sheetForm}
            keyboardShouldPersistTaps="handled"
          >
            <Text style={[styles.label, { color: colors.mutedForeground }]}>Chip label</Text>
            <TextInput
              style={inputBase}
              value={camLocEditing?.label ?? ""}
              onChangeText={(t) => setCamLocEditing((e) => e && { ...e, label: t })}
              placeholder="e.g. Under Deck, Pier Cap, Wingwall"
              placeholderTextColor={colors.mutedForeground}
              autoFocus
            />
            <Text style={[styles.hint, { color: colors.mutedForeground }]}>
              This label appears as a selectable chip at the bottom of the camera screen. The selected chip is saved with the photo and applied to the entry's location field.
            </Text>
          </ScrollView>

          <View
            style={[
              styles.sheetFooter,
              { paddingBottom: insets.bottom + 12, borderTopColor: colors.border },
            ]}
          >
            <TouchableOpacity
              onPress={handleCamLocSave}
              style={[styles.saveBtn, { backgroundColor: colors.primary }]}
            >
              <Text style={[styles.saveBtnText, { color: colors.primaryForeground }]}>
                Save Chip
              </Text>
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* ── Feedback modal ────────────────────────────────── */}
      <Modal
        visible={showFeedback}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => { if (!fbSubmitting) setShowFeedback(false); }}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={[styles.sheet, { backgroundColor: colors.background }]}
        >
          <View style={[styles.handle, { backgroundColor: colors.border }]} />

          <View style={styles.sheetHeader}>
            <Text style={[styles.sheetTitle, { color: colors.foreground }]}>Send Feedback</Text>
            <TouchableOpacity onPress={() => { if (!fbSubmitting) setShowFeedback(false); }} hitSlop={12}>
              <Feather name="x" size={22} color={colors.mutedForeground} />
            </TouchableOpacity>
          </View>

          <ScrollView contentContainerStyle={styles.sheetForm} keyboardShouldPersistTaps="handled">
            <Text style={[styles.label, { color: colors.mutedForeground }]}>Type</Text>
            <View style={styles.typeRow}>
              {([
                { value: "improvement", icon: "zap", label: "Suggestion" },
                { value: "bug", icon: "alert-triangle", label: "Bug Report" },
              ] as const).map(({ value, icon, label }) => {
                const active = fbType === value;
                return (
                  <TouchableOpacity
                    key={value}
                    onPress={() => { Haptics.selectionAsync(); setFbType(value); }}
                    activeOpacity={0.7}
                    style={[
                      styles.typeBtn,
                      {
                        borderColor: active ? colors.primary : colors.border,
                        backgroundColor: active ? colors.primary + "18" : colors.card,
                        flexDirection: "row",
                        gap: 6,
                        alignItems: "center",
                      },
                    ]}
                  >
                    <Feather name={icon} size={14} color={active ? colors.primary : colors.mutedForeground} />
                    <Text style={[styles.typeBtnText, { color: active ? colors.primary : colors.mutedForeground }]}>
                      {label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <Text style={[styles.label, { color: colors.mutedForeground }]}>
              {fbType === "bug" ? "Describe what happened" : "Describe your idea"}
            </Text>
            <TextInput
              style={[inputBase, { minHeight: 120, textAlignVertical: "top" }]}
              value={fbMessage}
              onChangeText={setFbMessage}
              multiline
              numberOfLines={5}
              placeholder={
                fbType === "bug"
                  ? "What were you doing? What went wrong? What did you expect?"
                  : "What would make the app better for you?"
              }
              placeholderTextColor={colors.mutedForeground}
            />
          </ScrollView>

          <View style={[styles.sheetFooter, { paddingBottom: insets.bottom + 12, borderTopColor: colors.border }]}>
            <TouchableOpacity
              onPress={handleFeedbackSubmit}
              disabled={!fbMessage.trim() || fbSubmitting}
              style={[
                styles.saveBtn,
                { backgroundColor: colors.primary, opacity: !fbMessage.trim() || fbSubmitting ? 0.5 : 1, flexDirection: "row", gap: 8, justifyContent: "center" },
              ]}
            >
              {fbSubmitting ? (
                <ActivityIndicator size="small" color={colors.primaryForeground} />
              ) : (
                <Feather name="send" size={16} color={colors.primaryForeground} />
              )}
              <Text style={[styles.saveBtnText, { color: colors.primaryForeground }]}>
                {fbSubmitting ? "Sending…" : "Send Feedback"}
              </Text>
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

interface SectionProps {
  label: string;
  hint: string;
  items: AnyShortcut[];
  onAdd: () => void;
  onEdit: (item: AnyShortcut) => void;
  onDelete: (id: string) => void;
  colors: ReturnType<typeof useColors>;
}

function ShortcutSection({ label, hint, items, onAdd, onEdit, onDelete, colors }: SectionProps) {
  return (
    <View style={styles.section}>
      <View style={styles.sectionHeader}>
        <View style={styles.sectionTitleRow}>
          <Text style={[styles.sectionLabel, { color: colors.foreground }]}>{label}</Text>
          <View style={[styles.countBadge, { backgroundColor: colors.muted }]}>
            <Text style={[styles.countText, { color: colors.mutedForeground }]}>{items.length}</Text>
          </View>
        </View>
        <TouchableOpacity
          onPress={onAdd}
          style={[styles.addBtn, { backgroundColor: colors.primary }]}
        >
          <Feather name="plus" size={16} color={colors.primaryForeground} />
          <Text style={[styles.addBtnText, { color: colors.primaryForeground }]}>Add</Text>
        </TouchableOpacity>
      </View>

      <Text style={[styles.sectionHint, { color: colors.mutedForeground }]}>{hint}</Text>

      {items.length === 0 ? (
        <View style={[styles.empty, { borderColor: colors.border }]}>
          <Feather name="zap" size={22} color={colors.mutedForeground} />
          <Text style={[styles.emptyText, { color: colors.mutedForeground }]}>No shortcuts yet</Text>
        </View>
      ) : (
        <View style={[styles.list, { borderColor: colors.border }]}>
          {items.map((item, idx) => (
            <View
              key={item.id}
              style={[
                styles.row,
                { borderColor: colors.border },
                idx < items.length - 1 && styles.rowBorder,
                { backgroundColor: colors.card },
              ]}
            >
              <TouchableOpacity
                style={styles.rowContent}
                onPress={() => onEdit(item)}
                activeOpacity={0.7}
              >
                <Text style={[styles.rowText, { color: colors.foreground }]} numberOfLines={2}>
                  {item.text}
                </Text>
                {item.category ? (
                  <View style={[styles.catBadge, { backgroundColor: colors.muted }]}>
                    <Text style={[styles.catText, { color: colors.mutedForeground }]} numberOfLines={1}>
                      {item.category}
                    </Text>
                  </View>
                ) : null}
              </TouchableOpacity>

              <View style={styles.rowActions}>
                <TouchableOpacity
                  onPress={() => onEdit(item)}
                  style={styles.iconBtn}
                  hitSlop={8}
                >
                  <Feather name="edit-2" size={16} color={colors.mutedForeground} />
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => onDelete(item.id)}
                  style={styles.iconBtn}
                  hitSlop={8}
                >
                  <Feather name="trash-2" size={16} color={colors.destructive} />
                </TouchableOpacity>
              </View>
            </View>
          ))}
        </View>
      )}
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
  section: { paddingHorizontal: 20, paddingTop: 28 },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 6,
  },
  sectionTitleRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  sectionLabel: { fontSize: 17, fontFamily: "Inter_700Bold" },
  countBadge: {
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  countText: { fontSize: 12, fontFamily: "Inter_600SemiBold" },
  addBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
  },
  addBtnText: { fontSize: 14, fontFamily: "Inter_600SemiBold" },
  sectionHint: {
    fontSize: 13,
    fontFamily: "Inter_400Regular",
    lineHeight: 19,
    marginBottom: 14,
  },
  empty: {
    borderWidth: 1,
    borderRadius: 10,
    borderStyle: "dashed",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 28,
  },
  emptyText: { fontSize: 14, fontFamily: "Inter_400Regular" },
  list: {
    borderWidth: 1,
    borderRadius: 10,
    overflow: "hidden",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 8,
  },
  rowBorder: { borderBottomWidth: StyleSheet.hairlineWidth },
  rowContent: { flex: 1, gap: 4 },
  rowText: { fontSize: 14, fontFamily: "Inter_500Medium", lineHeight: 20 },
  catBadge: {
    alignSelf: "flex-start",
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  catText: { fontSize: 11, fontFamily: "Inter_600SemiBold" },
  rowActions: { flexDirection: "row", gap: 4 },
  iconBtn: { padding: 6 },
  camLocReorder: { flexDirection: "column", gap: 2, alignItems: "center", paddingHorizontal: 2 },

  typeRow: { flexDirection: "row", gap: 10 },
  typeBtn: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 8,
    paddingVertical: 12,
    alignItems: "center",
  },
  typeBtnText: { fontSize: 15, fontFamily: "Inter_600SemiBold" },

  clearRecentsBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 11,
    marginBottom: 14,
  },
  clearRecentsBtnText: {
    fontSize: 14,
    fontFamily: "Inter_500Medium",
  },
  settingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 4,
  },
  settingRowTitle: { fontSize: 15, fontFamily: "Inter_500Medium" },
  settingRowHint: { fontSize: 12, fontFamily: "Inter_400Regular", lineHeight: 17 },
  settingGroupLabel: {
    fontSize: 11,
    fontFamily: "Inter_600SemiBold",
    letterSpacing: 0.7,
    textTransform: "uppercase",
    marginTop: 14,
    marginBottom: 8,
  },
  chipGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  settingChip: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  settingChipText: { fontSize: 14 },
  savedBadge: { borderRadius: 8, paddingHorizontal: 10, paddingVertical: 4 },
  promptSaveBtn: {
    borderRadius: 8,
    paddingVertical: 12,
    alignItems: "center",
    marginTop: 10,
  },
  promptSaveBtnText: { fontSize: 15, fontFamily: "Inter_600SemiBold" },
  feedbackBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderRadius: 10,
    paddingVertical: 13,
    paddingHorizontal: 16,
    justifyContent: "center",
    marginTop: 4,
  },
  feedbackBtnText: { fontSize: 15, fontFamily: "Inter_600SemiBold" },
  sheet: { flex: 1, paddingTop: 8 },
  handle: { width: 36, height: 4, borderRadius: 2, alignSelf: "center", marginBottom: 12 },
  sheetHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingBottom: 16,
  },
  sheetTitle: { fontSize: 18, fontFamily: "Inter_700Bold" },
  sheetForm: { paddingHorizontal: 20, gap: 8, paddingBottom: 24 },
  label: {
    fontSize: 12,
    fontFamily: "Inter_600SemiBold",
    textTransform: "uppercase",
    letterSpacing: 0.5,
    marginTop: 12,
  },
  hint: { fontSize: 12, fontFamily: "Inter_400Regular", lineHeight: 18, marginTop: 4 },
  sheetFooter: { paddingHorizontal: 20, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth },
  saveBtn: { borderRadius: 10, paddingVertical: 15, alignItems: "center" },
  saveBtnText: { fontSize: 16, fontFamily: "Inter_700Bold" },
});
