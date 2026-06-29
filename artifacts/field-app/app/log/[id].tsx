import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Platform,
  RefreshControl,
  SectionList,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { EntryRow } from "@/components/EntryRow";
import { EntryEditSheet, EntryEditValues } from "@/components/EntryEditSheet";
import { SyncBanner } from "@/components/SyncBanner";
import { useSyncContext } from "@/context/SyncContext";
import { useColors } from "@/hooks/useColors";
import { useLog } from "@/hooks/useLogs";
import { LocalEntry, createEntry, updateEntry, duplicateEntry, deleteEntry, setLogComplete, getEntry, setMultiPhotoGroup, createMultiPhotoClone } from "@/lib/logsDb";
import { getTemplateHiddenColumns, getTemplateFuaLabel } from "@/lib/categoriesDb";
import { hasCameraResult, consumeCameraResult, CameraResult } from "@/lib/cameraResult";
import { setCameraParams } from "@/lib/cameraParams";
import { getDb } from "@/lib/db";
import { enqueue } from "@/lib/syncQueue";
import { now } from "@/lib/localId";

type Tab = "inventory" | "defect";

export default function LogDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { log, entries, refresh } = useLog(id);
  const { isSyncing } = useSyncContext();
  const [tab, setTab] = useState<Tab>("inventory");
  const [editing, setEditing] = useState<LocalEntry | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  // Remembers the last saved category per entry type so new entries pre-populate.
  const lastCategoryRef = useRef<Record<Tab, string>>({ inventory: "", defect: "" });
  // Ensures the defect auto-open only fires once per screen session.
  const hasAutoOpenedDefectRef = useRef(false);
  // Tracks which entry ID opened the camera directly from the row (not from the sheet).
  const pendingCameraEntryIdRef = useRef<string | null>(null);
  // Multi-photo state: group ID (= original entry's local ID) and next clone seq number.
  const multiPhotoGroupRef = useRef<string | null>(null);
  const multiPhotoNextSeqRef = useRef<number>(2);
  const topPad = Platform.OS === "web" ? 67 : insets.top;

  const filtered = useMemo(
    () => entries.filter((e) => e.entry_type === tab),
    [entries, tab]
  );

  const sections = useMemo(() => {
    const order: string[] = [];
    const groups = new Map<string, LocalEntry[]>();
    for (const e of filtered) {
      const key = e.category?.trim() || "Uncategorized";
      if (!groups.has(key)) {
        groups.set(key, []);
        order.push(key);
      }
      groups.get(key)!.push(e);
    }
    return order.map((title) => ({ title, data: groups.get(title)! }));
  }, [filtered]);

  const onRefresh = useCallback(() => {
    refresh();
  }, [refresh]);

  const openEditor = useCallback((entry: LocalEntry) => {
    Haptics.selectionAsync();
    setEditing(entry);
    setSheetOpen(true);
  }, []);

  const handleAdd = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    const lookingDir = log?.stations_ahead ? `Looking ${log.stations_ahead}` : undefined;
    const lastCat = lastCategoryRef.current[tab];
    const created = createEntry(id, tab, {
      ...(lookingDir ? { looking: lookingDir } : {}),
      ...(lastCat ? { category: lastCat } : {}),
    });
    refresh();
    if (created) {
      setEditing(created);
      setSheetOpen(true);
    }
  }, [id, tab, refresh]);

  // Auto-open the Add Entry sheet the first time the defect tab is selected
  // with zero defect entries. Never fires again after the first defect is created.
  useEffect(() => {
    if (tab !== "defect") return;
    if (hasAutoOpenedDefectRef.current) return;
    if (sheetOpen) return;
    const defectCount = entries.filter((e) => e.entry_type === "defect").length;
    if (defectCount === 0) {
      hasAutoOpenedDefectRef.current = true;
      handleAdd();
    }
  }, [tab, entries, sheetOpen, handleAdd]);

  // When focus returns after the camera screen, handle the photo result:
  //   • Row path — save directly to the entry without opening the edit sheet.
  //   • Sheet path — re-open the sheet so it can consume the result itself.
  useFocusEffect(
    useCallback(() => {
      if (!hasCameraResult()) return;

      if (pendingCameraEntryIdRef.current !== null) {
        // Camera was opened from a row — save photo (and heading) directly.
        const result = consumeCameraResult();
        const entryId = pendingCameraEntryIdRef.current;
        pendingCameraEntryIdRef.current = null;
        if (result && Platform.OS !== "web") {
          const db = getDb();
          // Read both fields in one query so we only apply values that aren't set yet.
          const existing = db.getFirstSync<{ looking: string | null; location: string | null }>(
            `SELECT looking, location FROM photo_entries WHERE id = ?`,
            [entryId]
          );
          const setLooking = !!result.headingLabel && !existing?.looking?.trim();
          const setLocation = !!result.location && !existing?.location?.trim();

          // Build the SET clause dynamically so we never touch fields the user
          // already filled in.
          let sql = `UPDATE photo_entries SET local_photo=?, dirty=1, updated_at=?,
            gps_lat=?, gps_lon=?, gps_accuracy_ft=?, altitude_ft=?, heading_deg=?`;
          const args: (string | number | null)[] = [
            result.uri, now(),
            result.gpsLat, result.gpsLon, result.gpsAccuracyFt,
            result.altitudeFt, result.headingDeg,
          ];
          if (setLooking)   { sql += ", looking=?";  args.push(result.headingLabel); }
          if (setLocation)  { sql += ", location=?"; args.push(result.location); }
          sql += " WHERE id=?";
          args.push(entryId);

          db.runSync(sql, args);
          enqueue("upload_photo", {
            entryLocalId: entryId,
            localUri: result.uri,
            gpsLat: result.gpsLat,
            gpsLon: result.gpsLon,
            gpsAccuracyFt: result.gpsAccuracyFt,
            altitudeFt: result.altitudeFt,
            headingDeg: result.headingDeg,
          });
          refresh();

          // Offer multi-photo continuation for defect entries.
          const savedEntry = getEntry(entryId);
          if (savedEntry?.entry_type === "defect") {
            Alert.alert(
              "Photo Saved",
              "Add another photo of this same defect?",
              [
                {
                  text: "Done",
                  style: "cancel",
                  onPress: () => {
                    multiPhotoGroupRef.current = null;
                    multiPhotoNextSeqRef.current = 2;
                  },
                },
                {
                  text: "Add Another Photo",
                  onPress: () => {
                    const groupId = multiPhotoGroupRef.current ?? entryId;
                    const nextSeq = multiPhotoNextSeqRef.current;
                    // First "add another": stamp the original entry as seq 1.
                    if (multiPhotoGroupRef.current === null) {
                      setMultiPhotoGroup(entryId, entryId, 1);
                      multiPhotoGroupRef.current = entryId;
                    }
                    multiPhotoNextSeqRef.current = nextSeq + 1;
                    const clone = createMultiPhotoClone(groupId, groupId, nextSeq);
                    if (clone) {
                      pendingCameraEntryIdRef.current = clone.id;
                      setCameraParams({ isFua: !!savedEntry.fua, templateId: log?.state ?? null });
                      refresh();
                      router.push("/camera");
                    }
                  },
                },
              ]
            );
          }
        }
        return;
      }

      // Camera was opened from the edit sheet — re-open it to consume the result.
      if (editing !== null) {
        setSheetOpen(true);
      }
    }, [editing, refresh])
  );

  // Close the sheet and navigate to the camera screen. useFocusEffect above
  // will re-open the sheet when we come back with a result.
  const handleOpenCamera = useCallback(() => {
    setSheetOpen(false);
    router.push("/camera");
  }, []);

  // Called by EntryEditSheet when a defect photo was just taken and the user
  // wants to add another. Saves the photo to the entry immediately (bypassing
  // the sheet save flow), creates a clone, and launches the camera for the clone.
  const handleAddAnotherPhotoFromSheet = useCallback((result: CameraResult) => {
    if (!editing || Platform.OS === "web") return;
    const entryId = editing.id;

    // Save the captured photo to the original entry now.
    const db = getDb();
    const existing = db.getFirstSync<{ looking: string | null; location: string | null }>(
      `SELECT looking, location FROM photo_entries WHERE id = ?`, [entryId]
    );
    const setLooking = !!result.headingLabel && !existing?.looking?.trim();
    const setLocation = !!result.location && !existing?.location?.trim();
    let sql = `UPDATE photo_entries SET local_photo=?, dirty=1, updated_at=?,
      gps_lat=?, gps_lon=?, gps_accuracy_ft=?, altitude_ft=?, heading_deg=?`;
    const args: (string | number | null)[] = [
      result.uri, now(),
      result.gpsLat, result.gpsLon, result.gpsAccuracyFt,
      result.altitudeFt, result.headingDeg,
    ];
    if (setLooking)  { sql += ", looking=?";  args.push(result.headingLabel); }
    if (setLocation) { sql += ", location=?"; args.push(result.location); }
    sql += " WHERE id=?";
    args.push(entryId);
    db.runSync(sql, args);
    enqueue("upload_photo", {
      entryLocalId: entryId,
      localUri: result.uri,
      gpsLat: result.gpsLat,
      gpsLon: result.gpsLon,
      gpsAccuracyFt: result.gpsAccuracyFt,
      altitudeFt: result.altitudeFt,
      headingDeg: result.headingDeg,
    });

    // Stamp original as seq 1 (first "add another" call).
    const groupId = multiPhotoGroupRef.current ?? entryId;
    const nextSeq = multiPhotoNextSeqRef.current;
    if (multiPhotoGroupRef.current === null) {
      setMultiPhotoGroup(entryId, entryId, 1);
      multiPhotoGroupRef.current = entryId;
    }
    multiPhotoNextSeqRef.current = nextSeq + 1;

    // Create the clone and open the camera for it.
    const clone = createMultiPhotoClone(groupId, groupId, nextSeq);
    if (clone) {
      pendingCameraEntryIdRef.current = clone.id;
      setCameraParams({ isFua: !!editing.fua, templateId: log?.state ?? null });
      setSheetOpen(false);
      setEditing(null);
      refresh();
      router.push("/camera");
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing, log?.state, refresh]);

  // Opens the full camera screen directly from an entry row (without opening
  // the edit sheet). useFocusEffect will save the result to the entry on return.
  const handleOpenCameraForRow = useCallback((entry: LocalEntry) => {
    pendingCameraEntryIdRef.current = entry.id;
    // Pass FUA + template context so the camera can apply the TxDOT overlay.
    setCameraParams({ isFua: !!entry.fua, templateId: log?.state ?? null });
    setSheetOpen(false);
    setEditing(null);
    router.push("/camera");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [log?.state]);

  const hiddenColumns = useMemo(
    () => getTemplateHiddenColumns(log?.state),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [log?.state]
  );
  const fuaLabel = useMemo(
    () => getTemplateFuaLabel(log?.state),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [log?.state]
  );

  // Build a map of entry ID → "X/Y" label for multi-photo defect groups.
  const multiPhotoMap = useMemo(() => {
    const groupCounts = new Map<string, number>();
    for (const e of entries) {
      if (e.multi_photo_group) {
        groupCounts.set(e.multi_photo_group, (groupCounts.get(e.multi_photo_group) ?? 0) + 1);
      }
    }
    const result = new Map<string, string>();
    for (const e of entries) {
      if (e.multi_photo_group && e.multi_photo_seq != null) {
        const total = groupCounts.get(e.multi_photo_group) ?? 1;
        if (total > 1) result.set(e.id, `${e.multi_photo_seq}/${total}`);
      }
    }
    return result;
  }, [entries]);

  const handleSave = useCallback((values: EntryEditValues) => {
    if (!editing) return;
    if (values.category) {
      lastCategoryRef.current[editing.entry_type as Tab] = values.category;
    }
    updateEntry(editing.id, {
      category: values.category,
      description: values.description,
      location: values.location,
      looking: values.looking,
      is_required: values.is_required,
      fua: values.fua,
      repair_category: values.repair_category || null,
      comment_status: values.comment_status || null,
      report_flag: values.report_flag,
    });
    refresh();
  }, [editing, refresh]);

  const handleDuplicate = useCallback(() => {
    if (!editing) return;
    duplicateEntry(editing.id);
    refresh();
  }, [editing, refresh]);

  const handleDelete = useCallback(() => {
    if (!editing) return;
    deleteEntry(editing.id);
    refresh();
  }, [editing, refresh]);

  const handleMarkComplete = useCallback(() => {
    if (!log) return;

    if (log.field_complete) {
      Alert.alert(
        "Reopen Inspection?",
        "This will mark the inspection as incomplete again.",
        [
          { text: "Cancel", style: "cancel" },
          {
            text: "Reopen",
            onPress: () => { setLogComplete(id, false); refresh(); },
          },
        ]
      );
      return;
    }

    // Check for any inventory entry without a photo
    const missing = entries.filter(
      (e) => e.entry_type === "inventory" && !e.photo_url && !e.local_photo
    );

    const doComplete = () => { setLogComplete(id, true); refresh(); };

    if (missing.length === 0) {
      Alert.alert(
        "Mark Inspection Complete?",
        "All inventory entries have photos. Mark this inspection as complete?",
        [
          { text: "Cancel", style: "cancel" },
          { text: "Mark Complete", onPress: doComplete },
        ]
      );
      return;
    }

    const lines = missing
      .map((e) => {
        const cat = e.category?.trim() || "Uncategorized";
        const desc = e.description?.trim();
        return desc ? `• ${cat}: ${desc}` : `• ${cat}`;
      })
      .join("\n");

    Alert.alert(
      `${missing.length} Inventor${missing.length === 1 ? "y Entry" : "y Entries"} Without a Photo`,
      `The following inventory entries don't have a photo yet:\n\n${lines}\n\nYou can go back and add photos, or mark complete anyway.`,
      [
        { text: "Go Back", style: "cancel" },
        {
          text: "Mark Complete Anyway",
          style: "destructive",
          onPress: doComplete,
        },
      ]
    );
  }, [log, entries, id, refresh]);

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
  const isComplete = !!log.field_complete;
  const missingCount = entries.filter(
    (e) => e.entry_type === "inventory" && !e.photo_url && !e.local_photo
  ).length;

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { paddingTop: topPad + 8, backgroundColor: colors.background, borderColor: colors.border }]}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Feather name="arrow-left" size={22} color={colors.primary} />
        </TouchableOpacity>
        <View style={styles.headerText}>
          <Text style={[styles.logTitle, { color: colors.foreground }]} numberOfLines={1}>
            {log.structure_id ?? log.title ?? "—"}
            {log.state && (
              <Text style={[styles.logTitle, { color: colors.mutedForeground }]}>
                {"  "}{log.state}
              </Text>
            )}
          </Text>
          <View style={styles.headerMeta}>
            {log.title && (
              <Text style={[styles.metaChip, { color: colors.mutedForeground }]} numberOfLines={1}>{log.title}</Text>
            )}
            {isComplete && (
              <View style={[styles.completeBadge, { backgroundColor: "#16a34a22" }]}>
                <Feather name="check-circle" size={11} color="#16a34a" />
                <Text style={[styles.completeBadgeText, { color: "#16a34a" }]}>Complete</Text>
              </View>
            )}
            {!isComplete && missingCount > 0 && (
              <View style={[styles.completeBadge, { backgroundColor: colors.warning + "22" }]}>
                <Feather name="alert-circle" size={11} color={colors.warning} />
                <Text style={[styles.completeBadgeText, { color: colors.warning }]}>{missingCount} photo{missingCount === 1 ? "" : "s"} needed</Text>
              </View>
            )}
            {needsSync && (
              <View style={[styles.syncBadge, { backgroundColor: colors.warning + "22" }]}>
                <Feather name="upload-cloud" size={11} color={colors.warning} />
                <Text style={[styles.syncBadgeText, { color: colors.warning }]}>Unsynced</Text>
              </View>
            )}
          </View>
        </View>
        <TouchableOpacity
          onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium); handleMarkComplete(); }}
          hitSlop={12}
          style={[
            styles.completeBtn,
            {
              backgroundColor: isComplete ? "#16a34a22" : colors.card,
              borderColor: isComplete ? "#16a34a" : colors.border,
            },
          ]}
        >
          <Feather
            name={isComplete ? "check-circle" : "circle"}
            size={18}
            color={isComplete ? "#16a34a" : colors.mutedForeground}
          />
        </TouchableOpacity>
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

      <View style={[styles.tabBar, { backgroundColor: colors.background }]}>
        {(["inventory", "defect"] as Tab[]).map((t) => {
          const active = tab === t;
          return (
            <TouchableOpacity
              key={t}
              onPress={() => { Haptics.selectionAsync(); setTab(t); }}
              style={[
                styles.tabBtn,
                {
                  backgroundColor: active ? colors.primary : colors.card,
                  borderColor: active ? colors.primary : colors.border,
                },
              ]}
            >
              <Text style={[styles.tabBtnText, { color: active ? colors.primaryForeground : colors.foreground }]}>
                {t === "inventory" ? `Inventory (${invCount})` : `Defects (${defCount})`}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <SectionList
        sections={sections}
        keyExtractor={(e) => e.id}
        renderItem={({ item }) => (
          <EntryRow
            entry={item}
            onRefresh={onRefresh}
            onEdit={openEditor}
            onOpenCamera={Platform.OS !== "web" ? handleOpenCameraForRow : undefined}
            multiPhotoLabel={multiPhotoMap.get(item.id)}
          />
        )}
        renderSectionHeader={({ section }) => (
          <View style={[styles.sectionHeader, { backgroundColor: colors.background, borderColor: colors.border }]}>
            <Text style={[styles.sectionTitle, { color: colors.foreground }]}>{section.title}</Text>
            <Text style={[styles.sectionCount, { color: colors.mutedForeground }]}>{section.data.length}</Text>
          </View>
        )}
        stickySectionHeadersEnabled
        refreshControl={
          <RefreshControl refreshing={isSyncing} onRefresh={onRefresh} tintColor={colors.primary} />
        }
        contentContainerStyle={sections.length === 0 ? styles.emptyContainer : { paddingBottom: 140 }}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Feather name="camera-off" size={40} color={colors.mutedForeground} />
            <Text style={[styles.emptyTitle, { color: colors.foreground }]}>
              No {tab} entries
            </Text>
            <Text style={[styles.emptyText, { color: colors.mutedForeground }]}>
              Tap the + button below to add your first {tab} entry, or pull down to sync entries from the server.
            </Text>
          </View>
        }
      />

      <TouchableOpacity
        style={[styles.fab, { backgroundColor: colors.primary, bottom: insets.bottom + 20 }]}
        onPress={handleAdd}
        activeOpacity={0.85}
      >
        <Feather name="plus" size={22} color={colors.primaryForeground} />
        <Text style={[styles.fabText, { color: colors.primaryForeground }]}>Add Entry</Text>
      </TouchableOpacity>

      <EntryEditSheet
        visible={sheetOpen}
        entry={editing}
        templateId={log.state}
        hiddenColumns={hiddenColumns}
        fuaLabel={fuaLabel}
        onClose={() => setSheetOpen(false)}
        onSave={handleSave}
        onDuplicate={handleDuplicate}
        onDelete={handleDelete}
        onOpenCamera={handleOpenCamera}
        onAddAnotherPhoto={Platform.OS !== "web" ? handleAddAnotherPhotoFromSheet : undefined}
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
  completeBadge: { flexDirection: "row", gap: 4, alignItems: "center", borderRadius: 4, paddingHorizontal: 6, paddingVertical: 2 },
  completeBadgeText: { fontSize: 11, fontFamily: "Inter_600SemiBold" },
  completeBtn: { width: 36, height: 36, borderRadius: 8, borderWidth: 1, alignItems: "center", justifyContent: "center", marginLeft: 4 },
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
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  tabBtn: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 10,
    borderRadius: 8,
    borderWidth: 1,
  },
  tabBtnText: { fontSize: 14, fontFamily: "Inter_600SemiBold" },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  sectionTitle: { fontSize: 13, fontFamily: "Inter_700Bold", textTransform: "uppercase", letterSpacing: 0.5 },
  sectionCount: { fontSize: 12, fontFamily: "Inter_600SemiBold" },
  emptyContainer: { flex: 1 },
  empty: {
    alignItems: "center",
    gap: 12,
    padding: 40,
    marginTop: 60,
  },
  emptyTitle: { fontSize: 16, fontFamily: "Inter_700Bold", textAlign: "center" },
  emptyText: { fontSize: 14, fontFamily: "Inter_400Regular", textAlign: "center", lineHeight: 22 },
  fab: {
    position: "absolute",
    right: 20,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderRadius: 28,
    shadowColor: "#000",
    shadowOpacity: 0.2,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 5,
  },
  fabText: { fontSize: 15, fontFamily: "Inter_700Bold" },
});
