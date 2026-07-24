import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import * as ImagePicker from "expo-image-picker";
import * as Location from "expo-location";
import { router } from "expo-router";
import React, { useEffect, useRef, useState } from "react";
import { CameraResult, consumeCameraResult, hasCameraResult } from "@/lib/cameraResult";
import { setCameraParams } from "@/lib/cameraParams";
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
  TextInput,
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
import { authHeadersSync } from "@/lib/auth";

const REPAIR_CATEGORIES = ["CX", "PX", "FX"] as const;
const COMMENT_STATUSES = ["New", "Updated", "No change"] as const;

export interface EntryEditValues {
  category: string;
  description: string;
  location: string;
  looking: string;
  is_required: boolean;
  fua: boolean;
  repair_category: string;
  comment_status: string;
  report_flag: boolean;
  photo_number: string;
}

interface Props {
  visible: boolean;
  entry: LocalEntry | null;
  templateId?: string | null;
  hiddenColumns?: Record<string, boolean>;
  fuaLabel?: string;
  onClose: () => void;
  onSave: (values: EntryEditValues) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onOpenCamera?: () => void;
  /** Called when the user just took a photo for a defect entry and wants another. */
  onAddAnotherPhoto?: (result: CameraResult) => void;
}

export function EntryEditSheet({
  visible, entry, templateId, hiddenColumns, fuaLabel,
  onClose, onSave, onDuplicate, onDelete, onOpenCamera, onAddAnotherPhoto,
}: Props) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const [category, setCategory] = useState("");
  const [description, setDescription] = useState("");
  const [location, setLocation] = useState("");
  const [looking, setLooking] = useState("");
  const [requiredPhoto, setRequiredPhoto] = useState(false);
  const [fua, setFua] = useState(false);
  const [repairCategory, setRepairCategory] = useState("");
  const [commentStatus, setCommentStatus] = useState("");
  const [reportFlag, setReportFlag] = useState(false);
  const [localPhotoUri, setLocalPhotoUri] = useState<string | null>(null);
  const [photoNumber, setPhotoNumber] = useState("");
  const [showImageNumber, setShowImageNumber] = useState(false);
  const [picking, setPicking] = useState(false);
  const [showAddAnother, setShowAddAnother] = useState(false);
  const pendingMultiPhotoRef = useRef<CameraResult | null>(null);
  const [photoFullscreen, setPhotoFullscreen] = useState(false);
  const [telemetry, setTelemetry] = useState<{
    gpsLat: number | null;
    gpsLon: number | null;
    gpsAccuracyFt: number | null;
    altitudeFt: number | null;
    headingDeg: number | null;
  } | null>(null);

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

  const isDefect = entry?.entry_type === "defect";
  const hc = hiddenColumns ?? {};

  // Visibility per entry type
  const showLocation = isDefect ? !hc.defLocation : !hc.invLocation;
  const showLooking = isDefect ? !hc.defLooking : !hc.invLooking;
  const showFua = isDefect && !hc.defFua;
  const showRepairCategory = isDefect && !hc.defRepairCategory;
  const showCommentStatus = isDefect && !hc.defCommentStatus;
  const showReportFlag = isDefect && !hc.defReportFlag;

  useEffect(() => {
    if (entry) {
      setCategory(entry.category ?? "");
      setDescription(entry.description ?? "");
      setLocation(entry.location ?? "");
      setLooking(entry.looking ?? "");
      setRequiredPhoto(!!entry.is_required);
      setFua(!!entry.fua);
      setRepairCategory(entry.repair_category ?? "");
      setCommentStatus(entry.comment_status ?? "");
      setReportFlag(!!entry.report_flag);
      setLocalPhotoUri(entry.local_photo ?? null);
      setPhotoNumber(entry.photo_number ?? "");
      setShowImageNumber(!!entry.photo_number?.trim());
      // Always clear stale telemetry when switching to a different entry.
      // Fresh telemetry is only populated from a new camera result.
      setTelemetry(null);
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

  const readHeadingOnce = async (): Promise<number | null> => {
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== "granted") return null;
      return await new Promise<number | null>((resolve) => {
        let sub: Location.LocationSubscription | null = null;
        const timer = setTimeout(() => { sub?.remove(); resolve(null); }, 2000);
        Location.watchHeadingAsync((h) => {
          const raw = h.trueHeading >= 0 ? h.trueHeading : h.magHeading;
          if (raw >= 0) { clearTimeout(timer); sub?.remove(); resolve((raw + 180) % 360); }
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

  const takePhoto = () => {
    if (Platform.OS === "web") return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    // Pass FUA + template context so the camera can apply the TxDOT telemetry
    // overlay when appropriate.
    setCameraParams({ isFua: fua, templateId: templateId ?? null });
    // Close the sheet first so the Modal doesn't cover the camera screen,
    // then navigate. The parent re-opens the sheet when focus returns.
    if (onOpenCamera) {
      onOpenCamera();
    } else {
      router.push("/camera");
    }
  };

  useEffect(() => {
    if (visible) {
      refreshRecents();
      // Pick up any photo captured by the camera screen
      const result = consumeCameraResult();
      if (result) {
        setLocalPhotoUri(result.uri);
        if (result.location && !location.trim()) {
          setLocation(result.location);
        }
        if (result.headingLabel && !looking.trim()) {
          setLooking(result.headingLabel);
        }
        setTelemetry({
          gpsLat: result.gpsLat,
          gpsLon: result.gpsLon,
          gpsAccuracyFt: result.gpsAccuracyFt,
          altitudeFt: result.altitudeFt,
          headingDeg: result.headingDeg,
        });
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);

        // For defect entries, reveal the inline "Add Another Photo" button.
        if (entry?.entry_type === "defect" && onAddAnotherPhoto) {
          pendingMultiPhotoRef.current = result;
          setShowAddAnother(true);
        }
      }
    } else {
      rewriter.reset();
      // Clear telemetry so it cannot bleed into the next entry opened.
      setTelemetry(null);
      setShowAddAnother(false);
      pendingMultiPhotoRef.current = null;
    }
  }, [visible]);

  const handleSave = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const trimmedCategory = category.trim();
    if (templateId && trimmedCategory) {
      recordRecentCategory(templateId, entryType, trimmedCategory);
    }
    if (entry && Platform.OS !== "web" && localPhotoUri !== (entry.local_photo ?? null)) {
      const db = getDb();
      if (telemetry) {
        db.runSync(
          `UPDATE photo_entries SET local_photo=?, dirty=1, updated_at=?,
            gps_lat=?, gps_lon=?, gps_accuracy_ft=?, altitude_ft=?, heading_deg=? WHERE id=?`,
          [localPhotoUri, now(),
            telemetry.gpsLat, telemetry.gpsLon, telemetry.gpsAccuracyFt,
            telemetry.altitudeFt, telemetry.headingDeg,
            entry.id]
        );
      } else {
        db.runSync(
          `UPDATE photo_entries SET local_photo=?, dirty=1, updated_at=? WHERE id=?`,
          [localPhotoUri, now(), entry.id]
        );
      }
      if (localPhotoUri) {
        enqueue("upload_photo", {
          entryLocalId: entry.id,
          localUri: localPhotoUri,
          gpsLat: telemetry?.gpsLat ?? null,
          gpsLon: telemetry?.gpsLon ?? null,
          gpsAccuracyFt: telemetry?.gpsAccuracyFt ?? null,
          altitudeFt: telemetry?.altitudeFt ?? null,
          headingDeg: telemetry?.headingDeg ?? null,
        });
      }
    }
    onSave({
      category: trimmedCategory,
      description: description.trim(),
      location: location.trim(),
      looking: looking.trim(),
      is_required: requiredPhoto,
      fua,
      repair_category: repairCategory,
      comment_status: commentStatus,
      report_flag: reportFlag,
      photo_number: photoNumber.trim(),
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

  const handleClose = () => {
    voice.cancel().catch(() => {});
    onClose();
  };

  const inputStyle = [
    styles.input,
    { borderColor: colors.border, backgroundColor: colors.card, color: colors.foreground },
  ];
  const labelStyle = [styles.label, { color: colors.mutedForeground }];

  const photoSrc = localPhotoUri
    ? { uri: localPhotoUri }
    : entry?.photo_url
    ? { uri: `https://${process.env.EXPO_PUBLIC_DOMAIN}/api/storage${entry.photo_url}`, headers: authHeadersSync() }
    : null;
  const isPendingUpload = !!localPhotoUri && !entry?.photo_url;

  const renderChipRow = (
    options: readonly string[],
    value: string,
    onSelect: (v: string) => void
  ) => (
    <View style={styles.chipWrap}>
      {options.map((v) => {
        const selected = value === v;
        return (
          <TouchableOpacity
            key={v}
            style={[
              styles.chip,
              {
                borderColor: selected ? colors.primary : colors.border,
                backgroundColor: selected ? colors.primary : "transparent",
              },
            ]}
            onPress={() => {
              Haptics.selectionAsync();
              onSelect(selected ? "" : v);
            }}
            activeOpacity={0.75}
          >
            <Text style={[styles.chipText, { color: selected ? colors.primaryForeground : colors.foreground }]}>
              {v}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );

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

        <ScrollView contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled">

          {/* Category */}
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

          {/* Description */}
          <View style={styles.labelRow}>
            <Text style={labelStyle}>Description</Text>
            <View style={styles.descActions}>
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
              <TouchableOpacity
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                  if (voice.isRecording) {
                    voice.stop().catch(() => {});
                  } else if (!voice.isTranscribing) {
                    voice.start().catch(() => {});
                  }
                }}
                style={[
                  styles.micBtn,
                  {
                    backgroundColor: voice.isRecording ? "#ef4444" : voice.isTranscribing ? colors.muted : colors.card,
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

          {/* Location */}
          {showLocation && (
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

          {/* Looking / Direction */}
          {showLooking && (
            <>
              <Text style={labelStyle}>Looking / Direction</Text>
              <CompassPicker
                value={looking}
                onChange={setLooking}
                autoDetectOnMount={!entry?.looking && !hasCameraResult()}
              />
            </>
          )}

          {/* FUA + Required — side by side when FUA is shown */}
          {showFua && (
            <View style={styles.togglePair}>
              <TouchableOpacity
                style={[styles.toggleHalf, { borderColor: colors.border, backgroundColor: colors.card }]}
                onPress={() => { Haptics.selectionAsync(); setFua((v) => !v); }}
                activeOpacity={0.7}
              >
                <Text style={[styles.toggleLabel, { color: colors.foreground }]} numberOfLines={1}>
                  {fuaLabel ?? "FUA?"}
                </Text>
                <View style={[styles.checkbox, {
                  borderColor: fua ? colors.primary : colors.border,
                  backgroundColor: fua ? colors.primary : "transparent",
                }]}>
                  {fua && <Feather name="check" size={12} color={colors.primaryForeground} />}
                </View>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.toggleHalf, { borderColor: colors.border, backgroundColor: colors.card }]}
                onPress={() => { Haptics.selectionAsync(); setRequiredPhoto((v) => !v); }}
                activeOpacity={0.7}
              >
                <Text style={[styles.toggleLabel, { color: colors.foreground }]} numberOfLines={1}>
                  {isDefect ? "Required" : "Not needed"}
                </Text>
                <View style={[styles.checkbox, {
                  borderColor: (isDefect ? requiredPhoto : !requiredPhoto) ? colors.primary : colors.border,
                  backgroundColor: (isDefect ? requiredPhoto : !requiredPhoto) ? colors.primary : "transparent",
                }]}>
                  {(isDefect ? requiredPhoto : !requiredPhoto) && <Feather name="check" size={12} color={colors.primaryForeground} />}
                </View>
              </TouchableOpacity>
            </View>
          )}

          {/* Required + Report Flag — side by side when FUA is not shown; Required alone when no Report Flag either */}
          {!showFua && (
            showReportFlag ? (
              <View style={styles.togglePair}>
                <TouchableOpacity
                  style={[styles.toggleHalf, { borderColor: colors.border, backgroundColor: colors.card }]}
                  onPress={() => { Haptics.selectionAsync(); setRequiredPhoto((v) => !v); }}
                  activeOpacity={0.7}
                >
                  <Text style={[styles.toggleLabel, { color: colors.foreground }]} numberOfLines={1}>
                    {isDefect ? "Required" : "Not needed"}
                  </Text>
                  <View style={[styles.checkbox, {
                    borderColor: (isDefect ? requiredPhoto : !requiredPhoto) ? colors.primary : colors.border,
                    backgroundColor: (isDefect ? requiredPhoto : !requiredPhoto) ? colors.primary : "transparent",
                  }]}>
                    {(isDefect ? requiredPhoto : !requiredPhoto) && <Feather name="check" size={12} color={colors.primaryForeground} />}
                  </View>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.toggleHalf, { borderColor: colors.border, backgroundColor: colors.card }]}
                  onPress={() => { Haptics.selectionAsync(); setReportFlag((v) => !v); }}
                  activeOpacity={0.7}
                >
                  <Text style={[styles.toggleLabel, { color: colors.foreground }]} numberOfLines={1}>Report Flag</Text>
                  <View style={[styles.checkbox, {
                    borderColor: reportFlag ? "#ef4444" : colors.border,
                    backgroundColor: reportFlag ? "#ef4444" : "transparent",
                  }]}>
                    {reportFlag && <Feather name="flag" size={12} color="#fff" />}
                  </View>
                </TouchableOpacity>
              </View>
            ) : (
              <TouchableOpacity
                style={[styles.toggleRow, { borderColor: colors.border, backgroundColor: colors.card }]}
                onPress={() => { Haptics.selectionAsync(); setRequiredPhoto((v) => !v); }}
                activeOpacity={0.7}
              >
                <Text style={[styles.toggleLabel, { color: colors.foreground }]}>
                  {isDefect ? "Required photo" : "Photo not needed"}
                </Text>
                <View style={[styles.checkbox, {
                  borderColor: (isDefect ? requiredPhoto : !requiredPhoto) ? colors.primary : colors.border,
                  backgroundColor: (isDefect ? requiredPhoto : !requiredPhoto) ? colors.primary : "transparent",
                }]}>
                  {(isDefect ? requiredPhoto : !requiredPhoto) && <Feather name="check" size={14} color={colors.primaryForeground} />}
                </View>
              </TouchableOpacity>
            )
          )}

          {/* Repair Category + Comment Status — 2-column row */}
          {(showRepairCategory || showCommentStatus) && (
            <View style={styles.twoColRow}>
              {showRepairCategory && (
                <View style={styles.twoColCell}>
                  <Text style={labelStyle}>Repair Cat.</Text>
                  {renderChipRow(REPAIR_CATEGORIES, repairCategory, setRepairCategory)}
                </View>
              )}
              {showCommentStatus && (
                <View style={styles.twoColCell}>
                  <Text style={labelStyle}>Comment</Text>
                  {renderChipRow(COMMENT_STATUSES, commentStatus, setCommentStatus)}
                </View>
              )}
            </View>
          )}

          {/* Report Flag — only shown here when FUA is visible (Required+Flag pair not used above) */}
          {showFua && showReportFlag && (
            <TouchableOpacity
              style={[styles.toggleRow, { borderColor: colors.border, backgroundColor: colors.card }]}
              onPress={() => { Haptics.selectionAsync(); setReportFlag((v) => !v); }}
              activeOpacity={0.7}
            >
              <Text style={[styles.toggleLabel, { color: colors.foreground }]}>Report Flag</Text>
              <View style={[styles.checkbox, {
                borderColor: reportFlag ? "#ef4444" : colors.border,
                backgroundColor: reportFlag ? "#ef4444" : "transparent",
              }]}>
                {reportFlag && <Feather name="flag" size={12} color="#fff" />}
              </View>
            </TouchableOpacity>
          )}

          {/* Photo */}
          {photoSrc ? (
            <View style={styles.photoPreviewWrap}>
              <TouchableOpacity activeOpacity={0.85} onPress={() => setPhotoFullscreen(true)}>
                <Image source={photoSrc} style={[styles.photoPreview, { borderColor: colors.border }]} resizeMode="cover" />
                {isPendingUpload && (
                  <View style={styles.photoPendingBadge}>
                    <Feather name="upload" size={11} color="#fff" />
                    <Text style={styles.photoPendingText}>Pending upload</Text>
                  </View>
                )}
                <View style={[styles.photoZoomBadge, { borderColor: "rgba(255,255,255,0.3)" }]}>
                  <Feather name="maximize-2" size={12} color="#fff" />
                </View>
              </TouchableOpacity>

              {/* Full-screen photo viewer */}
              <Modal
                visible={photoFullscreen}
                transparent
                animationType="fade"
                onRequestClose={() => setPhotoFullscreen(false)}
              >
                <View style={styles.fsBackdrop}>
                  <TouchableOpacity style={styles.fsClose} onPress={() => setPhotoFullscreen(false)}>
                    <Feather name="x" size={26} color="#fff" />
                  </TouchableOpacity>
                  <Image source={photoSrc} style={styles.fsImage} resizeMode="contain" />
                  {(category || entry?.dso != null) && (
                    <Text style={styles.fsCaption} numberOfLines={2}>
                      {entry?.dso != null ? `#${entry.dso} · ` : ""}
                      {category || ""}
                    </Text>
                  )}
                </View>
              </Modal>

              <View style={styles.photoReplaceRow}>
                {Platform.OS !== "web" && (
                  <TouchableOpacity
                    style={[styles.photoReplaceBtn, { borderColor: colors.border, backgroundColor: colors.card }]}
                    onPress={takePhoto}
                    disabled={picking}
                    activeOpacity={0.7}
                  >
                    <Feather name="camera" size={14} color={colors.primary} />
                    <Text style={[styles.photoReplaceBtnText, { color: colors.primary }]}>Retake</Text>
                  </TouchableOpacity>
                )}
                <TouchableOpacity
                  style={[styles.photoReplaceBtn, { borderColor: colors.border, backgroundColor: colors.card }]}
                  onPress={pickPhoto}
                  disabled={picking}
                  activeOpacity={0.7}
                >
                  <Feather name="image" size={14} color={colors.mutedForeground} />
                  <Text style={[styles.photoReplaceBtnText, { color: colors.mutedForeground }]}>Choose from Photos</Text>
                </TouchableOpacity>
              </View>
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
              <TouchableOpacity
                style={[styles.photoPickerBtn, { borderColor: showImageNumber ? colors.primary : colors.border }]}
                onPress={() => {
                  Haptics.selectionAsync();
                  setShowImageNumber((v) => {
                    if (v) setPhotoNumber("");
                    return !v;
                  });
                }}
                disabled={picking}
                activeOpacity={0.7}
              >
                <Feather name="hash" size={20} color={showImageNumber ? colors.primary : colors.mutedForeground} />
                <Text style={[styles.photoPickerBtnText, { color: colors.foreground }]}>Image #</Text>
              </TouchableOpacity>
            </View>
          )}

          {/* Image number — for photos taken on an external camera. */}
          {showImageNumber && (
            <>
              <Text style={labelStyle}>Image Number (external camera)</Text>
              <TextInput
                style={inputStyle}
                value={photoNumber}
                onChangeText={setPhotoNumber}
                placeholder="e.g. 0142"
                placeholderTextColor={colors.mutedForeground}
                autoCapitalize="characters"
                autoCorrect={false}
              />
            </>
          )}

          {/* Add Another Photo — shown for defect entries after a fresh camera shot */}
          {showAddAnother && isDefect && onAddAnotherPhoto && (
            <TouchableOpacity
              style={[styles.addAnotherBtn, { borderColor: "#f59e0b", backgroundColor: "#f59e0b18" }]}
              activeOpacity={0.75}
              onPress={() => {
                const r = pendingMultiPhotoRef.current;
                if (!r) return;
                pendingMultiPhotoRef.current = null;
                setShowAddAnother(false);
                onAddAnotherPhoto(r);
              }}
            >
              <Feather name="camera" size={16} color="#f59e0b" />
              <Text style={[styles.addAnotherBtnText, { color: "#f59e0b" }]}>Add Another Photo of This Defect</Text>
            </TouchableOpacity>
          )}

          {/* Delete / Duplicate */}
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

        <View style={[styles.footer, { paddingBottom: insets.bottom + 12, borderTopColor: colors.border }]}>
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
    paddingBottom: 12,
  },
  titleWrap: { flexDirection: "row", alignItems: "center", gap: 8 },
  typeDot: { width: 10, height: 10, borderRadius: 5 },
  sheetTitle: { fontSize: 18, fontFamily: "Inter_700Bold" },
  form: { paddingHorizontal: 20, gap: 6, paddingBottom: 20 },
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
  voiceError: { fontSize: 12, fontFamily: "Inter_400Regular" },
  label: {
    fontSize: 11,
    fontFamily: "Inter_600SemiBold",
    textTransform: "uppercase",
    letterSpacing: 0.5,
    marginTop: 4,
  },
  input: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 15,
    fontFamily: "Inter_400Regular",
  },
  multiline: { minHeight: 60, textAlignVertical: "top" },
  // Toggles
  toggleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginTop: 4,
  },
  togglePair: {
    flexDirection: "row",
    gap: 8,
    marginTop: 4,
  },
  toggleHalf: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 10,
  },
  toggleLabel: { fontSize: 14, fontFamily: "Inter_500Medium", flexShrink: 1 },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 5,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
    marginLeft: 6,
  },
  // Chip rows
  twoColRow: {
    flexDirection: "row",
    gap: 10,
    marginTop: 4,
  },
  twoColCell: {
    flex: 1,
    gap: 5,
  },
  chipWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 4,
  },
  chip: {
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 4,
  },
  chipText: {
    fontSize: 11,
    fontFamily: "Inter_500Medium",
  },
  // Photo
  photoPreviewWrap: { gap: 6, marginTop: 4 },
  photoPreview: {
    width: "100%",
    height: 160,
    borderRadius: 10,
    borderWidth: 1,
  },
  photoPendingBadge: {
    position: "absolute",
    bottom: 6,
    left: 6,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "rgba(0,0,0,0.55)",
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  photoPendingText: {
    fontSize: 11,
    color: "#fff",
    fontFamily: "Inter_500Medium",
  },
  photoZoomBadge: {
    position: "absolute",
    top: 6,
    right: 6,
    backgroundColor: "rgba(0,0,0,0.55)",
    borderRadius: 6,
    borderWidth: 0.5,
    padding: 4,
  },
  fsBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.93)",
    alignItems: "center",
    justifyContent: "center",
    padding: 16,
  },
  fsClose: {
    position: "absolute",
    top: 48,
    right: 20,
    zIndex: 2,
    padding: 8,
  },
  fsImage: {
    width: "100%",
    height: "75%",
  },
  fsCaption: {
    color: "#fff",
    fontSize: 14,
    fontFamily: "Inter_500Medium",
    textAlign: "center",
    marginTop: 16,
    paddingHorizontal: 24,
  },
  photoReplaceRow: {
    flexDirection: "row",
    gap: 8,
    marginTop: 2,
    flexWrap: "wrap",
  },
  photoReplaceBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderWidth: 1,
    borderRadius: 7,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  photoReplaceBtnText: { fontSize: 13, fontFamily: "Inter_400Regular" },
  photoPickerRow: {
    flexDirection: "row",
    borderWidth: 1,
    borderRadius: 10,
    overflow: "hidden",
    marginTop: 4,
  },
  photoPickerBtn: {
    flex: 1,
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 14,
    gap: 6,
    borderRightWidth: 1,
  },
  photoPickerBtnText: { fontSize: 13, fontFamily: "Inter_500Medium" },
  // Delete/Duplicate
  secondaryActions: {
    flexDirection: "row",
    gap: 10,
    marginTop: 4,
  },
  secondaryBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 11,
  },
  secondaryBtnText: { fontSize: 14, fontFamily: "Inter_500Medium" },
  // Add Another Photo button (defect multi-photo)
  addAnotherBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderWidth: 1.5,
    borderRadius: 10,
    paddingVertical: 13,
    marginTop: 4,
  },
  addAnotherBtnText: { fontSize: 15, fontFamily: "Inter_600SemiBold" },
  // Footer
  footer: {
    paddingHorizontal: 20,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  saveBtn: {
    borderRadius: 12,
    paddingVertical: 15,
    alignItems: "center",
  },
  saveBtnText: { fontSize: 16, fontFamily: "Inter_600SemiBold" },
});
